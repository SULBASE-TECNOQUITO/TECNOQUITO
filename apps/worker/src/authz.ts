import { createAuth } from "./auth";
import { isOfficeRole, type Role } from "./domain/ticket";

export type Actor = { id: string; role: Role; email: string };

export async function actorFrom(env: Env, request: Request): Promise<Actor | null> {
  const session = await createAuth(env).api.getSession({ headers: request.headers });
  if (!session?.user) return null;
  const role = session.user.role;
  if (role !== "client" && role !== "technician" && role !== "admin" && role !== "supervisor") return null;
  if (session.user.active === false) return null;
  return { id: session.user.id, role, email: session.user.email };
}

export function forbid(): Response {
  return Response.json({ error: "forbidden" }, { status: 403 });
}

export function unauthorized(): Response {
  return Response.json({ error: "unauthorized" }, { status: 401 });
}

const ticketColumns = `t.*, c.name as company_name, l.label as location_label, l.address as address,
  l.latitude as latitude, l.longitude as longitude,
  l.notes as location_notes, l.phone as location_phone,
  l.access_contact as location_access_contact, l.access_contact_title as location_access_contact_title,
  coalesce(e.archived_serial, e.serial) as equipment_serial, m.name as equipment_name, m.image_keys_json as equipment_image_keys_json,
  u.name as technician_name`;

const ticketJoins = `from tickets t
  join companies c on c.id = t.company_id
  join locations l on l.id = t.location_id
  join equipment e on e.id = t.equipment_id
  join equipment_models m on m.id = e.model_id
  left join "user" u on u.id = t.technician_id`;

/** Tickets que este actor puede leer. */
export async function visibleTickets(db: D1Database, actor: Actor): Promise<Record<string, unknown>[]> {
  if (isOfficeRole(actor.role)) {
    const { results } = await db
      .prepare(`select ${ticketColumns} ${ticketJoins} order by t.created_at desc`)
      .all();
    return results;
  }
  if (actor.role === "client") {
    const { results } = await db
      .prepare(
        `select ${ticketColumns} ${ticketJoins}
         join company_users cu on cu.company_id = t.company_id
         where cu.user_id = ?
         order by t.created_at desc`,
      )
      .bind(actor.id)
      .all();
    return results;
  }
  const { results } = await db
    .prepare(
      `select ${ticketColumns} ${ticketJoins}
       where t.type != 'supplies' and t.technician_id = ? and t.visit_status != 'requested'
       order by t.created_at desc`,
    )
    .bind(actor.id)
    .all();
  return results;
}

export async function canSeeTicket(db: D1Database, actor: Actor, ticketId: string): Promise<boolean> {
  const rows = await visibleTickets(db, actor);
  return rows.some((row) => row.id === ticketId);
}
