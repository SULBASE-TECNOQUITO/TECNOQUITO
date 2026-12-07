import { createAuth } from "./auth";
import type { Role } from "./domain/ticket";

export type Actor = { id: string; role: Role; email: string };

export async function actorFrom(env: Env, request: Request): Promise<Actor | null> {
  const session = await createAuth(env).api.getSession({ headers: request.headers });
  if (!session?.user) return null;
  const role = session.user.role;
  if (role !== "client" && role !== "technician" && role !== "supervisor") return null;
  if (session.user.active === false) return null;
  return { id: session.user.id, role, email: session.user.email };
}

export function forbid(): Response {
  return Response.json({ error: "forbidden" }, { status: 403 });
}

export function unauthorized(): Response {
  return Response.json({ error: "unauthorized" }, { status: 401 });
}

/** Tickets que este actor puede leer. */
export async function visibleTickets(db: D1Database, actor: Actor): Promise<Record<string, unknown>[]> {
  if (actor.role === "supervisor") {
    const { results } = await db.prepare(`select * from tickets order by created_at desc`).all();
    return results;
  }
  if (actor.role === "client") {
    const { results } = await db
      .prepare(
        `select t.* from tickets t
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
      `select * from tickets
       where type != 'supplies' and technician_id = ? and visit_status != 'requested'
       order by created_at desc`,
    )
    .bind(actor.id)
    .all();
  return results;
}

export async function canSeeTicket(db: D1Database, actor: Actor, ticketId: string): Promise<boolean> {
  const rows = await visibleTickets(db, actor);
  return rows.some((row) => row.id === ticketId);
}
