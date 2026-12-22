import { createAuth } from "./auth";
import { actorFrom, canSeeTicket, forbid, unauthorized, visibleTickets, type Actor } from "./authz";
import { seedCatalog } from "./catalog";
import { handleInventory } from "./inventory";
import { handlePrinterRentals } from "./printer-rentals";
import { LOOKUP, money, slugify, type LookupKind } from "./catalog-shop";
import { suggestTechnician } from "./domain/assign";
import { clusterTickets } from "./domain/cluster";
import { buildServiceSheetRendered, clipText, type VisitFacts } from "./domain/report";
import {
  canTransitionSupply,
  canTransitionVisit,
  clientCanEditTicket,
  roleAllowsTransition,
} from "./domain/ticket";
import { sendActivationLink } from "./activation";
import { getObject, maxUploadBytes, presign, putObject, readReportPdfToken, readUploadToken, signReportPdfUrl } from "./media";
import { notifyUsers } from "./push";
import { loadServicePrices, servicePriceForLocation } from "./service-prices";

const PAYMENT_METHODS = new Set(["Efectivo", "Cheque", "Transferencia", "No Pago", "Otro"]);
const OFFICIAL_TEMPLATE_ID = "word-corrective-1";

async function loadOfficialTemplate(env: Env) {
  return env.DB.prepare(
    `select id, kind, slot, name, file_key, file_name, extracted_text, prompt, selected
     from report_templates where id = ? or selected = 1
     order by case when id = ? then 0 else 1 end
     limit 1`,
  )
    .bind(OFFICIAL_TEMPLATE_ID, OFFICIAL_TEMPLATE_ID)
    .first<{
      id: string;
      kind: string;
      slot: number;
      name: string;
      file_key: string | null;
      file_name: string | null;
      extracted_text: string;
      prompt: string;
      selected: number;
    }>();
}

function json(status: number, body: unknown) {
  return Response.json(body, { status });
}

const VISIT_STATUS_ES: Record<string, string> = {
  requested: "Solicitado",
  scheduled: "Programado",
  en_route: "En camino",
  on_site: "En sitio",
  completed: "Finalizado",
  cancelled: "Cancelado",
};

const SUPPLY_STATUS_ES: Record<string, string> = {
  requested: "Solicitado",
  preparing: "En preparación",
  dispatched: "Despachado",
  delivered: "Entregado",
  cancelled: "Cancelado",
};

function statusTitle(kind: "visit" | "supply", to: string): string {
  if (kind === "supply") {
    if (to === "preparing") return "Pedido en preparación";
    if (to === "dispatched") return "Pedido despachado";
    if (to === "delivered") return "Pedido entregado";
    if (to === "cancelled") return "Pedido cancelado";
    return "Pedido actualizado";
  }
  if (to === "scheduled") return "Solicitud programada";
  if (to === "en_route") return "Técnico en camino";
  if (to === "on_site") return "Técnico en sitio";
  if (to === "completed") return "Visita finalizada";
  if (to === "cancelled") return "Solicitud cancelada";
  return "Solicitud actualizada";
}

function statusLabel(kind: "visit" | "supply", to: string): string {
  return (kind === "supply" ? SUPPLY_STATUS_ES : VISIT_STATUS_ES)[to] || to;
}

async function companyClientIds(db: D1Database, companyId: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `select cu.user_id as id
       from company_users cu
       join "user" u on u.id = cu.user_id
       where cu.company_id = ? and u.role = 'client' and u.active = 1`,
    )
    .bind(companyId)
    .all<{ id: string }>();
  return (results ?? []).map((row) => row.id);
}

async function createUserNotifications(
  env: Env,
  userIds: string[],
  opts: { kind: string; title: string; body: string; ticketId: string; now: string },
): Promise<void> {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return;
  for (const userId of unique) {
    await env.DB.prepare(
      `insert into notifications (id, user_id, kind, title, body, ticket_id, created_at)
       values (?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(crypto.randomUUID(), userId, opts.kind, opts.title, opts.body, opts.ticketId, opts.now)
      .run();
  }
  await notifyUsers(env, unique, opts.title, opts.body);
}

/** Guarda teléfono en E.164 (+593…) o dígitos locales; no pierde el código de país. */
const ACCESS_CONTACT_MAX = 80;
const ACCESS_CONTACT_TITLE_MAX = 60;
const ACCESS_NOTES_MAX = 500;

// Límites de texto de la sede; deben coincidir con apps/mobile/src/location-limits.ts.
function accessFieldsError(
  body: { accessContact?: string | null; accessContactTitle?: string | null; notes?: string | null } | null,
): string | null {
  const checks: [string | null | undefined, number, string][] = [
    [body?.accessContact, ACCESS_CONTACT_MAX, "El contacto de acceso"],
    [body?.accessContactTitle, ACCESS_CONTACT_TITLE_MAX, "El cargo del contacto"],
    [body?.notes, ACCESS_NOTES_MAX, "Las instrucciones de acceso"],
  ];
  for (const [value, max, label] of checks) {
    if (typeof value === "string" && value.trim().length > max) return `${label} admite máximo ${max} caracteres`;
  }
  return null;
}

const INVENTORY_SERIAL_ERROR =
  "Esa serie pertenece al inventario de Tecnoquito. Asígnala desde Origen: inventario (renta o compra).";

async function isInventorySerial(env: Env, serial: string): Promise<boolean> {
  const unit = await env.DB.prepare("select 1 as ok from catalog_inventory_units where serial = ?")
    .bind(serial.trim().toUpperCase()).first();
  return Boolean(unit);
}

function storePhone(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const value = String(raw).trim();
  if (!value) return null;
  if (value.startsWith("+")) {
    const digits = value.slice(1).replace(/\D/g, "");
    return digits ? `+${digits}` : null;
  }
  const digits = value.replace(/\D/g, "");
  return digits || null;
}

/** Misma regla que perfil: E.164 (+…) o dígitos locales, 8–15 dígitos. */
function normalizeContactPhone(
  raw: string | null | undefined,
  required = false,
): { ok: true; phone: string | null } | { ok: false; error: string } {
  const phoneInput = raw == null ? "" : String(raw).trim();
  if (!phoneInput) {
    if (required) return { ok: false, error: "Teléfono requerido" };
    return { ok: true, phone: null };
  }
  if (phoneInput.startsWith("+")) {
    const digits = phoneInput.slice(1).replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) return { ok: false, error: "Teléfono no válido" };
    return { ok: true, phone: `+${digits}` };
  }
  const digits = phoneInput.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return { ok: false, error: "Teléfono no válido" };
  return { ok: true, phone: digits };
}

const internalActors = new WeakMap<Request, Actor>();

async function requireActor(env: Env, request: Request) {
  const override = internalActors.get(request);
  if (override) return override;
  const actor = await actorFrom(env, request);
  if (!actor) return unauthorized();
  return actor;
}

async function syncPrinterModel(
  env: Env,
  product: {
    id: string;
    name: string;
    brandId: string;
    seriesId: string | null;
    ppm: number | null;
    maxFormatId: string | null;
    description: string;
    imageKey: string | null;
  },
): Promise<void> {
  const brand =
    (await env.DB.prepare(`select name from catalog_brands where id = ?`).bind(product.brandId).first<{ name: string }>())
      ?.name ?? "Ricoh";
  const family = product.seriesId?.trim() || "GEN";
  const ppm = product.ppm ?? 0;
  const formatsJson = product.maxFormatId ? JSON.stringify([product.maxFormatId.toUpperCase()]) : "[]";
  const imageKeysJson = product.imageKey ? JSON.stringify([product.imageKey]) : "[]";
  const description = product.description ?? "";
  await env.DB.prepare(
    `insert into equipment_models (id, brand, family, name, ppm, formats_json, title, description, image_keys_json)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict(id) do update set
       brand = excluded.brand,
       family = excluded.family,
       name = excluded.name,
       ppm = excluded.ppm,
       formats_json = excluded.formats_json,
       title = excluded.title,
       description = excluded.description,
       image_keys_json = excluded.image_keys_json`,
  )
    .bind(product.id, brand, family, product.name, ppm, formatsJson, product.name, description, imageKeysJson)
    .run();
}

async function ensurePrinterModelsSynced(env: Env): Promise<void> {
  const { results } = await env.DB.prepare(
    `select p.id, p.name, p.brand_id as brandId, p.series_id as seriesId, p.ppm, p.max_format_id as maxFormatId,
            p.description, p.image_key as imageKey
     from catalog_products p
     left join equipment_models m on m.id = p.id
     where p.category_id = 'impresoras' and m.id is null`,
  ).all<{
    id: string;
    name: string;
    brandId: string;
    seriesId: string | null;
    ppm: number | null;
    maxFormatId: string | null;
    description: string;
    imageKey: string | null;
  }>();
  for (const row of results ?? []) {
    await syncPrinterModel(env, {
      id: row.id,
      name: row.name,
      brandId: row.brandId,
      seriesId: row.seriesId,
      ppm: row.ppm,
      maxFormatId: row.maxFormatId,
      description: row.description ?? "",
      imageKey: row.imageKey,
    });
  }
}

async function assertAssignablePrinter(env: Env, modelId: string): Promise<Response | null> {
  const printer = await env.DB.prepare(
    `select m.id
     from equipment_models m
     left join catalog_products p on p.id = m.id
     where m.id = ? and (p.category_id = 'impresoras' or p.id is null)`,
  )
    .bind(modelId)
    .first<{ id: string }>();
  if (!printer) {
    return json(400, { error: "Solo se pueden asignar impresoras al cliente" });
  }
  return null;
}

export async function handleBusiness(
  request: Request,
  env: Env,
  actorOverride?: Actor,
): Promise<Response | null> {
  if (actorOverride) internalActors.set(request, actorOverride);
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === "/v1/printer-rentals") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    return handlePrinterRentals(request, env, actor);
  }

  if (path === "/v1/catalog/inventory") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    return handleInventory(request, env.DB, actor.id);
  }

  if (request.method === "GET" && path === "/v1/models") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    await seedCatalog(env.DB);
    await ensurePrinterModelsSynced(env);
    const { results } = await env.DB.prepare(
      `select m.*
       from equipment_models m
       left join catalog_products p on p.id = m.id
       where p.category_id = 'impresoras' or p.id is null
       order by m.name`,
    ).all();
    return json(200, { models: results });
  }

  const lookupList = path.match(/^\/v1\/catalog\/(categories|brands|series|formats)$/);
  if (request.method === "GET" && lookupList) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const kind = lookupList[1] as LookupKind;
    const meta = LOOKUP[kind];
    const { results } = await env.DB.prepare(`select * from ${meta.table} order by ${meta.order}`).all();
    return json(200, { items: results });
  }

  if (request.method === "POST" && lookupList) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const kind = lookupList[1] as LookupKind;
    const meta = LOOKUP[kind];
    const body = (await request.json().catch(() => null)) as { name?: string } | null;
    const name = body?.name?.trim() ?? "";
    if (!name || name.length > 60) return json(400, { error: "Nombre inválido" });
    const id = kind === "series" && /^[A-Za-z0-9_]+$/.test(name.replace(/\s+/g, "_"))
      ? name.replace(/\s+/g, "_").replace(/[^A-Za-z0-9_]/g, "")
      : slugify(name);
    if (!id) return json(400, { error: "Nombre inválido" });
    const existing = await env.DB.prepare(`select id from ${meta.table} where id = ? or lower(name) = lower(?)`)
      .bind(id, name)
      .first();
    if (existing) return json(409, { error: "Ese valor ya existe" });
    const now = new Date().toISOString();
    if (kind === "formats") {
      await env.DB.prepare(
        `insert into catalog_formats (id, name, protected, sort_order, created_at) values (?, ?, 0, 500, ?)`,
      )
        .bind(id, name, now)
        .run();
    } else {
      await env.DB.prepare(`insert into ${meta.table} (id, name, protected, created_at) values (?, ?, 0, ?)`)
        .bind(id, name, now)
        .run();
    }
    return json(201, { id, name, protected: 0 });
  }

  const lookupDelete = path.match(/^\/v1\/catalog\/(categories|brands|series|formats)\/([^/]+)$/);
  if (request.method === "DELETE" && lookupDelete) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const kind = lookupDelete[1] as LookupKind;
    const meta = LOOKUP[kind];
    const id = decodeURIComponent(lookupDelete[2]!);
    const row = await env.DB.prepare(`select id, protected from ${meta.table} where id = ?`)
      .bind(id)
      .first<{ id: string; protected: number }>();
    if (!row) return json(404, { error: "not_found" });
    if (row.protected === 1) return json(409, { error: meta.protectedMessage });
    const used = await env.DB.prepare(`select 1 as ok from catalog_products where ${meta.productColumn} = ? limit 1`)
      .bind(id)
      .first();
    if (used) return json(409, { error: "No se puede borrar: está en uso" });
    await env.DB.prepare(`delete from ${meta.table} where id = ?`).bind(id).run();
    return new Response(null, { status: 204 });
  }

  if (request.method === "GET" && path === "/v1/catalog/products") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const { results } = await env.DB.prepare(
      `select p.*,
              c.name as category_name,
              b.name as brand_name,
              s.name as series_name,
              f.name as max_format_name,
              case when p.category_id = 'impresoras' then
                (select count(*) from catalog_inventory_units u where u.product_id = p.id and u.in_stock = 1)
              else coalesce(p.stock_qty, 0) end as stock_qty,
              (select count(*)
                 from catalog_inventory_units u
                 join printer_rentals r on r.serial = u.serial and r.returned_at is null and r.kind = 'rent'
                where u.product_id = p.id) as rented_qty,
              (select count(*)
                 from catalog_inventory_units u
                 join printer_rentals r on r.serial = u.serial and r.returned_at is null and r.kind = 'sale'
                where u.product_id = p.id) as sold_qty
       from catalog_products p
       join catalog_categories c on c.id = p.category_id
       join catalog_brands b on b.id = p.brand_id
       left join catalog_series s on s.id = p.series_id
       left join catalog_formats f on f.id = p.max_format_id
       order by p.name`,
    ).all();
    return json(200, { products: results });
  }

  const productOne = path.match(/^\/v1\/catalog\/products\/([^/]+)$/);
  if (request.method === "GET" && productOne) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const id = decodeURIComponent(productOne[1]!);
    const row = await env.DB.prepare(
      `select p.*,
              c.name as category_name,
              b.name as brand_name,
              s.name as series_name,
              f.name as max_format_name
       from catalog_products p
       join catalog_categories c on c.id = p.category_id
       join catalog_brands b on b.id = p.brand_id
       left join catalog_series s on s.id = p.series_id
       left join catalog_formats f on f.id = p.max_format_id
       where p.id = ?`,
    )
      .bind(id)
      .first();
    if (!row) return json(404, { error: "not_found" });
    return json(200, { product: row });
  }

  if (request.method === "GET" && path === "/v1/catalog/sales-contact") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const row = await env.DB.prepare(
      `select phone from "user"
       where role = 'supervisor' and active = 1
         and phone is not null and trim(phone) != ''
       order by createdAt
       limit 1`,
    ).first<{ phone: string }>();
    return json(200, { phone: row?.phone ?? null });
  }

  async function saveCatalogProduct(
    env: Env,
    body: {
      sku?: string;
      name?: string;
      categoryId?: string;
      brandId?: string;
      seriesId?: string | null;
      ppm?: number | null;
      maxFormatId?: string | null;
      unitCost?: number | null;
      salePrice?: number;
      listPrice?: number | null;
      description?: string;
      imageKey?: string | null;
      rating?: number | null;
      soldLastMonth?: number | null;
    },
    existingId?: string,
  ): Promise<Response> {
    const sku = body.sku?.trim().toUpperCase() ?? "";
    const name = body.name?.trim() ?? "";
    const categoryId = body.categoryId?.trim() ?? "";
    const brandId = body.brandId?.trim() || "ricoh";
    const seriesId = body.seriesId?.trim() || null;
    const maxFormatId = body.maxFormatId?.trim() || null;
    const salePrice = money(body.salePrice);
    const listPrice =
      body.listPrice === null || body.listPrice === undefined ? null : money(body.listPrice);
    const unitCost = money(body.unitCost);
    const ppm = body.ppm == null ? null : Number(body.ppm);
    const ratingRaw = body.rating == null ? null : Number(body.rating);
    const soldRaw = body.soldLastMonth == null ? null : Number(body.soldLastMonth);
    const imageKeyRaw = body.imageKey === undefined ? undefined : body.imageKey?.trim() || null;
    if (
      imageKeyRaw &&
      !imageKeyRaw.startsWith("catalog/") &&
      !imageKeyRaw.startsWith("models/")
    ) {
      return json(400, { error: "Imagen inválida" });
    }

    if (!sku || sku.length > 40) return json(400, { error: "SKU obligatorio" });
    if (!name || name.length > 120) return json(400, { error: "Nombre obligatorio" });
    if (!categoryId) return json(400, { error: "Categoría obligatoria" });
    if (!brandId) return json(400, { error: "Marca obligatoria" });
    if (salePrice == null) return json(400, { error: "Precio de venta obligatorio" });
    if (body.listPrice != null && listPrice == null) return json(400, { error: "Precio listado inválido" });
    if (ppm != null && (!Number.isInteger(ppm) || ppm < 1 || ppm > 200)) return json(400, { error: "ppm inválido" });
    const rating = ratingRaw == null || !Number.isFinite(ratingRaw) ? 4.5 : Math.round(ratingRaw * 10) / 10;
    if (rating < 0 || rating > 5) return json(400, { error: "Calificación inválida (0 a 5)" });
    const soldLastMonth =
      soldRaw == null || !Number.isFinite(soldRaw) ? 25 : Math.trunc(soldRaw);
    if (!Number.isInteger(soldLastMonth) || soldLastMonth < 0 || soldLastMonth > 999999) {
      return json(400, { error: "Vendidos del mes inválidos" });
    }

    const category = await env.DB.prepare(`select id from catalog_categories where id = ?`).bind(categoryId).first();
    if (!category) return json(400, { error: "Categoría inválida" });
    const brand = await env.DB.prepare(`select id from catalog_brands where id = ?`).bind(brandId).first();
    if (!brand) return json(400, { error: "Marca inválida" });
    if (maxFormatId) {
      const format = await env.DB.prepare(`select id from catalog_formats where id = ?`).bind(maxFormatId).first();
      if (!format) return json(400, { error: "Formato máximo inválido" });
    }
    if (categoryId === "impresoras") {
      if (!seriesId) return json(400, { error: "Serie obligatoria para impresoras" });
      const series = await env.DB.prepare(`select id from catalog_series where id = ?`).bind(seriesId).first();
      if (!series) return json(400, { error: "Serie inválida" });
      if (ppm == null) return json(400, { error: "Velocidad ppm obligatoria para impresoras" });
      if (!maxFormatId) return json(400, { error: "Formato máximo obligatorio para impresoras" });
    } else if (seriesId) {
      return json(400, { error: "La serie solo aplica a impresoras" });
    }

    if (existingId && categoryId !== "impresoras") {
      const installed = await env.DB.prepare(`select 1 as ok from equipment where model_id = ? limit 1`)
        .bind(existingId)
        .first<{ ok: number }>();
      if (installed) {
        return json(409, { error: "No se puede cambiar de categoría: hay impresoras instaladas con este modelo" });
      }
    }

    const existsSku = await env.DB.prepare(`select id from catalog_products where sku = ? and id != ?`)
      .bind(sku, existingId ?? "")
      .first();
    if (existsSku) return json(409, { error: "Ese SKU ya existe" });

    const now = new Date().toISOString();
    const description = (body.description ?? "").trim().slice(0, 2000);
    const resolvedSeries = categoryId === "impresoras" ? seriesId : null;

    if (existingId) {
      const existing = await env.DB.prepare(`select id, image_key from catalog_products where id = ?`)
        .bind(existingId)
        .first<{ id: string; image_key: string | null }>();
      if (!existing) return json(404, { error: "not_found" });
      const imageKey = imageKeyRaw === undefined ? existing.image_key : imageKeyRaw;
      await env.DB.prepare(
        `update catalog_products set
          sku = ?, name = ?, category_id = ?, brand_id = ?, series_id = ?, ppm = ?, max_format_id = ?,
          unit_cost = ?, sale_price = ?, list_price = ?, description = ?, image_key = ?,
          rating = ?, sold_last_month = ?, updated_at = ?
         where id = ?`,
      )
        .bind(
          sku,
          name,
          categoryId,
          brandId,
          resolvedSeries,
          ppm,
          maxFormatId,
          unitCost,
          salePrice,
          listPrice,
          description,
          imageKey,
          rating,
          soldLastMonth,
          now,
          existingId,
        )
        .run();
      if (categoryId === "impresoras") {
        await syncPrinterModel(env, {
          id: existingId,
          name,
          brandId,
          seriesId: resolvedSeries,
          ppm,
          maxFormatId,
          description,
          imageKey,
        });
      }
      return json(200, { id: existingId, sku, name });
    }

    const id = slugify(`${sku}-${name}`) || crypto.randomUUID();
    const imageKey = imageKeyRaw ?? null;
    await env.DB.prepare(
      `insert into catalog_products
        (id, sku, name, category_id, brand_id, series_id, ppm, max_format_id, unit_cost, sale_price, list_price, stock_qty, in_stock, description, image_key, rating, sold_last_month, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, null, 0, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        sku,
        name,
        categoryId,
        brandId,
        resolvedSeries,
        ppm,
        maxFormatId,
        unitCost,
        salePrice,
        listPrice,
        description,
        imageKey,
        rating,
        soldLastMonth,
        now,
        now,
      )
      .run();
    if (categoryId === "impresoras") {
      await syncPrinterModel(env, {
        id,
        name,
        brandId,
        seriesId: resolvedSeries,
        ppm,
        maxFormatId,
        description,
        imageKey,
      });
    }
    return json(201, { id, sku, name });
  }

  if (request.method === "POST" && path === "/v1/catalog/products") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const body = (await request.json().catch(() => null)) as Parameters<typeof saveCatalogProduct>[1] | null;
    if (!body) return json(400, { error: "invalid_body" });
    return saveCatalogProduct(env, body);
  }

  if (request.method === "PUT" && productOne) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const body = (await request.json().catch(() => null)) as Parameters<typeof saveCatalogProduct>[1] | null;
    if (!body) return json(400, { error: "invalid_body" });
    return saveCatalogProduct(env, body, decodeURIComponent(productOne[1]!));
  }

  if (request.method === "GET" && path === "/v1/companies") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role === "technician") return json(200, { items: [] });
    const sql = `select c.id, c.name, c.ruc, c.company_type, c.created_at,
        contact.id as contact_user_id,
        contact.name as contact_name,
        contact.email as contact_email,
        contact.phone as contact_phone,
        contact.image as contact_image
      from companies c
      left join (
        select cu.company_id, u.id, u.name, u.email, u.phone, u.image,
          row_number() over (
            partition by cu.company_id
            order by case when u.role = 'client' then 0 else 1 end, u.createdAt
          ) as rn
        from company_users cu
        join "user" u on u.id = cu.user_id
      ) contact on contact.company_id = c.id and contact.rn = 1
      ${actor.role === "client" ? "join company_users scope on scope.company_id = c.id and scope.user_id = ?" : ""}
      order by c.name collate nocase`;
    const query = env.DB.prepare(sql);
    const { results } = actor.role === "client" ? await query.bind(actor.id).all() : await query.all();
    return json(200, { items: results });
  }

  if (request.method === "POST" && path === "/v1/companies") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const body = (await request.json().catch(() => null)) as {
      name?: string;
      companyType?: "natural" | "juridica";
      ruc?: string;
      phone?: string;
      email?: string;
      contactName?: string;
    } | null;
    const name = body?.name?.trim() ?? "";
    const companyType = body?.companyType;
    const email = body?.email?.trim().toLowerCase() ?? "";
    const phoneResult = normalizeContactPhone(body?.phone, true);
    if (!phoneResult.ok) return json(400, { error: phoneResult.error });
    const phone = phoneResult.phone!;
    const ruc = (body?.ruc ?? "").replace(/\D/g, "");
    const contactName = (body?.contactName?.trim() || name).trim();
    if (!name) return json(400, { error: "Nombre requerido" });
    if (companyType !== "natural" && companyType !== "juridica") {
      return json(400, { error: "Tipo de persona requerido" });
    }
    if (companyType === "juridica" && ruc.length !== 13) return json(400, { error: "El RUC debe tener 13 dígitos" });
    if (companyType === "natural" && ruc.length !== 10) return json(400, { error: "La cédula debe tener 10 dígitos" });
    if (!email.includes("@")) return json(400, { error: "Correo inválido" });
    if (companyType === "juridica" && !contactName) return json(400, { error: "Nombre del contacto requerido" });

    const now = new Date().toISOString();
    const companyId = crypto.randomUUID();
    await env.DB.prepare(
      `insert into companies (id, name, ruc, company_type, created_at) values (?, ?, ?, ?, ?)`,
    )
      .bind(companyId, name, ruc, companyType, now)
      .run();

    let userId = "";
    let inviteOk = false;
    let message = "Cliente registrado. Enviamos un correo para que cree su contraseña.";
    const existing = await env.DB.prepare(`select id, role from "user" where lower(email) = lower(?)`)
      .bind(email)
      .first<{ id: string; role: string }>();
    if (existing) {
      userId = existing.id;
      await env.DB.prepare(`update "user" set name = ?, phone = ?, updatedAt = ? where id = ?`)
        .bind(contactName, phone, now, userId)
        .run();
      try {
        const auth = createAuth(env);
        await sendActivationLink(env, auth, {
          userId,
          email,
          name: contactName,
          kind: "invite-client",
        });
        inviteOk = true;
        message = "Empresa creada. Usuario existente vinculado; reenviamos el correo de acceso.";
      } catch {
        message = "Empresa creada. Usuario existente vinculado, pero no se pudo enviar el correo.";
      }
    } else {
      try {
        const auth = createAuth(env);
        const ctx = await auth.$context;
        const password = await ctx.password.hash(`${crypto.randomUUID()}${crypto.randomUUID()}`);
        const user = await ctx.internalAdapter.createUser(
          {
            email,
            name: contactName,
            role: "client",
            phone,
            emailVerified: false,
            active: true,
          },
          { method: "admin" },
        );
        await ctx.internalAdapter.createAccount({
          userId: user.id,
          accountId: user.id,
          providerId: "credential",
          password,
        });
        userId = user.id;
        await sendActivationLink(env, auth, {
          userId: user.id,
          email,
          name: contactName,
          kind: "invite-client",
        });
        inviteOk = true;
      } catch (err) {
        message = `Empresa creada, pero la invitación falló: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    if (userId) {
      await env.DB.prepare(`insert or ignore into company_users (company_id, user_id) values (?, ?)`)
        .bind(companyId, userId)
        .run();
    }

    return json(201, {
      id: companyId,
      name,
      ruc,
      companyType,
      inviteOk,
      message,
      userId: userId || null,
    });
  }

  const companyOne = path.match(/^\/v1\/companies\/([^/]+)$/);
  if (request.method === "GET" && companyOne) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const companyId = decodeURIComponent(companyOne[1]!);
    if (actor.role === "technician") return forbid();
    if (actor.role === "client") {
      const link = await env.DB.prepare(`select 1 as ok from company_users where company_id = ? and user_id = ?`)
        .bind(companyId, actor.id)
        .first();
      if (!link) return forbid();
    }
    const company = await env.DB.prepare(
      `select c.id, c.name, c.ruc, c.company_type, c.created_at,
          contact.id as contact_user_id,
          contact.name as contact_name,
          contact.email as contact_email,
          contact.phone as contact_phone,
          contact.image as contact_image
        from companies c
        left join (
          select cu.company_id, u.id, u.name, u.email, u.phone, u.image,
            row_number() over (
              partition by cu.company_id
              order by case when u.role = 'client' then 0 else 1 end, u.createdAt
            ) as rn
          from company_users cu
          join "user" u on u.id = cu.user_id
        ) contact on contact.company_id = c.id and contact.rn = 1
        where c.id = ?`,
    )
      .bind(companyId)
      .first();
    if (!company) return json(404, { error: "not_found" });
    const locations = await env.DB.prepare(
      `select l.*, p.name as province_name, cant.name as canton_name
       from locations l
       join geo_provinces p on p.id = l.province_id
       join geo_cantons cant on cant.id = l.canton_id
       where l.company_id = ?
       order by l.label collate nocase`,
    )
      .bind(companyId)
      .all();
    const equipment = await env.DB.prepare(
      `select e.*, m.name as model_name, m.brand as model_brand, m.image_keys_json as model_image_keys_json,
              l.label as location_label,
              exists (select 1 from printer_rentals pr where pr.equipment_id = e.id) as inventory_managed
       from equipment e
       join equipment_models m on m.id = e.model_id
       left join locations l on l.id = e.location_id
       where e.company_id = ? and e.archived_serial is null
       order by coalesce(l.label, '') collate nocase, m.name collate nocase, e.serial collate nocase`,
    )
      .bind(companyId)
      .all();
    return json(200, {
      company,
      locations: locations.results,
      equipment: equipment.results,
    });
  }

  if (request.method === "PUT" && companyOne) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const companyId = decodeURIComponent(companyOne[1]!);
    const existing = await env.DB.prepare(`select id from companies where id = ?`).bind(companyId).first();
    if (!existing) return json(404, { error: "not_found" });
    return json(400, { error: "Usa Administración para actualizar la ficha del cliente" });
  }

  const companyLocations = path.match(/^\/v1\/companies\/([^/]+)\/locations$/);
  if (request.method === "POST" && companyLocations) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const companyId = decodeURIComponent(companyLocations[1]!);
    const company = await env.DB.prepare(`select id from companies where id = ?`).bind(companyId).first();
    if (!company) return json(404, { error: "not_found" });
    if (actor.role === "supervisor") {
      // ok
    } else if (actor.role === "client") {
      const link = await env.DB.prepare(`select 1 as ok from company_users where company_id = ? and user_id = ?`)
        .bind(companyId, actor.id)
        .first<{ ok: number }>();
      if (!link) return forbid();
    } else {
      return forbid();
    }
    const count = await env.DB.prepare(`select count(*) as n from locations where company_id = ?`)
      .bind(companyId)
      .first<{ n: number }>();
    if ((count?.n ?? 0) >= 12) {
      return json(400, { error: "No se pueden agregar más sedes" });
    }
    const body = (await request.json().catch(() => null)) as {
      label?: string;
      address?: string;
      provinceId?: string;
      cantonId?: string;
      notes?: string | null;
      accessContact?: string | null;
      accessContactTitle?: string | null;
      phone?: string | null;
      postalCode?: string | null;
      latitude?: number | null;
      longitude?: number | null;
    } | null;
    const label = body?.label?.trim() ?? "";
    const address = body?.address?.trim() ?? "";
    const provinceId = body?.provinceId?.trim() ?? "";
    const cantonId = body?.cantonId?.trim() ?? "";
    if (!label || !address || !provinceId || !cantonId) return json(400, { error: "Datos de sede incompletos" });
    const accessError = accessFieldsError(body);
    if (accessError) return json(400, { error: accessError });
    const canton = await env.DB.prepare(`select id from geo_cantons where id = ? and province_id = ?`)
      .bind(cantonId, provinceId)
      .first();
    if (!canton) return json(400, { error: "Provincia/cantón inválidos" });
    const lat = body?.latitude ?? null;
    const lng = body?.longitude ?? null;
    if ((lat == null) !== (lng == null)) return json(400, { error: "Latitud y longitud van juntas" });
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.prepare(
      `insert into locations (id, company_id, label, address, province_id, canton_id, notes, access_contact, access_contact_title, phone, postal_code, latitude, longitude, created_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        companyId,
        label,
        address,
        provinceId,
        cantonId,
        body?.notes?.trim() || null,
        body?.accessContact?.trim() || null,
        body?.accessContactTitle?.trim() || null,
        storePhone(body?.phone),
        body?.postalCode?.trim() || null,
        lat,
        lng,
        now,
      )
      .run();
    return json(201, { id });
  }

  const companyEquipment = path.match(/^\/v1\/companies\/([^/]+)\/equipment$/);
  if (request.method === "POST" && companyEquipment) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const companyId = decodeURIComponent(companyEquipment[1]!);
    if (actor.role === "technician") return forbid();
    if (actor.role === "client") {
      const member = await env.DB.prepare(`select 1 as ok from company_users where company_id = ? and user_id = ?`)
        .bind(companyId, actor.id)
        .first<{ ok: number }>();
      if (!member) return forbid();
    }
    const body = (await request.json().catch(() => null)) as {
      locationId?: string;
      modelId?: string;
      serial?: string;
      status?: "operational" | "attention" | "down";
      contractPreventive?: boolean;
    } | null;
    const locationId = body?.locationId?.trim() ?? "";
    const modelId = body?.modelId?.trim() ?? "";
    const serial = body?.serial?.trim() ?? "";
    if (!locationId || !modelId || !serial) return json(400, { error: "Sede, modelo y serie son requeridos" });
    const location = await env.DB.prepare(`select id, company_id from locations where id = ?`)
      .bind(locationId)
      .first<{ id: string; company_id: string }>();
    if (!location || location.company_id !== companyId) return json(400, { error: "La sede no pertenece a la empresa" });
    await ensurePrinterModelsSynced(env);
    const notPrinter = await assertAssignablePrinter(env, modelId);
    if (notPrinter) return notPrinter;
    const status = body?.status ?? "operational";
    if (!["operational", "attention", "down"].includes(status)) return json(400, { error: "Estado inválido" });
    if (await isInventorySerial(env, serial)) return json(409, { error: INVENTORY_SERIAL_ERROR });
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    try {
      await env.DB.prepare(
        `insert into equipment (id, company_id, location_id, model_id, serial, status, contract_preventive, created_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(id, companyId, locationId, modelId, serial, status, body?.contractPreventive ? 1 : 0, now)
        .run();
    } catch {
      return json(409, { error: "Esa serie ya existe" });
    }
    return json(201, { id });
  }

  const locationOne = path.match(/^\/v1\/locations\/([^/]+)$/);
  if ((request.method === "PUT" || request.method === "DELETE") && locationOne) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const locationId = decodeURIComponent(locationOne[1]!);
    const existing = await env.DB.prepare(`select id, company_id from locations where id = ?`)
      .bind(locationId)
      .first<{ id: string; company_id: string }>();
    if (!existing) return json(404, { error: "not_found" });
    if (actor.role === "supervisor") {
      // ok
    } else if (actor.role === "client") {
      const link = await env.DB.prepare(`select 1 as ok from company_users where company_id = ? and user_id = ?`)
        .bind(existing.company_id, actor.id)
        .first<{ ok: number }>();
      if (!link) return forbid();
    } else {
      return forbid();
    }
    if (request.method === "DELETE") {
      if (actor.role !== "supervisor") return forbid();
      const tickets = await env.DB.prepare(`select count(*) as n from tickets where location_id = ?`)
        .bind(locationId)
        .first<{ n: number }>();
      if ((tickets?.n ?? 0) > 0) {
        return json(409, { error: `No se puede eliminar: hay ${tickets?.n} ticket(s) en esta sede` });
      }
      const eqs = await env.DB.prepare(`select count(*) as n from equipment where location_id = ?`)
        .bind(locationId)
        .first<{ n: number }>();
      if ((eqs?.n ?? 0) > 0) {
        return json(409, { error: `No se puede eliminar: hay ${eqs?.n} equipo(s) en esta sede` });
      }
      await env.DB.prepare(`delete from locations where id = ?`).bind(locationId).run();
      return new Response(null, { status: 204 });
    }
    const body = (await request.json().catch(() => null)) as {
      label?: string;
      address?: string;
      provinceId?: string;
      cantonId?: string;
      notes?: string | null;
      accessContact?: string | null;
      accessContactTitle?: string | null;
      phone?: string | null;
      postalCode?: string | null;
      latitude?: number | null;
      longitude?: number | null;
    } | null;
    const label = body?.label?.trim() ?? "";
    const address = body?.address?.trim() ?? "";
    const provinceId = body?.provinceId?.trim() ?? "";
    const cantonId = body?.cantonId?.trim() ?? "";
    if (!label || !address || !provinceId || !cantonId) return json(400, { error: "Datos de sede incompletos" });
    const accessError = accessFieldsError(body);
    if (accessError) return json(400, { error: accessError });
    const canton = await env.DB.prepare(`select id from geo_cantons where id = ? and province_id = ?`)
      .bind(cantonId, provinceId)
      .first();
    if (!canton) return json(400, { error: "Provincia/cantón inválidos" });
    const lat = body?.latitude ?? null;
    const lng = body?.longitude ?? null;
    if ((lat == null) !== (lng == null)) return json(400, { error: "Latitud y longitud van juntas" });
    await env.DB.prepare(
      `update locations set label = ?, address = ?, province_id = ?, canton_id = ?, notes = ?, access_contact = ?, access_contact_title = ?, phone = ?, postal_code = ?, latitude = ?, longitude = ?
       where id = ?`,
    )
      .bind(
        label,
        address,
        provinceId,
        cantonId,
        body?.notes?.trim() || null,
        body?.accessContact?.trim() || null,
        body?.accessContactTitle?.trim() || null,
        storePhone(body?.phone),
        body?.postalCode?.trim() || null,
        lat,
        lng,
        locationId,
      )
      .run();
    return json(200, { id: locationId });
  }

  const equipmentHistory = path.match(/^\/v1\/equipment\/([^/]+)\/history$/);
  if (request.method === "GET" && equipmentHistory) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const equipmentId = decodeURIComponent(equipmentHistory[1]!);
    const equipment = await env.DB.prepare(
      `select e.id, coalesce(e.archived_serial, e.serial) as serial, e.company_id, e.location_id, m.name as model_name, m.brand as model_brand,
              c.name as company_name, l.label as location_label,
              exists (select 1 from printer_rentals r where r.equipment_id = e.id and r.returned_at is null) as inventory_managed
       from equipment e
       join equipment_models m on m.id = e.model_id
       join companies c on c.id = e.company_id
       left join locations l on l.id = e.location_id
       where e.id = ?`,
    )
      .bind(equipmentId)
      .first<Record<string, unknown>>();
    if (!equipment) return json(404, { error: "not_found" });
    if (actor.role === "supervisor") {
      // ok
    } else if (actor.role === "client") {
      const link = await env.DB.prepare(`select 1 as ok from company_users where company_id = ? and user_id = ?`)
        .bind(String(equipment.company_id), actor.id)
        .first<{ ok: number }>();
      if (!link) return forbid();
    } else {
      return forbid();
    }

    const { results } = await env.DB.prepare(
      `select t.id as ticket_id, t.number as ticket_number, t.type as ticket_type,
              t.visit_status, t.created_at, t.updated_at, t.notes,
              t.location_id, t.location_snapshot_json,
              l.label as location_label_current,
              u.name as technician_name,
              vr.status as report_status, vr.symptom, vr.result, vr.observations,
              vr.arrived_at, vr.left_at, vr.updated_at as report_updated_at
       from tickets t
       left join visit_reports vr on vr.ticket_id = t.id
       left join locations l on l.id = t.location_id
       left join "user" u on u.id = t.technician_id
       where t.equipment_id = ? and t.type != 'supplies'
       order by coalesce(vr.left_at, t.updated_at, t.created_at) desc
       limit 200`,
    )
      .bind(equipmentId)
      .all();

    const items = (results ?? []).map((row) => {
      let location_label = row.location_label_current == null ? null : String(row.location_label_current);
      const rawSnap = row.location_snapshot_json;
      if (typeof rawSnap === "string" && rawSnap.trim()) {
        try {
          const snap = JSON.parse(rawSnap) as { label?: string | null };
          if (snap?.label && String(snap.label).trim()) location_label = String(snap.label).trim();
        } catch {
          // keep current label fallback
        }
      }
      return { ...row, location_label };
    });

    const activeTicket = await env.DB.prepare(
      `select id, number, type from tickets
       where equipment_id = ?
         and (
           (type != 'supplies' and visit_status is not null and visit_status not in ('completed', 'cancelled'))
           or (type = 'supplies' and supply_status is not null and supply_status not in ('delivered', 'cancelled'))
         )
       order by created_at desc
       limit 1`,
    )
      .bind(equipmentId)
      .first<{ id: string; number: string; type: string }>();

    return json(200, { equipment, items, activeTicket: activeTicket ?? null });
  }

  const equipmentOne = path.match(/^\/v1\/equipment\/([^/]+)$/);
  if ((request.method === "PUT" || request.method === "DELETE") && equipmentOne) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const equipmentId = decodeURIComponent(equipmentOne[1]!);
    const existing = await env.DB.prepare(
      `select id, company_id, location_id, model_id, serial, status, contract_preventive from equipment
       where id = ? and archived_serial is null`,
    )
      .bind(equipmentId)
      .first<{
        id: string;
        company_id: string;
        location_id: string | null;
        model_id: string;
        serial: string;
        status: string;
        contract_preventive: number;
      }>();
    if (!existing) return json(404, { error: "not_found" });

    if (actor.role === "client") {
      const link = await env.DB.prepare(`select 1 as ok from company_users where company_id = ? and user_id = ?`)
        .bind(existing.company_id, actor.id)
        .first<{ ok: number }>();
      if (!link) return forbid();
      if (request.method === "DELETE") return forbid();
      const body = (await request.json().catch(() => null)) as { locationId?: string } | null;
      const locationId = body?.locationId?.trim() ?? "";
      if (!locationId) return json(400, { error: "La sede es requerida" });
      const openTicket = await env.DB.prepare(
        `select id, number from tickets
         where equipment_id = ?
           and (
             (type != 'supplies' and visit_status is not null and visit_status not in ('completed', 'cancelled'))
             or (type = 'supplies' and supply_status is not null and supply_status not in ('delivered', 'cancelled'))
           )
         order by created_at desc
         limit 1`,
      )
        .bind(equipmentId)
        .first<{ id: string; number: string }>();
      if (openTicket) {
        return json(409, {
          error: `No se puede cambiar de sede con una solicitud activa (${openTicket.number}).`,
        });
      }
      const location = await env.DB.prepare(`select id, company_id from locations where id = ?`)
        .bind(locationId)
        .first<{ id: string; company_id: string }>();
      if (!location || location.company_id !== existing.company_id) {
        return json(400, { error: "La sede no pertenece a la empresa" });
      }
      const managed = await env.DB.prepare("select id from printer_rentals where equipment_id = ? and returned_at is null")
        .bind(equipmentId).first<{ id: string }>();
      if (managed && existing.location_id && existing.location_id !== locationId) {
        return json(409, { error: "Solicita el traslado de esta impresora a TecnoQuito" });
      }
      if (managed) {
        await env.DB.batch([
          env.DB.prepare("update equipment set location_id = ? where id = ? and location_id is null and archived_serial is null")
            .bind(locationId, equipmentId),
          env.DB.prepare(`update printer_rentals set location_id = ? where id = ? and location_id is null and returned_at is null
            and exists (select 1 from equipment where id = ? and location_id = ? and archived_serial is null)`)
            .bind(locationId, managed.id, equipmentId, locationId),
        ]);
        const updated = await env.DB.prepare("select id from equipment where id = ? and location_id = ? and archived_serial is null")
          .bind(equipmentId, locationId).first();
        if (!updated) return json(409, { error: "El equipo ya no está disponible para asignar a esa sede" });
      } else {
        await env.DB.prepare(`update equipment set location_id = ? where id = ?`).bind(locationId, equipmentId).run();
      }
      return json(200, { id: equipmentId });
    }

    if (actor.role !== "supervisor") return forbid();
    if (request.method === "DELETE") {
      const rental = await env.DB.prepare("select id from printer_rentals where equipment_id = ?")
        .bind(equipmentId).first();
      if (rental) return json(409, { error: "El equipo está vinculado a un alquiler." });
      const tickets = await env.DB.prepare(`select count(*) as n from tickets where equipment_id = ?`)
        .bind(equipmentId)
        .first<{ n: number }>();
      if ((tickets?.n ?? 0) > 0) {
        return json(409, { error: `No se puede eliminar: hay ${tickets?.n} ticket(s) con este equipo` });
      }
      await env.DB.prepare(`delete from equipment where id = ?`).bind(equipmentId).run();
      return new Response(null, { status: 204 });
    }
    const body = (await request.json().catch(() => null)) as {
      locationId?: string;
      modelId?: string;
      serial?: string;
      status?: "operational" | "attention" | "down";
      contractPreventive?: boolean;
    } | null;
    const locationId = body?.locationId?.trim() ?? "";
    const modelId = body?.modelId?.trim() ?? "";
    const serial = body?.serial?.trim() ?? "";
    const rental = await env.DB.prepare("select id from printer_rentals where equipment_id = ?")
      .bind(equipmentId).first();
    if (rental) {
      if (serial !== existing.serial || modelId !== existing.model_id || locationId !== existing.location_id) {
        return json(409, { error: "La serie, el modelo y la sede están vinculados al inventario." });
      }
      const status = body?.status ?? "operational";
      if (!["operational", "attention", "down"].includes(status)) return json(400, { error: "Estado inválido" });
      await env.DB.prepare(
        `update equipment set status = ?, contract_preventive = ? where id = ?`,
      )
        .bind(status, body?.contractPreventive ? 1 : 0, equipmentId)
        .run();
      return json(200, { id: equipmentId });
    }
    if (serial !== existing.serial || modelId !== existing.model_id) {
      if (serial !== existing.serial && await isInventorySerial(env, serial)) {
        return json(409, { error: INVENTORY_SERIAL_ERROR });
      }
    }
    const status = body?.status ?? "operational";
    if (!locationId || !modelId || !serial) return json(400, { error: "Sede, modelo y serie son requeridos" });
    if (!["operational", "attention", "down"].includes(status)) return json(400, { error: "Estado inválido" });
    await ensurePrinterModelsSynced(env);
    const notPrinter = await assertAssignablePrinter(env, modelId);
    if (notPrinter) return notPrinter;
    const location = await env.DB.prepare(`select id, company_id from locations where id = ?`)
      .bind(locationId)
      .first<{ id: string; company_id: string }>();
    if (!location || location.company_id !== existing.company_id) {
      return json(400, { error: "La sede no pertenece a la empresa" });
    }
    try {
      await env.DB.prepare(
        `update equipment set location_id = ?, model_id = ?, serial = ?, status = ?, contract_preventive = ? where id = ?`,
      )
        .bind(locationId, modelId, serial, status, body?.contractPreventive ? 1 : 0, equipmentId)
        .run();
    } catch {
      return json(409, { error: "Esa serie ya existe" });
    }
    return json(200, { id: equipmentId });
  }

  if (request.method === "GET" && path === "/v1/geo") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    await seedCatalog(env.DB);
    const provinces = await env.DB.prepare(`select id, name from geo_provinces order by name collate nocase`).all();
    const cantons = await env.DB.prepare(
      `select id, province_id, name from geo_cantons order by name collate nocase`,
    ).all();
    return json(200, { provinces: provinces.results, cantons: cantons.results });
  }

  const companyAvatar = path.match(/^\/v1\/companies\/([^/]+)\/avatar$/);
  if (request.method === "PUT" && companyAvatar) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const companyId = decodeURIComponent(companyAvatar[1]!);
    const body = (await request.json().catch(() => null)) as { imageKey?: string | null } | null;
    const imageKey = body?.imageKey === undefined ? undefined : body.imageKey?.trim() || null;
    if (imageKey === undefined) return json(400, { error: "invalid_body" });
    if (imageKey && !imageKey.startsWith("contacts/")) return json(400, { error: "Clave de imagen inválida" });
    const contact = await env.DB.prepare(
      `select u.id from company_users cu
       join "user" u on u.id = cu.user_id
       where cu.company_id = ?
       order by case when u.role = 'client' then 0 else 1 end, u.createdAt
       limit 1`,
    )
      .bind(companyId)
      .first<{ id: string }>();
    if (!contact) return json(400, { error: "La empresa no tiene un contacto para asignar foto" });
    if (imageKey && !imageKey.startsWith(`contacts/${contact.id}/`)) {
      return json(400, { error: "Clave de imagen inválida" });
    }
    const now = new Date().toISOString();
    await env.DB.prepare(`update "user" set image = ?, updatedAt = ? where id = ?`)
      .bind(imageKey, now, contact.id)
      .run();
    return json(200, { contactUserId: contact.id, imageKey });
  }

  if (request.method === "GET" && (path === "/v1/locations" || path === "/v1/equipment")) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const table = path.slice("/v1/".length);
    const locationSelect = `select t.*,
              p.name as province_name,
              c.name as canton_name,
              (select count(*) from equipment e where e.location_id = t.id and e.archived_serial is null) as equipment_count
       from locations t
       left join geo_provinces p on p.id = t.province_id
       left join geo_cantons c on c.id = t.canton_id`;
    const equipmentSelect = `select t.*,
              m.name as model_name,
              m.brand as model_brand,
              m.family as model_family,
              m.ppm as model_ppm,
              m.formats_json as model_formats_json,
              m.android as model_android,
              m.duplex_scanner as model_duplex_scanner,
              m.finisher as model_finisher,
              m.title as model_title,
              m.description as model_description,
              m.image_keys_json as model_image_keys_json,
              m.bullets_json as model_bullets_json,
              p.image_key as catalog_image_key,
              p.sku as catalog_sku,
              p.sale_price as catalog_sale_price,
              l.label as location_label,
              exists (select 1 from printer_rentals pr where pr.equipment_id = t.id) as inventory_managed
       from equipment t
       join equipment_models m on m.id = t.model_id
       left join catalog_products p on p.id = t.model_id
       left join locations l on l.id = t.location_id`;
    const scoped =
      table === "locations"
        ? actor.role === "supervisor"
          ? locationSelect
          : actor.role === "client"
            ? `${locationSelect} join company_users cu on cu.company_id = t.company_id where cu.user_id = ?`
            : `${locationSelect} where 1 = 0`
        : actor.role === "supervisor"
          ? `${equipmentSelect} where t.archived_serial is null`
          : actor.role === "client"
            ? `${equipmentSelect} join company_users cu on cu.company_id = t.company_id where cu.user_id = ? and t.archived_serial is null`
            : `${equipmentSelect} where 1 = 0`;
    const query = env.DB.prepare(scoped);
    const { results } = actor.role === "client" ? await query.bind(actor.id).all() : await query.all();
    if (table === "locations" && actor.role === "client") {
      const settings = await loadServicePrices(env.DB);
      return json(200, { items: results.map((location) => ({
        ...location,
        service_price_cents: servicePriceForLocation(settings, String(location.province_id), String(location.canton_id)),
      })) });
    }
    return json(200, { items: results });
  }

  if (request.method === "GET" && path === "/v1/tickets") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    return json(200, { tickets: await visibleTickets(env.DB, actor) });
  }

  if (request.method === "POST" && path === "/v1/tickets") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role === "technician") return forbid();
    const body = (await request.json().catch(() => null)) as {
      companyId?: string;
      locationId?: string;
      equipmentId?: string;
      type?: "corrective" | "preventive" | "supplies";
      notes?: string | null;
      partsBringing?: string[] | null;
      urgency?: "normal" | "urgent" | null;
      requestPhotos?: string[] | null;
      scheduledAt?: string | null;
      contactOverride?: {
        accessContact?: string;
        accessContactTitle?: string;
        phone?: string;
        notes?: string;
      };
    } | null;
    if (!body?.companyId || !body.locationId || !body.equipmentId || !body.type) return json(400, { error: "invalid_body" });
    if (actor.role === "client") {
      const link = await env.DB.prepare(`select 1 as ok from company_users where company_id = ? and user_id = ?`)
        .bind(body.companyId, actor.id)
        .first();
      if (!link) return forbid();
    }
    const equipment = await env.DB.prepare(
      `select id, company_id, location_id from equipment where id = ? and archived_serial is null`,
    )
      .bind(body.equipmentId)
      .first<{ id: string; company_id: string; location_id: string | null }>();
    if (!equipment || equipment.company_id !== body.companyId) {
      return json(400, { error: "Equipo inválido para la empresa" });
    }
    if (!equipment.location_id) return json(409, { error: "Asigna una sede a la impresora antes de solicitar el servicio" });
    const locationId = equipment.location_id;
    if (equipment.location_id && equipment.location_id !== body.locationId) {
      return json(400, { error: "El equipo no pertenece a esa sede" });
    }
    const location = await env.DB.prepare(
      `select id, company_id, label, address, phone, access_contact, access_contact_title, notes, latitude, longitude
       from locations where id = ?`,
    )
      .bind(locationId)
      .first<{
        id: string;
        company_id: string;
        label: string;
        address: string | null;
        phone: string | null;
        access_contact: string | null;
        access_contact_title: string | null;
        notes: string | null;
        latitude: number | null;
        longitude: number | null;
      }>();
    if (!location || location.company_id !== body.companyId) {
      return json(400, { error: "Sede inválida para la empresa" });
    }
    const openTicket = await env.DB.prepare(
      `select id, number from tickets
       where equipment_id = ?
         and (
           (type != 'supplies' and visit_status is not null and visit_status not in ('completed', 'cancelled'))
           or (type = 'supplies' and supply_status is not null and supply_status not in ('delivered', 'cancelled'))
         )
       order by created_at desc
       limit 1`,
    )
      .bind(body.equipmentId)
      .first<{ id: string; number: string }>();
    if (openTicket) {
      return json(409, {
        error: `Ya hay una solicitud activa (${openTicket.number}). Finalízala antes de pedir otra.`,
      });
    }
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const number = `TQ-${Date.now()}`;
    const visit = body.type === "supplies" ? null : "requested";
    const supply = body.type === "supplies" ? "requested" : null;
    const partsJson = JSON.stringify(
      Array.isArray(body.partsBringing)
        ? body.partsBringing.map((p) => String(p).trim()).filter(Boolean)
        : [],
    );
    if (body.type === "preventive" && body.urgency === "urgent") {
      return json(400, { error: "El mantenimiento preventivo no puede ser urgente" });
    }
    const urgency =
      body.type === "preventive"
        ? "normal"
        : body.urgency === "urgent"
          ? "urgent"
          : body.urgency === "normal"
            ? "normal"
            : null;
    const requestPhotos = Array.isArray(body.requestPhotos)
      ? body.requestPhotos
          .map((key) => String(key).trim())
          .filter((key) => key.startsWith(`tickets/${id}/`) || key.startsWith(`tickets/pending/${actor.id}/`))
          .slice(0, 6)
      : [];
    const override = body.contactOverride;
    const locationSnapshot = JSON.stringify({
      id: location.id,
      label: location.label,
      address: location.address,
      phone: override?.phone?.trim() || location.phone,
      access_contact: override?.accessContact?.trim() || location.access_contact,
      access_contact_title: override?.accessContactTitle?.trim() || location.access_contact_title,
      notes: override?.notes?.trim() || location.notes,
      latitude: location.latitude,
      longitude: location.longitude,
      captured_at: now,
    });
    const scheduledAt = actor.role === "supervisor" ? body.scheduledAt?.trim() || null : null;
    await env.DB.prepare(
      `insert into tickets (id, number, type, company_id, location_id, equipment_id, visit_status, supply_status, scheduled_at, notes, urgency, parts_bringing_json, request_photos_json, location_snapshot_json, created_by, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        number,
        body.type,
        body.companyId,
        locationId,
        body.equipmentId,
        visit,
        supply,
        scheduledAt,
        body.notes?.trim() || null,
        urgency,
        partsJson,
        JSON.stringify(requestPhotos),
        locationSnapshot,
        actor.id,
        now,
        now,
      )
      .run();
    if (visit) {
      await env.DB.prepare(`insert into ticket_events (id, ticket_id, status, at, actor_id) values (?, ?, ?, ?, ?)`)
        .bind(crypto.randomUUID(), id, "requested", now, actor.id)
        .run();
    }
    const company = await env.DB.prepare(`select name from companies where id = ?`)
      .bind(body.companyId)
      .first<{ name: string }>();
    const typeLabel =
      body.type === "supplies" ? "Insumos" : body.type === "preventive" ? "Preventivo" : "Correctivo";
    const supervisors = await env.DB.prepare(
      `select id from "user" where role = 'supervisor' and active = 1`,
    ).all<{ id: string }>();
    const title = "Nueva solicitud";
    const bodyText = [
      company?.name?.trim() || "Cliente",
      number,
      location.label || "Sede",
      typeLabel,
    ].join(" · ");
    for (const row of supervisors.results ?? []) {
      await env.DB.prepare(
        `insert into notifications (id, user_id, kind, title, body, ticket_id, created_at)
         values (?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(crypto.randomUUID(), row.id, "ticket_created", title, bodyText, id, now)
        .run();
    }
    if ((supervisors.results?.length ?? 0) > 0) {
      await notifyUsers(
        env,
        supervisors.results.map((row) => row.id),
        title,
        bodyText,
      );
    }
    return json(201, { id, number });
  }

  const ticketRequestPhotos = path.match(/^\/v1\/tickets\/([^/]+)\/request-photos$/);
  if (request.method === "PUT" && ticketRequestPhotos) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const id = decodeURIComponent(ticketRequestPhotos[1]!);
    if (!(await canSeeTicket(env.DB, actor, id))) return forbid();
    if (actor.role === "technician") return forbid();
    const ticket = await env.DB.prepare(
      `select id, visit_status, supply_status, created_by, created_at from tickets where id = ?`,
    )
      .bind(id)
      .first<{
        id: string;
        visit_status: string | null;
        supply_status: string | null;
        created_by: string | null;
        created_at: string | null;
      }>();
    if (!ticket) return json(404, { error: "not_found" });
    if (actor.role === "client" && ticket.created_by !== actor.id) return forbid();
    if (
      actor.role === "client" &&
      !clientCanEditTicket({
        visitStatus: ticket.visit_status,
        supplyStatus: ticket.supply_status,
        createdAt: ticket.created_at,
      })
    ) {
      return json(400, { error: "Ya no se pueden modificar fotos de esta solicitud" });
    }
    const body = (await request.json().catch(() => null)) as { photos?: string[] } | null;
    const photos = Array.isArray(body?.photos)
      ? body!.photos
          .map((key) => String(key).trim())
          .filter((key) => key.startsWith(`tickets/${id}/`))
          .slice(0, 6)
      : [];
    await env.DB.prepare(`update tickets set request_photos_json = ?, updated_at = ? where id = ?`)
      .bind(JSON.stringify(photos), new Date().toISOString(), id)
      .run();
    return json(200, { id, photos });
  }

  const ticketOne = path.match(/^\/v1\/tickets\/([^/]+)$/);
  if (request.method === "PUT" && ticketOne) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role === "technician") return forbid();
    const id = decodeURIComponent(ticketOne[1]!);
    if (!(await canSeeTicket(env.DB, actor, id))) return forbid();
    const existing = await env.DB.prepare(
      `select id, visit_status, supply_status, created_by, type, created_at from tickets where id = ?`,
    )
      .bind(id)
      .first<{
        id: string;
        visit_status: string | null;
        supply_status: string | null;
        created_by: string | null;
        type: string;
        created_at: string | null;
      }>();
    if (!existing) return json(404, { error: "not_found" });
    if (actor.role === "client") {
      if (existing.created_by !== actor.id) return forbid();
      if (
        !clientCanEditTicket({
          visitStatus: existing.visit_status,
          supplyStatus: existing.supply_status,
          createdAt: existing.created_at,
        })
      ) {
        return json(400, { error: "Ya no se puede modificar esta solicitud" });
      }
    }
    const body = (await request.json().catch(() => null)) as {
      notes?: string | null;
      partsBringing?: string[] | null;
      urgency?: "normal" | "urgent" | null;
      scheduledAt?: string | null;
    } | null;
    const notes = body?.notes === undefined ? undefined : body.notes?.trim() || null;
    const partsJson =
      actor.role === "client"
        ? undefined
        : body?.partsBringing === undefined
          ? undefined
          : JSON.stringify(
              Array.isArray(body.partsBringing)
                ? body.partsBringing.map((p) => String(p).trim()).filter(Boolean)
                : [],
            );
    const urgency = body?.urgency === undefined ? undefined : body.urgency;
    if (urgency != null && urgency !== "normal" && urgency !== "urgent") {
      return json(400, { error: "Urgencia inválida" });
    }
    if (existing.type === "preventive" && urgency === "urgent") {
      return json(400, { error: "El mantenimiento preventivo no puede ser urgente" });
    }
    const scheduledAt =
      actor.role === "supervisor" && body?.scheduledAt !== undefined ? body.scheduledAt?.trim() || null : undefined;
    if (scheduledAt !== undefined) {
      if (
        existing.visit_status === "en_route" ||
        existing.visit_status === "on_site" ||
        existing.visit_status === "completed" ||
        existing.visit_status === "cancelled"
      ) {
        return json(400, { error: "No se puede modificar la fecha cuando el técnico ya está en camino" });
      }
    }
    const now = new Date().toISOString();
    const sets: string[] = [];
    const values: unknown[] = [];
    if (notes !== undefined) {
      sets.push("notes = ?");
      values.push(notes);
    }
    if (partsJson !== undefined) {
      sets.push("parts_bringing_json = ?");
      values.push(partsJson);
    }
    if (urgency !== undefined) {
      sets.push("urgency = ?");
      values.push(urgency);
    }
    if (scheduledAt !== undefined) {
      sets.push("scheduled_at = ?");
      values.push(scheduledAt);
    }
    if (sets.length === 0) {
      return json(400, { error: "Nada que actualizar" });
    }
    sets.push("updated_at = ?");
    values.push(now, id);
    await env.DB.prepare(`update tickets set ${sets.join(", ")} where id = ?`).bind(...values).run();
    if (scheduledAt !== undefined) {
      const dayLabel = scheduledAt ? scheduledAt.slice(0, 10) : "sin fecha";
      await env.DB.prepare(
        `insert into ticket_events (id, ticket_id, status, at, actor_id, note) values (?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          crypto.randomUUID(),
          id,
          existing.visit_status || existing.supply_status || "scheduled",
          now,
          actor.id,
          `Fecha reprogramada a ${dayLabel}`,
        )
        .run();
    }
    return json(200, { id });
  }

  const liveLocationMatch = request.method === "GET" ? path.match(/^\/v1\/tickets\/([^/]+)\/live-location$/) : null;
  if (liveLocationMatch) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const ticketId = decodeURIComponent(liveLocationMatch[1]);
    const ticket = await env.DB.prepare(
      `select id, company_id, visit_status, technician_id from tickets where id = ?`,
    )
      .bind(ticketId)
      .first<{
        id: string;
        company_id: string;
        visit_status: string | null;
        technician_id: string | null;
      }>();
    if (!ticket) return json(404, { error: "not_found" });
    if (actor.role === "client") {
      const link = await env.DB.prepare(`select 1 as ok from company_users where company_id = ? and user_id = ?`)
        .bind(ticket.company_id, actor.id)
        .first();
      if (!link) return forbid();
    } else if (actor.role !== "supervisor" && ticket.technician_id !== actor.id) {
      return forbid();
    }
    if (ticket.visit_status !== "en_route" || !ticket.technician_id) {
      return json(200, { active: false, status: ticket.visit_status, location: null });
    }
    const loc = await env.DB.prepare(
      `select l.technician_id as technicianId, u.name, l.latitude, l.longitude, l.updated_at as updatedAt
       from technician_locations l
       join user u on u.id = l.technician_id
       where l.technician_id = ?`,
    )
      .bind(ticket.technician_id)
      .first<{
        technicianId: string;
        name: string;
        latitude: number;
        longitude: number;
        updatedAt: string;
      }>();
    return json(200, {
      active: true,
      status: ticket.visit_status,
      location: loc ?? null,
    });
  }

  if (request.method === "GET" && path === "/v1/notifications") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const unreadOnly = new URL(request.url).searchParams.get("unread") === "1";
    const { results } = await env.DB.prepare(
      `select id, kind, title, body, ticket_id, read_at, created_at
       from notifications
       where user_id = ? ${unreadOnly ? "and read_at is null" : ""}
       order by created_at desc
       limit 50`,
    )
      .bind(actor.id)
      .all<{
        id: string;
        kind: string;
        title: string;
        body: string;
        ticket_id: string | null;
        read_at: string | null;
        created_at: string;
      }>();
    const unreadRow = await env.DB.prepare(
      `select count(*) as n from notifications where user_id = ? and read_at is null`,
    )
      .bind(actor.id)
      .first<{ n: number }>();
    return json(200, {
      notifications: results ?? [],
      unread: Number(unreadRow?.n ?? 0),
    });
  }

  const notificationRead = path.match(/^\/v1\/notifications\/([^/]+)\/read$/);
  if (request.method === "POST" && notificationRead) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const id = decodeURIComponent(notificationRead[1]!);
    const exists = await env.DB.prepare(
      `select id from notifications where id = ? and user_id = ?`,
    )
      .bind(id, actor.id)
      .first<{ id: string }>();
    if (!exists) return json(404, { error: "not_found" });
    await env.DB.prepare(`update notifications set read_at = coalesce(read_at, ?) where id = ? and user_id = ?`)
      .bind(new Date().toISOString(), id, actor.id)
      .run();
    return json(200, { id });
  }

  const equipmentVerification = path.match(/^\/v1\/tickets\/([^/]+)\/verify-equipment$/);
  if (request.method === "POST" && equipmentVerification) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const id = decodeURIComponent(equipmentVerification[1]!);
    if (actor.role !== "technician") return forbid();
    const ticket = await env.DB.prepare(
      `select * from tickets where id = ? and technician_id = ? and type != 'supplies'`,
    ).bind(id, actor.id).first<Record<string, unknown>>();
    if (!ticket) return forbid();
    if (ticket.visit_status !== "on_site" || !ticket.equipment_verification_required) {
      return json(409, { error: "La visita no está esperando una verificación en sitio" });
    }
    if (ticket.equipment_verified_at) return json(200, { status: "verified" });
    const body = await request.json().catch(() => null) as { serial?: unknown; action?: unknown; reason?: unknown } | null;
    const serial = typeof body?.serial === "string" ? body.serial.trim().toUpperCase() : "";
    if (!serial || serial.length > 150 || !["check", "confirm", "report"].includes(String(body?.action))) {
      return json(400, { error: "Ingresa un número de serie válido" });
    }
    const candidate = await env.DB.prepare(
      `select e.id, m.name from equipment e join equipment_models m on m.id = e.model_id
       where e.company_id = ? and e.location_id = ? and e.archived_serial is null and upper(e.serial) = ?
       limit 2`,
    ).bind(ticket.company_id, ticket.location_id, serial).all<{ id: string; name: string }>();
    const equipment = candidate.results.length === 1 ? candidate.results[0] : null;
    const now = new Date().toISOString();
    if (body?.action === "report") {
      if (equipment) return json(409, { error: "La serie ahora figura en la sede. Verifícala de nuevo." });
      const note = `Serie por revisar en Oficina: ${serial}`;
      await env.DB.batch([
        env.DB.prepare(`insert into ticket_events (id, ticket_id, status, at, actor_id, note)
          select ?, id, 'equipment_verification_reported', ?, ?, ? from tickets
          where id = ? and technician_id = ? and visit_status = 'on_site' and equipment_verified_at is null
            and not exists (select 1 from ticket_events where ticket_id = ? and note = ?)`)
          .bind(crypto.randomUUID(), now, actor.id, note, id, actor.id, id, note),
        env.DB.prepare(`insert into notifications (id, user_id, kind, title, body, ticket_id, created_at)
          select lower(hex(randomblob(16))), u.id, 'equipment_verification_reported',
            'Serie de impresora por revisar', ?, ?, ? from "user" u
          where u.role = 'supervisor' and u.active = 1 and changes() = 1`)
          .bind(`${ticket.number} · ${note}`, id, now),
      ]);
      return json(200, { status: "reported" });
    }
    if (!equipment) return json(200, { status: "review" });
    const correction = equipment.id !== ticket.equipment_id;
    if (correction && body?.action === "check") {
      return json(200, { status: "correction", equipmentName: equipment.name });
    }
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : "";
    if (correction && !reason) return json(400, { error: "Escribe el motivo de la corrección" });
    const update = env.DB.prepare(
      `update tickets set equipment_id = ?, equipment_verified_at = ?, updated_at = ?,
         original_equipment_id = case when equipment_id != ? then equipment_id else original_equipment_id end
       where id = ? and technician_id = ? and visit_status = 'on_site' and equipment_verified_at is null
         and exists (select 1 from equipment e where e.id = ? and e.company_id = tickets.company_id
           and e.location_id = tickets.location_id and e.archived_serial is null and upper(e.serial) = ?)
         and (equipment_id = ? or (
           not exists (select 1 from visit_reports vr where vr.ticket_id = tickets.id
             and (vr.status != 'draft' or vr.updated_at != vr.created_at))
           and not exists (select 1 from tickets other where other.id != tickets.id and other.equipment_id = ?
             and other.visit_status in ('requested', 'scheduled', 'en_route', 'on_site'))
         ))`,
    ).bind(equipment.id, now, now, equipment.id, id, actor.id, equipment.id, serial, equipment.id, equipment.id);
    const [result] = correction ? await env.DB.batch([
      update,
      env.DB.prepare(`insert into ticket_events (id, ticket_id, status, at, actor_id, note)
        select ?, ?, 'equipment_corrected', ?, ?, ? where changes() = 1`)
        .bind(crypto.randomUUID(), id, now, actor.id, `Equipo corregido a la serie ${serial}. Motivo: ${reason}`),
    ]) : [await update.run()];
    if (!result?.meta.changes) return json(409, { error: "No se pudo verificar el equipo. Si el informe ya empezó o existe otra visita activa, contacta a Oficina." });
    return json(200, { status: "verified" });
  }

  const transition = path.match(/^\/v1\/tickets\/([^/]+)\/transition$/);
  if (request.method === "POST" && transition) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const id = transition[1]!;
    if (!(await canSeeTicket(env.DB, actor, id))) return forbid();
    const ticket = await env.DB.prepare(`select * from tickets where id = ?`).bind(id).first<Record<string, string>>();
    if (!ticket) return json(404, { error: "not_found" });
    const body = (await request.json().catch(() => null)) as {
      to?: string;
      note?: string | null;
      deliveryPhotoKey?: string | null;
    } | null;
    const to = body?.to ?? "";
    const note = body?.note?.trim().slice(0, 300) || null;
    const kind = ticket.type === "supplies" ? "supply" : "visit";
    const from = kind === "supply" ? ticket.supply_status : ticket.visit_status;
    if (actor.role === "technician" && to === "completed" && ticket.equipment_verification_required && !ticket.equipment_verified_at) {
      return json(409, { error: "Verifica el número de serie de la impresora antes de continuar" });
    }
    const deliveryPhotoKey = body?.deliveryPhotoKey?.trim() || null;
    if (kind === "supply" && to === "delivered") {
      if (!deliveryPhotoKey || !deliveryPhotoKey.startsWith(`tickets/${id}/delivery-`)) {
        return json(400, { error: "Debes adjuntar la foto de entrega para marcar el pedido como entregado" });
      }
    }
    const supervisorCancel =
      actor.role === "supervisor" &&
      to === "cancelled" &&
      from !== "completed" &&
      from !== "delivered" &&
      from !== "cancelled";
    const allowed =
      supervisorCancel || (kind === "supply" ? canTransitionSupply(from, to) : canTransitionVisit(from, to));
    if (!allowed || !roleAllowsTransition(actor.role, from, to, kind)) return json(409, { error: "invalid_transition" });
    const column = kind === "supply" ? "supply_status" : "visit_status";
    const now = new Date().toISOString();
    if (kind === "supply" && to === "delivered" && deliveryPhotoKey) {
      await env.DB.prepare(
        `update tickets set ${column} = ?, delivery_photo_key = ?, updated_at = ? where id = ?`,
      )
        .bind(to, deliveryPhotoKey, now, id)
        .run();
    } else if (kind === "visit" && to === "on_site") {
      await env.DB.prepare(`update tickets set visit_status = ?, equipment_verification_required = 1, updated_at = ? where id = ?`)
        .bind(to, now, id).run();
    } else {
      await env.DB.prepare(`update tickets set ${column} = ?, updated_at = ? where id = ?`).bind(to, now, id).run();
    }
    await env.DB.prepare(
      `insert into ticket_events (id, ticket_id, status, at, actor_id, note) values (?, ?, ?, ?, ?, ?)`,
    )
      .bind(crypto.randomUUID(), id, to, now, actor.id, note)
      .run();
    if (kind === "visit" && to === "on_site") {
      const template = await loadOfficialTemplate(env);
      const templateId = template?.id || OFFICIAL_TEMPLATE_ID;
      await env.DB.prepare(
        `insert into visit_reports (
           ticket_id, template_id, symptom, tasks_json, technical_notes, parts,
           photos_json, signer_name, signer_title, status, rendered_md,
           checklist_json, toner_levels_json, toner_type, worn_parts, observations, result,
           payment_method, payment_other, arrived_at, created_at, updated_at
         ) values (?, ?, '', '[]', '', '', '[]', '', '', 'draft', '', '{}', '{}', '', '', '', '', '', '', ?, ?, ?)
         on conflict(ticket_id) do update set
           arrived_at = coalesce(visit_reports.arrived_at, excluded.arrived_at),
           template_id = coalesce(visit_reports.template_id, excluded.template_id),
           updated_at = excluded.updated_at`,
      )
        .bind(id, templateId, now, now, now)
        .run();
    }
    const clientIds = await companyClientIds(env.DB, ticket.company_id);
    const location = await env.DB.prepare(`select label from locations where id = ?`)
      .bind(ticket.location_id)
      .first<{ label: string }>();
    const title = statusTitle(kind, to);
    const bodyText = [
      ticket.number,
      location?.label || "Sede",
      statusLabel(kind, to),
      note ? `Motivo: ${note}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    await createUserNotifications(env, clientIds, {
      kind: "ticket_status",
      title,
      body: bodyText,
      ticketId: id,
      now,
    });
    if (ticket.technician_id && ticket.technician_id !== actor.id) {
      await createUserNotifications(env, [ticket.technician_id], {
        kind: "ticket_status",
        title,
        body: bodyText,
        ticketId: id,
        now,
      });
    }
    return json(200, { id, status: to });
  }

  if (request.method === "POST" && path === "/v1/assign/suggest") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const body = (await request.json().catch(() => null)) as { latitude?: number; longitude?: number } | null;
    const { results } = await env.DB.prepare(
      `select t.user_id as id, t.specialty, t.active, t.last_assigned_at as lastAssignedAt,
              l.latitude, l.longitude
       from technicians t
       left join technician_locations l on l.technician_id = t.user_id
       where t.active = 1`,
    ).all<{ id: string; specialty: string; active: number; lastAssignedAt: string | null; latitude: number | null; longitude: number | null }>();
    const picked = suggestTechnician(
      results.map((row) => ({
        id: row.id,
        specialty: row.specialty,
        active: row.active === 1,
        lastAssignedAt: row.lastAssignedAt,
        dayLoad: 0,
        latitude: row.latitude,
        longitude: row.longitude,
      })),
      { latitude: body?.latitude ?? null, longitude: body?.longitude ?? null },
    );
    return json(200, { technicianId: picked?.id ?? null });
  }

  if (request.method === "GET" && path === "/v1/technicians") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const { results } = await env.DB.prepare(
      `select u.id, u.name, u.email, t.specialty, t.active
       from technicians t
       join "user" u on u.id = t.user_id
       where t.active = 1 and u.active = 1
       order by u.name collate nocase`,
    ).all<{ id: string; name: string; email: string; specialty: string; active: number }>();
    return json(200, {
      technicians: results.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        specialty: row.specialty,
        active: row.active === 1,
      })),
    });
  }

  /** Oficina: todos los técnicos (con o sin acceso) para Equipo TecnoQuito. */
  if (request.method === "GET" && path === "/v1/team/technicians") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const { results } = await env.DB.prepare(
      `select u.id, u.name, u.email, u.phone, u.image, u.active as user_active,
              t.specialty, t.active as tech_active, t.last_assigned_at
       from technicians t
       join "user" u on u.id = t.user_id
       where u.role = 'technician'
       order by u.active desc, u.name collate nocase`,
    ).all<{
      id: string;
      name: string;
      email: string;
      phone: string | null;
      image: string | null;
      user_active: number;
      specialty: string;
      tech_active: number;
      last_assigned_at: string | null;
    }>();
    return json(200, {
      technicians: results.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        image: row.image,
        specialty: row.specialty,
        lastAssignedAt: row.last_assigned_at,
        accessAllowed: row.user_active === 1 && row.tech_active === 1,
      })),
    });
  }

  const teamTechOne = path.match(/^\/v1\/team\/technicians\/([^/]+)$/);
  if (request.method === "GET" && teamTechOne) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const id = decodeURIComponent(teamTechOne[1]!);
    const row = await env.DB.prepare(
      `select u.id, u.name, u.email, u.phone, u.image, u.active as user_active, u.createdAt as created_at,
              t.specialty, t.active as tech_active, t.last_assigned_at
       from technicians t
       join "user" u on u.id = t.user_id
       where t.user_id = ? and u.role = 'technician'`,
    )
      .bind(id)
      .first<{
        id: string;
        name: string;
        email: string;
        phone: string | null;
        image: string | null;
        user_active: number;
        created_at: string;
        specialty: string;
        tech_active: number;
        last_assigned_at: string | null;
      }>();
    if (!row) return json(404, { error: "not_found" });
    return json(200, {
      technician: {
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        image: row.image,
        specialty: row.specialty,
        createdAt: row.created_at,
        lastAssignedAt: row.last_assigned_at,
        accessAllowed: row.user_active === 1 && row.tech_active === 1,
      },
    });
  }

  const teamTechAccess = path.match(/^\/v1\/team\/technicians\/([^/]+)\/access$/);
  if (request.method === "PUT" && teamTechAccess) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const id = decodeURIComponent(teamTechAccess[1]!);
    if (id === actor.id) return json(400, { error: "No puedes restringir tu propia cuenta" });
    const body = (await request.json().catch(() => null)) as { accessAllowed?: boolean } | null;
    if (typeof body?.accessAllowed !== "boolean") return json(400, { error: "invalid_body" });
    const exists = await env.DB.prepare(
      `select t.user_id from technicians t join "user" u on u.id = t.user_id
       where t.user_id = ? and u.role = 'technician'`,
    )
      .bind(id)
      .first<{ user_id: string }>();
    if (!exists) return json(404, { error: "not_found" });
    const flag = body.accessAllowed ? 1 : 0;
    await env.DB.prepare(`update "user" set active = ?, updatedAt = ? where id = ?`)
      .bind(flag, new Date().toISOString(), id)
      .run();
    await env.DB.prepare(`update technicians set active = ? where user_id = ?`).bind(flag, id).run();
    if (!body.accessAllowed) {
      await env.DB.prepare(`delete from session where "userId" = ?`).bind(id).run();
    }
    return json(200, { id, accessAllowed: body.accessAllowed });
  }

  /** Técnico reporta su GPS (solo mientras la PWA está abierta). */
  if (request.method === "POST" && path === "/v1/technician/location") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "technician") return forbid();
    const tech = await env.DB.prepare(`select user_id from technicians where user_id = ? and active = 1`)
      .bind(actor.id)
      .first<{ user_id: string }>();
    if (!tech) return forbid();
    const body = (await request.json().catch(() => null)) as {
      latitude?: number;
      longitude?: number;
      accuracy?: number | null;
      ticketId?: string | null;
    } | null;
    const latitude = body?.latitude;
    const longitude = body?.longitude;
    if (
      latitude == null ||
      longitude == null ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return json(400, { error: "Coordenadas inválidas" });
    }
    const accuracy =
      body?.accuracy != null && Number.isFinite(body.accuracy) ? Math.max(0, Number(body.accuracy)) : null;
    let ticketId: string | null = body?.ticketId?.trim() || null;
    if (ticketId) {
      const owned = await env.DB.prepare(
        `select id from tickets where id = ? and technician_id = ?`,
      )
        .bind(ticketId, actor.id)
        .first<{ id: string }>();
      if (!owned) ticketId = null;
    }
    const now = new Date().toISOString();
    await env.DB.prepare(
      `insert into technician_locations (technician_id, latitude, longitude, accuracy, ticket_id, updated_at)
       values (?, ?, ?, ?, ?, ?)
       on conflict(technician_id) do update set
         latitude = excluded.latitude,
         longitude = excluded.longitude,
         accuracy = excluded.accuracy,
         ticket_id = excluded.ticket_id,
         updated_at = excluded.updated_at`,
    )
      .bind(actor.id, latitude, longitude, accuracy, ticketId, now)
      .run();
    return json(200, { updatedAt: now });
  }

  /** Oficina: ubicaciones recientes de técnicos (rastreador). */
  if (request.method === "GET" && path === "/v1/technician-locations") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const url = new URL(request.url);
    const technicianId = url.searchParams.get("technicianId")?.trim() || null;
    const locationSql = `select u.id as technician_id, u.name, l.latitude, l.longitude, l.accuracy, l.ticket_id, l.updated_at
       from technicians t
       join "user" u on u.id = t.user_id
       join technician_locations l on l.technician_id = t.user_id
       where t.active = 1 and u.active = 1`;
    const stmt = technicianId
      ? env.DB.prepare(`${locationSql} and t.user_id = ? order by u.name collate nocase`).bind(technicianId)
      : env.DB.prepare(`${locationSql} order by u.name collate nocase`);
    const { results } = await stmt.all<{
      technician_id: string;
      name: string;
      latitude: number;
      longitude: number;
      accuracy: number | null;
      ticket_id: string | null;
      updated_at: string;
    }>();
    return json(200, {
      locations: results.map((row) => ({
        technicianId: row.technician_id,
        name: row.name,
        latitude: row.latitude,
        longitude: row.longitude,
        accuracy: row.accuracy,
        ticketId: row.ticket_id,
        updatedAt: row.updated_at,
      })),
    });
  }

  if (request.method === "POST" && path === "/v1/routes/cluster") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const { results } = await env.DB.prepare(
      `select t.id, l.latitude as lat, l.longitude as lng, t.urgency
       from tickets t join locations l on l.id = t.location_id
       where t.visit_status = 'requested' and l.latitude is not null`,
    ).all<{ id: string; lat: number; lng: number; urgency: string | null }>();
    const groups = clusterTickets(
      results.map((row) => ({ id: row.id, lat: row.lat, lng: row.lng, urgent: row.urgency === "urgent" })),
    );
    return json(200, { groups });
  }

  if (request.method === "POST" && path === "/v1/routes/publish") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const body = (await request.json().catch(() => null)) as {
      date?: string;
      groups?: Array<{
        id?: string;
        technicianId?: string | null;
        ticketIds?: string[];
        times?: string[];
      }>;
    } | null;
    if (!body?.date || !Array.isArray(body.groups)) return json(400, { error: "invalid_body" });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date)) return json(400, { error: "Fecha inválida" });

    const normalized = body.groups.map((group, index) => {
      const ticketIds = Array.isArray(group.ticketIds)
        ? group.ticketIds.map((id) => String(id).trim()).filter(Boolean)
        : [];
      const times = Array.isArray(group.times)
        ? group.times.map((slot) => String(slot).trim())
        : [];
      return {
        id: group.id?.trim() || `g${index + 1}`,
        technicianId: group.technicianId?.trim() || null,
        ticketIds,
        times,
      };
    });

    const assignable = normalized.filter((group) => group.technicianId && group.ticketIds.length > 0);
    const now = new Date().toISOString();

    const techNotifs = new Map<string, { isNew: boolean; ticketIds: string[] }>();
    const techHadPriorRoute = new Map<string, boolean>();
    for (const group of assignable) {
      const tid = group.technicianId;
      if (!tid || techHadPriorRoute.has(tid)) continue;
      const existingTechDay = await env.DB.prepare(
        `select count(*) as n from tickets
         where technician_id = ? and visit_status = 'scheduled' and substr(scheduled_at, 1, 10) = ?`,
      )
        .bind(tid, body.date)
        .first<{ n: number }>();
      techHadPriorRoute.set(tid, (existingTechDay?.n ?? 0) > 0);
    }

    for (const group of assignable) {
      const tech = await env.DB.prepare(
        `select t.user_id from technicians t join "user" u on u.id = t.user_id
         where t.user_id = ? and t.active = 1 and u.active = 1`,
      )
        .bind(group.technicianId)
        .first();
      if (!tech) return json(400, { error: "Técnico inválido" });

      let techHadChange = false;
      const techIsNewRoute = !(group.technicianId ? techHadPriorRoute.get(group.technicianId) : false);
      const changedTicketIds: string[] = [];

      for (const ticketId of group.ticketIds) {
        const ticket = await env.DB.prepare(
          `select t.id, t.number, t.type, t.visit_status, t.technician_id, t.scheduled_at, c.name as company_name
           from tickets t
           join companies c on c.id = t.company_id
           where t.id = ?`,
        )
          .bind(ticketId)
          .first<{
            id: string;
            number: string;
            type: string;
            visit_status: string | null;
            technician_id: string | null;
            scheduled_at: string | null;
            company_name: string;
          }>();
        if (!ticket || ticket.type === "supplies") {
          return json(400, { error: `Ticket no asignable: ${ticketId}` });
        }
        if (ticket.visit_status === "en_route") {
          return json(409, {
            error: `No se actualizó ${ticket.number} (${ticket.company_name}): el técnico ya inició el camino.`,
          });
        }
        if (ticket.visit_status === "on_site") {
          return json(409, {
            error: `No se actualizó ${ticket.number} (${ticket.company_name}): el técnico ya está en sitio.`,
          });
        }
        if (ticket.visit_status === "completed") {
          return json(409, {
            error: `No se actualizó ${ticket.number} (${ticket.company_name}): la visita ya finalizó.`,
          });
        }
        if (ticket.visit_status === "cancelled") {
          return json(409, {
            error: `No se actualizó ${ticket.number} (${ticket.company_name}): la visita está cancelada.`,
          });
        }
        if (ticket.visit_status !== "requested" && ticket.visit_status !== "scheduled") {
          return json(409, {
            error: `No se actualizó ${ticket.number} (${ticket.company_name}): estado no editable (${ticket.visit_status}).`,
          });
        }
        const from = ticket.visit_status;
        const to = "scheduled";
        const stopIndex = group.ticketIds.indexOf(ticketId);
        const rawTime = group.times[stopIndex] || "";
        const timeOk = /^\d{2}:\d{2}$/.test(rawTime);
        let scheduledAt: string;
        if (timeOk) {
          scheduledAt = `${body.date}T${rawTime}:00`;
        } else {
          const hour = 8 + Math.floor(Math.max(0, stopIndex) / 2);
          const minute = Math.max(0, stopIndex) % 2 === 0 ? "00" : "30";
          scheduledAt = `${body.date}T${String(Math.min(hour, 20)).padStart(2, "0")}:${minute}:00`;
        }
        const prevTechId = ticket.technician_id;
        const techChanged = prevTechId !== group.technicianId;
        const scheduleChanged = (ticket.scheduled_at || "") !== scheduledAt;
        const newlyScheduled = from !== to;
        const changed = techChanged || scheduleChanged || newlyScheduled;

        await env.DB.prepare(
          `update tickets set technician_id = ?, visit_status = ?, scheduled_at = ?, updated_at = ? where id = ?`,
        )
          .bind(group.technicianId, to, scheduledAt, now, ticketId)
          .run();
        if (newlyScheduled) {
          await env.DB.prepare(
            `insert into ticket_events (id, ticket_id, status, at, actor_id, note) values (?, ?, ?, ?, ?, ?)`,
          )
            .bind(crypto.randomUUID(), ticketId, to, now, actor.id, "Asignado a ruta")
            .run();
        }

        if (changed) {
          techHadChange = true;
          changedTicketIds.push(ticketId);
        }

        if (prevTechId && techChanged) {
          await createUserNotifications(env, [prevTechId], {
            kind: "route_reassigned",
            title: "Visita reasignada",
            body: `${ticket.number} · ${ticket.company_name} ya no está en tu ruta`,
            ticketId,
            now,
          });
        }

        const companyId = await env.DB.prepare(`select company_id from tickets where id = ?`)
          .bind(ticketId)
          .first<{ company_id: string }>();
        const location = await env.DB.prepare(
          `select l.label as label from tickets t join locations l on l.id = t.location_id where t.id = ?`,
        )
          .bind(ticketId)
          .first<{ label: string }>();
        if (companyId?.company_id && changed) {
          const clientIds = await companyClientIds(env.DB, companyId.company_id);
          const title = statusTitle("visit", to);
          const bodyText = [ticket.number, location?.label || ticket.company_name || "Sede", statusLabel("visit", to)].join(
            " · ",
          );
          await createUserNotifications(env, clientIds, {
            kind: "ticket_status",
            title,
            body: bodyText,
            ticketId,
            now,
          });
        }
      }

      if (techHadChange && group.technicianId) {
        const entry = techNotifs.get(group.technicianId) ?? { isNew: techIsNewRoute, ticketIds: [] };
        entry.isNew = entry.isNew && techIsNewRoute;
        for (const tid of changedTicketIds) {
          if (!entry.ticketIds.includes(tid)) entry.ticketIds.push(tid);
        }
        techNotifs.set(group.technicianId, entry);
      }

      await env.DB.prepare(`update technicians set last_assigned_at = ? where user_id = ?`)
        .bind(now, group.technicianId)
        .run();
    }

    for (const [techId, entry] of techNotifs.entries()) {
      const count = entry.ticketIds.length;
      if (count === 0) continue;
      const firstTicketId = entry.ticketIds[0] || "";
      await createUserNotifications(env, [techId], {
        kind: entry.isNew ? "route_assigned" : "route_updated",
        title: entry.isNew ? "Ruta asignada" : "Ruta actualizada",
        body: `${count} visita${count === 1 ? "" : "s"} · ${body.date}`,
        ticketId: firstTicketId,
        now,
      });
    }

    await env.DB.prepare(
      `insert into route_plans (plan_date, status, published_at, groups_json) values (?, 'published', ?, ?)
       on conflict(plan_date) do update set status = 'published', published_at = excluded.published_at, groups_json = excluded.groups_json`,
    )
      .bind(body.date, now, JSON.stringify(normalized))
      .run();
    return json(200, { date: body.date, status: "published", groups: assignable.length || normalized.length });
  }

  if (request.method === "GET" && path === "/v1/routes/plan") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const date = new URL(request.url).searchParams.get("date")?.trim() || "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json(400, { error: "Fecha inválida" });
    const row = await env.DB.prepare(
      `select plan_date, status, published_at, groups_json from route_plans where plan_date = ?`,
    )
      .bind(date)
      .first<{ plan_date: string; status: string; published_at: string | null; groups_json: string }>();
    if (!row) {
      return json(200, { date, status: "empty", publishedAt: null, groups: [] });
    }
    let groups: unknown[] = [];
    try {
      groups = JSON.parse(row.groups_json || "[]");
      if (!Array.isArray(groups)) groups = [];
    } catch {
      groups = [];
    }
    return json(200, {
      date: row.plan_date,
      status: row.status,
      publishedAt: row.published_at,
      groups,
    });
  }

  if (request.method === "GET" && path === "/v1/org/hq") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const row = await env.DB.prepare(
      `select label, address, latitude, longitude, updated_at from org_hq where id = 'default'`,
    ).first<{ label: string; address: string; latitude: number; longitude: number; updated_at: string }>();
    if (!row) return json(404, { error: "not_found" });
    return json(200, row);
  }

  if (request.method === "PUT" && path === "/v1/org/hq") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const body = (await request.json().catch(() => null)) as {
      label?: string;
      address?: string;
      latitude?: number;
      longitude?: number;
    } | null;
    const label = body?.label?.trim() ?? "";
    const address = body?.address?.trim() ?? "";
    const latitude = body?.latitude;
    const longitude = body?.longitude;
    if (!label || !address) return json(400, { error: "Datos de sede incompletos" });
    if (latitude == null || longitude == null || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return json(400, { error: "Ubicación inválida" });
    }
    const now = new Date().toISOString();
    await env.DB.prepare(
      `insert into org_hq (id, label, address, latitude, longitude, updated_at)
       values ('default', ?, ?, ?, ?, ?)
       on conflict(id) do update set
         label = excluded.label,
         address = excluded.address,
         latitude = excluded.latitude,
         longitude = excluded.longitude,
         updated_at = excluded.updated_at`,
    )
      .bind(label, address, latitude, longitude, now)
      .run();
    return json(200, { label, address, latitude, longitude, updated_at: now });
  }

  if (request.method === "POST" && path === "/v1/media/presign") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const body = (await request.json().catch(() => null)) as { key?: string; contentType?: string } | null;
    if (!body?.key || !body.contentType) return json(400, { error: "invalid_body" });
    if (body.key.startsWith("checkout-documents/")) {
      if (actor.role !== "supervisor") return forbid();
      if (!/^checkout-documents\/[a-f0-9-]{36}\.pdf$/.test(body.key) || body.contentType !== "application/pdf") {
        return json(400, { error: "Adjunta la factura o el contrato en PDF" });
      }
    }
    if (body.key.startsWith("templates/") && actor.role !== "supervisor") return forbid();
    if (
      body.key.startsWith("templates/") &&
      !/^application\/(vnd\.openxmlformats-officedocument\.wordprocessingml\.document|octet-stream|msword)$/.test(
        body.contentType,
      ) &&
      body.contentType !== "application/zip"
    ) {
      return json(400, { error: "Solo se permiten archivos Word (.docx)" });
    }
    if (
      (body.key.startsWith("catalog/") ||
        body.key.startsWith("models/") ||
        body.key.startsWith("contacts/") ||
        body.key.startsWith("profiles/") ||
        body.key.startsWith("tickets/")) &&
      !/^image\/(jpeg|png|webp)$/.test(body.contentType)
    ) {
      return json(400, { error: "Tipo de imagen no permitido" });
    }
    if ((body.key.startsWith("catalog/") || body.key.startsWith("contacts/")) && actor.role !== "supervisor") {
      return forbid();
    }
    if (
      body.key.startsWith("profiles/") &&
      actor.role !== "supervisor" &&
      !body.key.startsWith(`profiles/${actor.id}/`)
    ) {
      return forbid();
    }
    if (body.key.startsWith("tickets/")) {
      const pending = body.key.startsWith(`tickets/pending/${actor.id}/`);
      const forTicket = /^tickets\/[^/]+\/(request|delivery)-/.test(body.key);
      if (!pending && !forTicket) return forbid();
      if (actor.role === "technician") return forbid();
      if (/^tickets\/[^/]+\/delivery-/.test(body.key) && actor.role !== "supervisor") return forbid();
    }
    if (body.key.startsWith("returns/")) {
      if (actor.role !== "supervisor") return forbid();
      if (!/^returns\/[^/]+\/receipt-/.test(body.key)) return forbid();
      if (!/^image\/(jpeg|png|webp)$/.test(body.contentType)) {
        return json(400, { error: "Tipo de imagen no permitido" });
      }
    }
    if (body.key.startsWith("reports/") || body.key.startsWith("faces/")) {
      if (actor.role === "client" && body.key.startsWith("faces/")) return forbid();
    }
    return json(200, await presign(env, url.origin, body.key, body.contentType));
  }

  if (request.method === "PUT" && path === "/v1/media/upload") {
    const token = readUploadToken(env, url.searchParams.get("token") ?? "");
    const parsed = await token;
    if (!parsed) return json(401, { error: "unauthorized" });
    const maxBytes = maxUploadBytes(parsed.key);
    const declared = Number(request.headers.get("content-length") ?? NaN);
    if (Number.isFinite(declared) && declared > maxBytes) return json(413, { error: "payload_too_large" });
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > maxBytes) return json(400, { error: "invalid_body" });
    if (parsed.key.startsWith("checkout-documents/") && new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") {
      return json(400, { error: "El archivo no es un PDF válido" });
    }
    await putObject(env, parsed.key, bytes, parsed.contentType);
    return json(201, { key: parsed.key });
  }

  if (request.method === "GET" && path === "/v1/media/report.pdf") {
    const key = await readReportPdfToken(env, url.searchParams.get("token") ?? "");
    if (!key) return json(401, { error: "El enlace del PDF no es válido o venció" });
    const object = await getObject(env, key);
    if (object?.httpMetadata?.contentType !== "application/pdf") {
      return json(404, { error: "No se encontró el PDF" });
    }
    return new Response(object.body, {
      headers: {
        "content-type": "application/pdf",
        "content-length": String(object.size),
        "content-disposition": 'inline; filename="informe-servicio.pdf"',
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
      },
    });
  }

  if (request.method === "GET" && path === "/v1/media/object") {
    const key = url.searchParams.get("key") ?? "";
    const publicCatalog =
      key.startsWith("catalog/") ||
      key.startsWith("models/") ||
      key.startsWith("contacts/") ||
      key.startsWith("profiles/");
    if (!publicCatalog) {
      const actor = await requireActor(env, request);
      if (actor instanceof Response) return actor;
      if (key.startsWith("templates/") && actor.role !== "supervisor") return forbid();
      if (key.startsWith("checkout-documents/") && actor.role !== "supervisor") return forbid();
      const report = key.match(/^reports\/([^/]+)\//);
      if (report && !(await canSeeTicket(env.DB, actor, report[1]!))) return forbid();
      if (key.startsWith("faces/") && actor.role !== "supervisor" && !key.startsWith(`faces/${actor.id}/`)) return forbid();
    }
    const object = await getObject(env, key);
    if (!object) return json(404, { error: "not_found" });
    return new Response(object.body, {
      headers: {
        "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
        ...(key.startsWith("checkout-documents/") ? { "content-disposition": "attachment", "x-content-type-options": "nosniff" } : {}),
        "cache-control": publicCatalog ? "public, max-age=86400" : "private, max-age=60",
      },
    });
  }

  if (request.method === "POST" && path === "/v1/push/tokens") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const body = (await request.json().catch(() => null)) as { token?: string; platform?: string } | null;
    if (!body?.token) return json(400, { error: "invalid_body" });
    const platform = body.platform ?? "unknown";
    const now = new Date().toISOString();
    await env.DB.prepare(
      `insert into device_push_tokens (id, user_id, token, platform, updated_at, created_at)
       values (?, ?, ?, ?, ?, ?)
       on conflict(user_id, token) do update set enabled = 1, platform = excluded.platform, updated_at = excluded.updated_at`,
    )
      .bind(crypto.randomUUID(), actor.id, body.token, platform, now, now)
      .run();
    return json(201, { ok: true });
  }

  if (request.method === "GET" && path === "/v1/visit-reports") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role !== "supervisor") return forbid();
    const { results } = await env.DB.prepare(
      `select vr.ticket_id, vr.status, vr.updated_at, vr.left_at, vr.arrived_at,
              vr.signer_name, vr.payment_method, vr.result, vr.output_docx_key,
              t.number as ticket_number, t.type as ticket_type, t.visit_status,
              c.name as company_name, l.label as location_label,
              m.name as equipment_name, coalesce(e.archived_serial, e.serial) as equipment_serial,
              u.name as technician_name
       from visit_reports vr
       join tickets t on t.id = vr.ticket_id
       join companies c on c.id = t.company_id
       join locations l on l.id = t.location_id
       join equipment e on e.id = t.equipment_id
       join equipment_models m on m.id = e.model_id
       left join "user" u on u.id = t.technician_id
       where vr.status = 'submitted'
       order by coalesce(vr.left_at, vr.updated_at) desc
       limit 200`,
    ).all();
    return json(200, { reports: results });
  }

  if (request.method === "GET" && path === "/v1/report-templates") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const template = await loadOfficialTemplate(env);
    return json(200, { templates: template ? [template] : [] });
  }

  const templateOne = path.match(/^\/v1\/report-templates\/([^/]+)$/);
  if (request.method === "PUT" && templateOne) {
    return json(403, { error: "La ficha oficial no se puede modificar desde el admin" });
  }

  const reportGet = path.match(/^\/v1\/tickets\/([^/]+)\/report$/);
  if (request.method === "GET" && reportGet) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const ticketId = decodeURIComponent(reportGet[1]!);
    if (!(await canSeeTicket(env.DB, actor, ticketId))) return forbid();

    const ticket = await env.DB.prepare(
      `select t.*, c.name as company_name, l.label as location_label, l.address as address,
              l.access_contact as location_access_contact,
              l.access_contact_title as location_access_contact_title,
              coalesce(e.archived_serial, e.serial) as equipment_serial, m.name as equipment_name,
              m.image_keys_json as equipment_image_keys_json, u.name as technician_name,
              (
                select usr.name from company_users cu
                join "user" usr on usr.id = cu.user_id
                where cu.company_id = c.id
                limit 1
              ) as contact_name
       from tickets t
       join companies c on c.id = t.company_id
       join locations l on l.id = t.location_id
       join equipment e on e.id = t.equipment_id
       join equipment_models m on m.id = e.model_id
       left join "user" u on u.id = t.technician_id
       where t.id = ?`,
    )
      .bind(ticketId)
      .first<Record<string, unknown>>();
    if (!ticket) return json(404, { error: "not_found" });
    if (actor.role === "technician" && ticket.equipment_verification_required && !ticket.equipment_verified_at) {
      return json(409, { error: "Verifica el número de serie de la impresora antes de abrir el informe" });
    }

    let report = await env.DB.prepare(`select * from visit_reports where ticket_id = ?`)
      .bind(ticketId)
      .first<Record<string, unknown>>();
    const template = await loadOfficialTemplate(env);
    const { results: events } = await env.DB.prepare(
      `select status, at, actor_id
       from ticket_events
       where ticket_id = ?
       order by at asc`,
    )
      .bind(ticketId)
      .all<{ status: string; at: string; actor_id: string | null }>();
    const eventList = events ?? [];
    if (report && !report.arrived_at) {
      const arrival = eventList.find((ev) => ev.status === "on_site");
      if (arrival?.at) {
        await env.DB.prepare(`update visit_reports set arrived_at = ? where ticket_id = ? and arrived_at is null`)
          .bind(arrival.at, ticketId)
          .run();
        report = { ...report, arrived_at: arrival.at };
      }
    }
    return json(200, { report, template, ticket, events: eventList });
  }

  const reportSuggest = path.match(/^\/v1\/tickets\/([^/]+)\/report\/suggest$/);
  if (request.method === "POST" && reportSuggest) {
    return json(410, { error: "La ficha se completa en la app; no hay sugerencia por IA" });
  }

  const reportPdfAttach = path.match(/^\/v1\/tickets\/([^/]+)\/report\/pdf$/);
  if (request.method === "POST" && reportPdfAttach) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const ticketId = decodeURIComponent(reportPdfAttach[1]!);
    if (!(await canSeeTicket(env.DB, actor, ticketId))) return forbid();
    const report = await env.DB.prepare(
      `select output_docx_key from visit_reports where ticket_id = ? and status = 'submitted'`,
    ).bind(ticketId).first<{ output_docx_key: string | null }>();
    const key = report?.output_docx_key;
    if (!key?.startsWith(`reports/${ticketId}/`) || !key.endsWith(".pdf") || key.includes("|")) {
      return json(404, { error: "Este informe aún no tiene un PDF disponible" });
    }
    const object = await env.MEDIA.head(key);
    if (object?.httpMetadata?.contentType !== "application/pdf") {
      return json(404, { error: "No se encontró el PDF" });
    }
    return Response.json({ url: await signReportPdfUrl(env, url.origin, key) }, {
      headers: { "cache-control": "private, no-store" },
    });
  }

  if (request.method === "PUT" && reportPdfAttach) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const ticketId = decodeURIComponent(reportPdfAttach[1]!);
    if (!(await canSeeTicket(env.DB, actor, ticketId))) return forbid();
    if (actor.role !== "supervisor" && actor.role !== "technician") return forbid();
    const body = (await request.json().catch(() => null)) as { outputPdfKey?: string } | null;
    const outputPdfKey = body?.outputPdfKey?.trim() || "";
    if (!outputPdfKey.startsWith(`reports/${ticketId}/`) || !outputPdfKey.endsWith(".pdf")) {
      return json(400, { error: "PDF de informe no válido" });
    }
    const existing = await env.DB.prepare(`select status from visit_reports where ticket_id = ?`)
      .bind(ticketId)
      .first<{ status: string }>();
    if (!existing || existing.status !== "submitted") {
      return json(400, { error: "Solo se puede adjuntar PDF a informes enviados" });
    }
    const now = new Date().toISOString();
    await env.DB.prepare(
      `update visit_reports set output_docx_key = ?, updated_at = ? where ticket_id = ?`,
    )
      .bind(outputPdfKey, now, ticketId)
      .run();
    return json(200, { ticketId, outputPdfKey });
  }

  const reportSave = path.match(/^\/v1\/tickets\/([^/]+)\/report$/);
  if (request.method === "PUT" && reportSave) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    if (actor.role === "client") return forbid();
    const ticketId = decodeURIComponent(reportSave[1]!);
    if (!(await canSeeTicket(env.DB, actor, ticketId))) return forbid();
    const ticket = await env.DB.prepare(
      `select t.*, c.name as company_name, l.label as location_label, l.address as address,
              coalesce(e.archived_serial, e.serial) as equipment_serial, m.name as equipment_name, u.name as technician_name
       from tickets t
       join companies c on c.id = t.company_id
       join locations l on l.id = t.location_id
       join equipment e on e.id = t.equipment_id
       join equipment_models m on m.id = e.model_id
       left join "user" u on u.id = t.technician_id
       where t.id = ?`,
    )
      .bind(ticketId)
      .first<Record<string, unknown>>();
    if (!ticket) return json(404, { error: "not_found" });
    if (actor.role === "technician" && ticket.equipment_verification_required && !ticket.equipment_verified_at) {
      return json(409, { error: "Verifica el número de serie de la impresora antes de guardar el informe" });
    }
    if (ticket.visit_status !== "on_site" && ticket.visit_status !== "completed") {
      return json(409, { error: "La visita debe estar en sitio para el informe" });
    }
    const existing = await env.DB.prepare(`select * from visit_reports where ticket_id = ?`)
      .bind(ticketId)
      .first<{
        status: string;
        symptom: string;
        tasks_json: string;
        technical_notes: string;
        parts: string;
        counter_bn: number | null;
        counter_color: number | null;
        minutes: number | null;
        photos_json: string;
        signature_key: string | null;
        signer_name: string;
        signer_title: string;
        checklist_json: string;
        toner_levels_json: string;
        toner_type: string;
        worn_parts: string;
        observations: string;
        result: string;
        arrived_at: string | null;
        left_at: string | null;
        payment_method?: string;
        payment_other?: string;
        payment_proof_key?: string | null;
        tech_signature_key?: string | null;
        output_docx_key?: string | null;
      }>();
    if (existing?.status === "submitted" && actor.role !== "supervisor") {
      return json(409, { error: "El informe ya fue enviado" });
    }
    const body = (await request.json().catch(() => null)) as {
      symptom?: string;
      tasks?: string[];
      technicalNotes?: string;
      parts?: string;
      counterBn?: number | null;
      counterColor?: number | null;
      minutes?: number | null;
      photos?: string[];
      signatureKey?: string | null;
      signerName?: string;
      signerTitle?: string;
      checklist?: Record<string, boolean>;
      tonerLevels?: Record<string, string>;
      tonerType?: string;
      wornParts?: string;
      observations?: string;
      result?: string;
      paymentMethod?: string;
      paymentOther?: string;
      paymentProofKey?: string | null;
      outputPdfKey?: string | null;
      submit?: boolean;
    } | null;
    const template = await loadOfficialTemplate(env);
    if (!template) return json(400, { error: "Ficha oficial no configurada" });

    const techUser = await env.DB.prepare(`select signature_key from "user" where id = ?`)
      .bind(actor.id)
      .first<{ signature_key: string | null }>();
    if (!techUser?.signature_key) {
      return json(400, { error: "Guarda tu firma en Perfil antes de continuar el informe" });
    }

    const has = (key: keyof NonNullable<typeof body>) =>
      Boolean(body) && Object.prototype.hasOwnProperty.call(body, key);

    let existingTasks: string[] = [];
    try {
      const parsed = JSON.parse(existing?.tasks_json || "[]") as unknown;
      existingTasks = Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      existingTasks = [];
    }
    let existingPhotos: string[] = [];
    try {
      const parsed = JSON.parse(existing?.photos_json || "[]") as unknown;
      existingPhotos = Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      existingPhotos = [];
    }
    let existingChecklist: Record<string, boolean> = {};
    try {
      const parsed = JSON.parse(existing?.checklist_json || "{}") as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        existingChecklist = parsed as Record<string, boolean>;
      }
    } catch {
      existingChecklist = {};
    }
    let existingToner: Record<string, string> = {};
    try {
      const parsed = JSON.parse(existing?.toner_levels_json || "{}") as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        existingToner = Object.fromEntries(
          Object.entries(parsed as Record<string, unknown>).map(([k, v]) => [k, String(v ?? "")]),
        );
      }
    } catch {
      existingToner = {};
    }

    const tasks = has("tasks")
      ? Array.isArray(body?.tasks)
        ? body!.tasks!.map((t) => clipText(String(t))).filter(Boolean)
        : []
      : existingTasks;
    const photos = (
      has("photos")
        ? Array.isArray(body?.photos)
          ? body!.photos!.map((p) => String(p)).filter(Boolean)
          : []
        : existingPhotos
    ).slice(0, 10);
    const symptom = clipText(
      has("symptom") ? body?.symptom || "" : existing?.symptom || String(ticket.notes || ""),
    );
    const technicalNotes = clipText(
      has("technicalNotes") ? body?.technicalNotes || "" : existing?.technical_notes || "",
    );
    const parts = clipText(has("parts") ? body?.parts || "" : existing?.parts || "");
    const signerName = clipText(
      has("signerName") ? body?.signerName || "" : existing?.signer_name || "",
    );
    const signerTitle = clipText(
      has("signerTitle") ? body?.signerTitle || "" : existing?.signer_title || "",
    );
    const checklist = has("checklist")
      ? body?.checklist && typeof body.checklist === "object"
        ? body.checklist
        : {}
      : existingChecklist;
    const tonerLevels = has("tonerLevels")
      ? body?.tonerLevels && typeof body.tonerLevels === "object"
        ? body.tonerLevels
        : {}
      : existingToner;
    const checklistJson = JSON.stringify(checklist);
    const tonerLevelsJson = JSON.stringify(tonerLevels);
    const tonerType = clipText(
      has("tonerType") ? body?.tonerType || "" : existing?.toner_type || "",
    );
    const wornParts = clipText(
      has("wornParts") ? body?.wornParts || "" : existing?.worn_parts || "",
    );
    const observations = clipText(
      has("observations") ? body?.observations || "" : existing?.observations || "",
    );
    const result = clipText(has("result") ? body?.result || "" : existing?.result || "");
    const paymentMethodRaw = has("paymentMethod")
      ? body?.paymentMethod?.trim() || ""
      : existing?.payment_method || "";
    const paymentMethod = PAYMENT_METHODS.has(paymentMethodRaw) ? paymentMethodRaw : "";
    const paymentOther = clipText(
      has("paymentOther") ? body?.paymentOther || "" : existing?.payment_other || "",
    );
    const rawPaymentProof = has("paymentProofKey")
      ? body?.paymentProofKey?.trim() || null
      : existing?.payment_proof_key || null;
    const paymentProofKey =
      paymentMethod === "No Pago"
        ? null
        : rawPaymentProof && rawPaymentProof.startsWith(`reports/${ticketId}/`)
          ? rawPaymentProof
          : null;
    let arrivedAt = existing?.arrived_at || null;
    if (!arrivedAt) {
      const arrivalEvent = await env.DB.prepare(
        `select at from ticket_events where ticket_id = ? and status = 'on_site' order by at asc limit 1`,
      )
        .bind(ticketId)
        .first<{ at: string }>();
      arrivedAt = arrivalEvent?.at || null;
    }
    const counterBn = has("counterBn") ? (body?.counterBn ?? null) : (existing?.counter_bn ?? null);
    const counterColor = has("counterColor")
      ? (body?.counterColor ?? null)
      : (existing?.counter_color ?? null);
    const minutes = has("minutes") ? (body?.minutes ?? null) : (existing?.minutes ?? null);
    const signatureKey = has("signatureKey")
      ? (body?.signatureKey ?? null)
      : (existing?.signature_key ?? null);
    const outputPdfKey = has("outputPdfKey")
      ? body?.outputPdfKey?.trim() || null
      : existing?.output_docx_key || null;
    if (outputPdfKey && !outputPdfKey.startsWith(`reports/${ticketId}/`)) {
      return json(400, { error: "PDF de informe no válido" });
    }
    const submit = Boolean(body?.submit);
    const now = new Date().toISOString();
    const leftAt = submit ? now : existing?.left_at || null;
    const techSignatureKey = techUser.signature_key;
    const checklistDone = Object.values(checklist).some(Boolean);
    if (submit) {
      if (!tasks.length && !technicalNotes && !checklistDone && !symptom) {
        return json(400, { error: "Completa la ficha técnica antes de enviar" });
      }
      if (!photos.length) return json(400, { error: "Agrega al menos una foto" });
      if (!signatureKey) return json(400, { error: "La firma del cliente es requerida" });
      if (!signerName) return json(400, { error: "Nombre del firmante requerido" });
      if (!paymentMethod) return json(400, { error: "Selecciona la forma de pago" });
      if (paymentMethod === "Otro" && !paymentOther) {
        return json(400, { error: "Describe la forma de pago (Otro)" });
      }
    }

    const checklistDoneLabels = Object.entries(checklist)
      .filter(([, on]) => on)
      .map(([label]) => label);
    const tonerSummary = Object.entries(tonerLevels)
      .map(([k, v]) => `${k}: ${v || "—"}`)
      .join(", ");
    const paymentLabel =
      paymentMethod === "Otro" && paymentOther
        ? `Otro: ${paymentOther}`
        : paymentMethod || "—";

    const facts: VisitFacts = {
      company: String(ticket.company_name || ""),
      location: String(ticket.location_label || ""),
      address: String(ticket.address || ""),
      equipment: String(ticket.equipment_name || ""),
      serial: String(ticket.equipment_serial || ""),
      ticket: String(ticket.number || ""),
      date: new Date().toLocaleDateString("es-EC", { year: "numeric", month: "long", day: "numeric" }),
      technician: String(ticket.technician_name || actor.email),
      type: String(ticket.type || ""),
      symptom,
      parts,
      counterBn: counterBn != null ? String(counterBn).slice(0, 12) : "",
      counterColor: counterColor != null ? String(counterColor).slice(0, 12) : "",
      tasks: tasks.length ? tasks : checklistDoneLabels,
      notes: technicalNotes,
      signer: signerName,
      signerTitle,
      arrivedAt: arrivedAt || "",
      leftAt: leftAt || "",
      toner: tonerSummary,
      tonerType,
      wornParts,
      observations,
      result,
      payment: paymentLabel,
    };
    const filled = buildServiceSheetRendered(facts).slice(0, 20_000);

    const status = submit ? "submitted" : "draft";
    await env.DB.prepare(
      `insert into visit_reports (
         ticket_id, template_id, symptom, tasks_json, technical_notes, parts,
         counter_bn, counter_color, minutes, photos_json, signature_key,
         signer_name, signer_title, status, rendered_md, output_docx_key,
         checklist_json, toner_levels_json, toner_type, worn_parts, observations, result,
         payment_method, payment_other, payment_proof_key, tech_signature_key,
         arrived_at, left_at, created_at, updated_at
       ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict(ticket_id) do update set
         template_id = excluded.template_id,
         symptom = excluded.symptom,
         tasks_json = excluded.tasks_json,
         technical_notes = excluded.technical_notes,
         parts = excluded.parts,
         counter_bn = excluded.counter_bn,
         counter_color = excluded.counter_color,
         minutes = excluded.minutes,
         photos_json = excluded.photos_json,
         signature_key = excluded.signature_key,
         signer_name = excluded.signer_name,
         signer_title = excluded.signer_title,
         status = excluded.status,
         rendered_md = excluded.rendered_md,
         output_docx_key = coalesce(excluded.output_docx_key, visit_reports.output_docx_key),
         checklist_json = excluded.checklist_json,
         toner_levels_json = excluded.toner_levels_json,
         toner_type = excluded.toner_type,
         worn_parts = excluded.worn_parts,
         observations = excluded.observations,
         result = excluded.result,
         payment_method = excluded.payment_method,
         payment_other = excluded.payment_other,
         payment_proof_key = excluded.payment_proof_key,
         tech_signature_key = excluded.tech_signature_key,
         arrived_at = coalesce(visit_reports.arrived_at, excluded.arrived_at),
         left_at = excluded.left_at,
         updated_at = excluded.updated_at`,
    )
      .bind(
        ticketId,
        template.id,
        symptom,
        JSON.stringify(tasks),
        technicalNotes,
        parts,
        counterBn,
        counterColor,
        minutes,
        JSON.stringify(photos),
        signatureKey,
        signerName,
        signerTitle,
        status,
        filled,
        outputPdfKey,
        checklistJson,
        tonerLevelsJson,
        tonerType,
        wornParts,
        observations,
        result,
        paymentMethod,
        paymentMethod === "Otro" ? paymentOther : "",
        paymentProofKey,
        techSignatureKey,
        arrivedAt,
        leftAt,
        now,
        now,
      )
      .run();

    if (submit && ticket.visit_status === "on_site") {
      const allowed =
        canTransitionVisit("on_site", "completed") &&
        roleAllowsTransition(actor.role, "on_site", "completed", "visit");
      if (!allowed) return json(409, { error: "invalid_transition" });
      await env.DB.prepare(`update tickets set visit_status = ?, updated_at = ? where id = ?`)
        .bind("completed", now, ticketId)
        .run();
      await env.DB.prepare(`insert into ticket_events (id, ticket_id, status, at, actor_id) values (?, ?, ?, ?, ?)`)
        .bind(crypto.randomUUID(), ticketId, "completed", now, actor.id)
        .run();
      const clientIds = await companyClientIds(env.DB, String(ticket.company_id));
      const location = await env.DB.prepare(`select label from locations where id = ?`)
        .bind(ticket.location_id)
        .first<{ label: string }>();
      const title = statusTitle("visit", "completed");
      const bodyText = [String(ticket.number), location?.label || "Sede", statusLabel("visit", "completed")].join(" · ");
      await createUserNotifications(env, clientIds, {
        kind: "ticket_status",
        title,
        body: bodyText,
        ticketId,
        now,
      });
    }

    return json(200, { ticketId, status, rendered: filled });
  }

  return null;
}
