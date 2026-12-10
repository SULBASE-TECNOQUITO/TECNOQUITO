import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createMcpHandler } from "agents/mcp";
import { z } from "zod";
import type { Actor } from "./authz";
import { handleBusiness } from "./business";

type McpEnv = Env & { MCP_ADMIN_TOKEN?: string };

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function resolveSupervisor(env: Env): Promise<Actor | null> {
  const row = await env.DB.prepare(
    `select id, email from "user"
     where role = 'supervisor' and (active is null or active = 1)
     order by createdAt asc
     limit 1`,
  ).first<{ id: string; email: string }>();
  if (!row) return null;
  return { id: row.id, role: "supervisor", email: row.email };
}

async function callInternal(
  env: Env,
  actor: Actor,
  origin: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const req = new Request(`${origin}${path}`, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await handleBusiness(req, env, actor);
  if (!res) return { ok: false, status: 404, data: { error: "not_found" } };
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

function asText(value: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

function filterRows(rows: Record<string, unknown>[], search?: string, limit = 30) {
  const q = search?.trim().toLowerCase();
  const filtered = q
    ? rows.filter((row) => JSON.stringify(row).toLowerCase().includes(q))
    : rows;
  const max = Math.min(Math.max(limit, 1), 100);
  return { total: filtered.length, items: filtered.slice(0, max) };
}

export async function handleMcp(request: Request, env: McpEnv, ctx: ExecutionContext): Promise<Response> {
  const expected = env.MCP_ADMIN_TOKEN?.trim();
  if (!expected) {
    return Response.json({ error: "mcp_not_configured" }, { status: 503 });
  }
  const authHeader = request.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ") || !safeEqual(authHeader.slice(7).trim(), expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const actor = await resolveSupervisor(env);
  if (!actor) {
    return Response.json({ error: "supervisor_not_found" }, { status: 503 });
  }

  const origin = new URL(request.url).origin;
  const server = new McpServer({ name: "tecnoquito-admin", version: "1.0.0" });

  server.tool(
    "list_scheduled_tickets",
    "Lista los tickets agendados para una fecha (YYYY-MM-DD). Si no se pasa fecha, usa la de hoy. Opcionalmente incluye tickets pendientes sin agendar.",
    {
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      includeRequested: z.boolean().optional(),
    },
    { readOnlyHint: true },
    async ({ date, includeRequested }) => {
      const targetDate = date ?? new Date().toISOString().slice(0, 10);
      const res = await callInternal(env, actor, origin, "GET", "/v1/tickets");
      if (!res.ok) return asText(res.data, true);
      const tickets = ((res.data as { tickets?: Record<string, unknown>[] })?.tickets ?? []).filter((t) => {
        const scheduledAt = typeof t.scheduled_at === "string" ? t.scheduled_at : "";
        if (scheduledAt.startsWith(targetDate)) return true;
        return Boolean(includeRequested && t.visit_status === "requested");
      });
      return asText({ date: targetDate, count: tickets.length, tickets });
    },
  );

  server.tool(
    "reschedule_ticket",
    "Reprograma la fecha/hora (scheduledAt en formato ISO, ej. 2026-12-10T09:00:00) de un ticket.",
    {
      ticketId: z.string().min(1),
      scheduledAt: z.string().min(1),
    },
    { destructiveHint: false },
    async ({ ticketId, scheduledAt }) => {
      const res = await callInternal(env, actor, origin, "PUT", `/v1/tickets/${encodeURIComponent(ticketId)}`, {
        scheduledAt,
      });
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "list_technicians",
    "Lista los técnicos activos disponibles para asignar rutas.",
    {},
    { readOnlyHint: true },
    async () => {
      const res = await callInternal(env, actor, origin, "GET", "/v1/technicians");
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "suggest_assignment",
    "Recomienda el mejor técnico disponible para unas coordenadas (latitude, longitude).",
    {
      latitude: z.number().optional(),
      longitude: z.number().optional(),
    },
    { readOnlyHint: true },
    async ({ latitude, longitude }) => {
      const res = await callInternal(env, actor, origin, "POST", "/v1/assign/suggest", { latitude, longitude });
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "cluster_routes",
    "Agrupa los tickets pendientes (requested) con ubicación en propuestas de ruta.",
    {},
    { readOnlyHint: true },
    async () => {
      const res = await callInternal(env, actor, origin, "POST", "/v1/routes/cluster");
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "publish_routes",
    "Publica y envía las rutas del día (YYYY-MM-DD) asignando técnicos y notificando a técnicos y clientes.",
    {
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      groups: z.array(
        z.object({
          id: z.string().optional(),
          technicianId: z.string().min(1),
          ticketIds: z.array(z.string().min(1)).min(1),
          times: z.array(z.string()).optional(),
        }),
      ),
    },
    { destructiveHint: true },
    async ({ date, groups }) => {
      const res = await callInternal(env, actor, origin, "POST", "/v1/routes/publish", { date, groups });
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "list_notifications",
    "Lista las notificaciones recientes del supervisor (opcionalmente solo no leídas).",
    {
      unreadOnly: z.boolean().optional(),
    },
    { readOnlyHint: true },
    async ({ unreadOnly }) => {
      const qs = unreadOnly ? "?unread=1" : "";
      const res = await callInternal(env, actor, origin, "GET", `/v1/notifications${qs}`);
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "list_companies",
    "Lista o busca clientes/empresas (por nombre, RUC o texto libre). Solo lectura.",
    {
      search: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    { readOnlyHint: true },
    async ({ search, limit }) => {
      const res = await callInternal(env, actor, origin, "GET", "/v1/companies");
      if (!res.ok) return asText(res.data, true);
      const rows = (res.data as { items?: Record<string, unknown>[] })?.items ?? [];
      return asText(filterRows(rows, search, limit));
    },
  );

  server.tool(
    "get_company_detail",
    "Obtiene el detalle completo de un cliente/empresa: datos, contacto, sedes y equipos/impresoras instalados.",
    {
      companyId: z.string().min(1),
    },
    { readOnlyHint: true },
    async ({ companyId }) => {
      const res = await callInternal(env, actor, origin, "GET", `/v1/companies/${encodeURIComponent(companyId)}`);
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "list_equipment",
    "Lista o busca impresoras/equipos instalados (por serie, modelo, empresa o sede). Solo lectura.",
    {
      search: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    { readOnlyHint: true },
    async ({ search, limit }) => {
      const res = await callInternal(env, actor, origin, "GET", "/v1/equipment");
      if (!res.ok) return asText(res.data, true);
      const rows = (res.data as { items?: Record<string, unknown>[] })?.items ?? [];
      return asText(filterRows(rows, search, limit));
    },
  );

  server.tool(
    "get_equipment_history",
    "Obtiene el historial completo de visitas, fallas y mantenimientos de una impresora/equipo.",
    {
      equipmentId: z.string().min(1),
    },
    { readOnlyHint: true },
    async ({ equipmentId }) => {
      const res = await callInternal(
        env,
        actor,
        origin,
        "GET",
        `/v1/equipment/${encodeURIComponent(equipmentId)}/history`,
      );
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "list_catalog_products",
    "Lista o busca productos y modelos de impresoras en el catálogo.",
    {
      search: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    { readOnlyHint: true },
    async ({ search, limit }) => {
      const res = await callInternal(env, actor, origin, "GET", "/v1/catalog/products");
      if (!res.ok) return asText(res.data, true);
      const rows = (res.data as { products?: Record<string, unknown>[] })?.products ?? [];
      return asText(filterRows(rows, search, limit));
    },
  );

  server.tool(
    "get_catalog_product",
    "Obtiene la ficha técnica completa de un producto/modelo del catálogo.",
    {
      productId: z.string().min(1),
    },
    { readOnlyHint: true },
    async ({ productId }) => {
      const res = await callInternal(
        env,
        actor,
        origin,
        "GET",
        `/v1/catalog/products/${encodeURIComponent(productId)}`,
      );
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "list_catalog_lookups",
    "Lista las categorías, marcas, series y formatos válidos del catálogo para crear o editar productos.",
    {},
    { readOnlyHint: true },
    async () => {
      const [categories, brands, series, formats] = await Promise.all([
        callInternal(env, actor, origin, "GET", "/v1/catalog/categories"),
        callInternal(env, actor, origin, "GET", "/v1/catalog/brands"),
        callInternal(env, actor, origin, "GET", "/v1/catalog/series"),
        callInternal(env, actor, origin, "GET", "/v1/catalog/formats"),
      ]);
      return asText({
        categories: (categories.data as { items?: unknown[] })?.items ?? [],
        brands: (brands.data as { items?: unknown[] })?.items ?? [],
        series: (series.data as { items?: unknown[] })?.items ?? [],
        formats: (formats.data as { items?: unknown[] })?.items ?? [],
      });
    },
  );

  server.tool(
    "create_catalog_product",
    "Crea un nuevo producto en el catálogo (usa list_catalog_lookups si necesitas IDs de categoría/marca/serie/formato).",
    {
      sku: z.string().min(1),
      name: z.string().min(1),
      categoryId: z.string().min(1),
      brandId: z.string().optional(),
      seriesId: z.string().nullable().optional(),
      ppm: z.number().nullable().optional(),
      maxFormatId: z.string().nullable().optional(),
      unitCost: z.number().nullable().optional(),
      salePrice: z.number(),
      listPrice: z.number().nullable().optional(),
      inStock: z.boolean().optional(),
      stockQty: z.number().nullable().optional(),
      description: z.string().optional(),
      rating: z.number().nullable().optional(),
      soldLastMonth: z.number().nullable().optional(),
    },
    { destructiveHint: false },
    async (input) => {
      const res = await callInternal(env, actor, origin, "POST", "/v1/catalog/products", input);
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "update_catalog_product",
    "Modifica un producto existente del catálogo. Solo envía los campos que quieras cambiar; los demás se conservan.",
    {
      productId: z.string().min(1),
      sku: z.string().min(1).optional(),
      name: z.string().min(1).optional(),
      categoryId: z.string().min(1).optional(),
      brandId: z.string().optional(),
      seriesId: z.string().nullable().optional(),
      ppm: z.number().nullable().optional(),
      maxFormatId: z.string().nullable().optional(),
      unitCost: z.number().nullable().optional(),
      salePrice: z.number().optional(),
      listPrice: z.number().nullable().optional(),
      inStock: z.boolean().optional(),
      stockQty: z.number().nullable().optional(),
      description: z.string().optional(),
      rating: z.number().nullable().optional(),
      soldLastMonth: z.number().nullable().optional(),
    },
    { destructiveHint: false },
    async ({ productId, ...patch }) => {
      const currentRes = await callInternal(
        env,
        actor,
        origin,
        "GET",
        `/v1/catalog/products/${encodeURIComponent(productId)}`,
      );
      if (!currentRes.ok) return asText(currentRes.data, true);
      const cur = (currentRes.data as { product?: Record<string, unknown> })?.product ?? (currentRes.data as Record<string, unknown>);
      const merged = {
        sku: patch.sku ?? cur.sku,
        name: patch.name ?? cur.name,
        categoryId: patch.categoryId ?? cur.category_id,
        brandId: patch.brandId ?? cur.brand_id,
        seriesId: patch.seriesId !== undefined ? patch.seriesId : cur.series_id ?? null,
        ppm: patch.ppm !== undefined ? patch.ppm : cur.ppm ?? null,
        maxFormatId: patch.maxFormatId !== undefined ? patch.maxFormatId : cur.max_format_id ?? null,
        unitCost: patch.unitCost !== undefined ? patch.unitCost : cur.unit_cost ?? null,
        salePrice: patch.salePrice ?? cur.sale_price,
        listPrice: patch.listPrice !== undefined ? patch.listPrice : cur.list_price ?? null,
        inStock: patch.inStock !== undefined ? patch.inStock : Boolean(cur.in_stock),
        stockQty: patch.stockQty !== undefined ? patch.stockQty : cur.stock_qty ?? null,
        description: patch.description ?? cur.description ?? "",
        rating: patch.rating !== undefined ? patch.rating : cur.rating ?? null,
        soldLastMonth: patch.soldLastMonth !== undefined ? patch.soldLastMonth : cur.sold_last_month ?? null,
      };
      const res = await callInternal(
        env,
        actor,
        origin,
        "PUT",
        `/v1/catalog/products/${encodeURIComponent(productId)}`,
        merged,
      );
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "get_routes_plan",
    "Obtiene el plan de rutas publicado para una fecha (YYYY-MM-DD). Si no se pasa fecha, usa la de hoy.",
    {
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    },
    { readOnlyHint: true },
    async ({ date }) => {
      const targetDate = date ?? new Date().toISOString().slice(0, 10);
      const res = await callInternal(
        env,
        actor,
        origin,
        "GET",
        `/v1/routes/plan?date=${encodeURIComponent(targetDate)}`,
      );
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "get_technician_locations",
    "Obtiene la última ubicación conocida de los técnicos.",
    {},
    { readOnlyHint: true },
    async () => {
      const res = await callInternal(env, actor, origin, "GET", "/v1/technician-locations");
      return asText(res.data, !res.ok);
    },
  );

  server.tool(
    "list_visit_reports",
    "Lista o busca informes técnicos de visitas realizadas.",
    {
      search: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    { readOnlyHint: true },
    async ({ search, limit }) => {
      const res = await callInternal(env, actor, origin, "GET", "/v1/visit-reports");
      if (!res.ok) return asText(res.data, true);
      const rows = (res.data as { reports?: Record<string, unknown>[] })?.reports ?? [];
      return asText(filterRows(rows, search, limit));
    },
  );

  return createMcpHandler(server, { route: "/mcp" })(request, env, ctx);
}
