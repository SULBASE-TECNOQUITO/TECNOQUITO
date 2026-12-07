import { actorFrom, canSeeTicket, forbid, unauthorized, visibleTickets } from "./authz";
import { seedCatalog } from "./catalog";
import { suggestTechnician } from "./domain/assign";
import { clusterTickets } from "./domain/cluster";
import { canTransitionSupply, canTransitionVisit, roleAllowsTransition } from "./domain/ticket";
import { getObject, presign, putObject, readUploadToken } from "./media";
import { notifyUsers } from "./push";

function json(status: number, body: unknown) {
  return Response.json(body, { status });
}

async function requireActor(env: Env, request: Request) {
  const actor = await actorFrom(env, request);
  if (!actor) return unauthorized();
  return actor;
}

export async function handleBusiness(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === "GET" && path === "/v1/models") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    await seedCatalog(env.DB);
    const { results } = await env.DB.prepare(`select * from equipment_models order by name`).all();
    return json(200, { models: results });
  }

  if (request.method === "GET" && (path === "/v1/companies" || path === "/v1/locations" || path === "/v1/equipment")) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const table = path.slice("/v1/".length);
    const scoped =
      actor.role === "supervisor"
        ? `select * from ${table}`
        : actor.role === "client"
          ? `select t.* from ${table} t join company_users cu on cu.company_id = t.${table === "companies" ? "id" : "company_id"} where cu.user_id = ?`
          : `select * from ${table} where 1 = 0`;
    const query = env.DB.prepare(scoped);
    const { results } = actor.role === "client" ? await query.bind(actor.id).all() : await query.all();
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
    } | null;
    if (!body?.companyId || !body.locationId || !body.equipmentId || !body.type) return json(400, { error: "invalid_body" });
    if (actor.role === "client") {
      const link = await env.DB.prepare(`select 1 as ok from company_users where company_id = ? and user_id = ?`)
        .bind(body.companyId, actor.id)
        .first();
      if (!link) return forbid();
    }
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const number = `TQ-${Date.now()}`;
    const visit = body.type === "supplies" ? null : "requested";
    const supply = body.type === "supplies" ? "requested" : null;
    await env.DB.prepare(
      `insert into tickets (id, number, type, company_id, location_id, equipment_id, visit_status, supply_status, created_by, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, number, body.type, body.companyId, body.locationId, body.equipmentId, visit, supply, actor.id, now, now)
      .run();
    return json(201, { id, number });
  }

  const transition = path.match(/^\/v1\/tickets\/([^/]+)\/transition$/);
  if (request.method === "POST" && transition) {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const id = transition[1]!;
    if (!(await canSeeTicket(env.DB, actor, id))) return forbid();
    const ticket = await env.DB.prepare(`select * from tickets where id = ?`).bind(id).first<Record<string, string>>();
    if (!ticket) return json(404, { error: "not_found" });
    const body = (await request.json().catch(() => null)) as { to?: string } | null;
    const to = body?.to ?? "";
    const kind = ticket.type === "supplies" ? "supply" : "visit";
    const from = kind === "supply" ? ticket.supply_status : ticket.visit_status;
    const allowed = kind === "supply" ? canTransitionSupply(from, to) : canTransitionVisit(from, to);
    if (!allowed || !roleAllowsTransition(actor.role, from, to, kind)) return json(409, { error: "invalid_transition" });
    const column = kind === "supply" ? "supply_status" : "visit_status";
    const now = new Date().toISOString();
    await env.DB.prepare(`update tickets set ${column} = ?, updated_at = ? where id = ?`).bind(to, now, id).run();
    await env.DB.prepare(`insert into ticket_events (id, ticket_id, status, at, actor_id) values (?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), id, to, now, actor.id)
      .run();
    const companyUsers = await env.DB.prepare(`select user_id from company_users where company_id = ?`)
      .bind(ticket.company_id)
      .all<{ user_id: string }>();
    const targets = companyUsers.results.map((row) => row.user_id);
    if (ticket.technician_id) targets.push(ticket.technician_id);
    await notifyUsers(env, targets, "Ticket actualizado", `${ticket.number} → ${to}`);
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
    const body = (await request.json().catch(() => null)) as { date?: string; groups?: unknown[] } | null;
    if (!body?.date || !body.groups) return json(400, { error: "invalid_body" });
    const now = new Date().toISOString();
    await env.DB.prepare(
      `insert into route_plans (plan_date, status, published_at, groups_json) values (?, 'published', ?, ?)
       on conflict(plan_date) do update set status = 'published', published_at = excluded.published_at, groups_json = excluded.groups_json`,
    )
      .bind(body.date, now, JSON.stringify(body.groups))
      .run();
    return json(200, { date: body.date, status: "published" });
  }

  if (request.method === "POST" && path === "/v1/media/presign") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const body = (await request.json().catch(() => null)) as { key?: string; contentType?: string } | null;
    if (!body?.key || !body.contentType) return json(400, { error: "invalid_body" });
    if (body.key.startsWith("reports/") || body.key.startsWith("faces/")) {
      if (actor.role === "client" && body.key.startsWith("faces/")) return forbid();
    }
    return json(200, await presign(env, url.origin, body.key, body.contentType));
  }

  if (request.method === "PUT" && path === "/v1/media/upload") {
    const token = readUploadToken(env, url.searchParams.get("token") ?? "");
    const parsed = await token;
    if (!parsed) return json(401, { error: "unauthorized" });
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 8_000_000) return json(400, { error: "invalid_body" });
    await putObject(env, parsed.key, bytes, parsed.contentType);
    return json(201, { key: parsed.key });
  }

  if (request.method === "GET" && path === "/v1/media/object") {
    const actor = await requireActor(env, request);
    if (actor instanceof Response) return actor;
    const key = url.searchParams.get("key") ?? "";
    const report = key.match(/^reports\/([^/]+)\//);
    if (report && !(await canSeeTicket(env.DB, actor, report[1]!))) return forbid();
    if (key.startsWith("faces/") && actor.role !== "supervisor" && !key.startsWith(`faces/${actor.id}/`)) return forbid();
    const object = await getObject(env, key);
    if (!object) return json(404, { error: "not_found" });
    return new Response(object.body, { headers: { "content-type": object.httpMetadata?.contentType ?? "application/octet-stream" } });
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

  return null;
}
