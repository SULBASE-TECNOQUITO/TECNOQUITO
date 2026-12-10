import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { visibleTickets } from "../src/authz";
import { applyMigrations } from "./apply-migrations";

beforeAll(async () => {
  await applyMigrations();
  const now = "2026-12-07T12:00:00.000Z";
  await env.DB.batch([
    env.DB.prepare(
      `insert into "user" (id, name, email, emailVerified, createdAt, updatedAt, role) values
       ('sup', 'Ofi', 's@example.com', 1, ?, ?, 'supervisor'),
       ('cli', 'Cli', 'c@example.com', 1, ?, ?, 'client'),
       ('tec', 'Tec', 't@example.com', 1, ?, ?, 'technician')`,
    ).bind(now, now, now, now, now, now),
    env.DB.prepare(`insert into technicians (user_id) values ('tec')`),
    env.DB.prepare(`insert into geo_provinces (id, name) values ('pichincha', 'Pichincha')`),
    env.DB.prepare(`insert into geo_cantons (id, province_id, name) values ('quito', 'pichincha', 'Quito')`),
    env.DB.prepare(`insert into companies (id, name, created_at) values ('c1', 'A', ?), ('c2', 'B', ?)`).bind(now, now),
    env.DB.prepare(`insert into company_users (company_id, user_id) values ('c1', 'cli')`),
    env.DB.prepare(
      `insert into locations (id, company_id, label, address, province_id, canton_id, created_at) values
       ('l1', 'c1', 'A', 'dir', 'pichincha', 'quito', ?),
       ('l2', 'c2', 'B', 'dir', 'pichincha', 'quito', ?)`,
    ).bind(now, now),
    env.DB.prepare(`insert into equipment_models (id, family, name, ppm) values ('m1', 'IM', 'IM', 30)`),
    env.DB.prepare(
      `insert into equipment (id, company_id, location_id, model_id, serial, created_at) values
       ('e1', 'c1', 'l1', 'm1', 'SN1', ?), ('e2', 'c2', 'l2', 'm1', 'SN2', ?)`,
    ).bind(now, now),
    env.DB.prepare(
      `insert into tickets (id, number, type, company_id, location_id, equipment_id, visit_status, technician_id, created_at, updated_at) values
       ('t1', '1', 'corrective', 'c1', 'l1', 'e1', 'scheduled', 'tec', ?, ?),
       ('t2', '2', 'corrective', 'c2', 'l2', 'e2', 'requested', null, ?, ?)`,
    ).bind(now, now, now, now),
  ]);
});

describe("visibilidad", () => {
  it("el cliente solo ve su empresa", async () => {
    const rows = await visibleTickets(env.DB, { id: "cli", role: "client", email: "c@example.com" });
    expect(rows.map((r) => r.id)).toEqual(["t1"]);
  });

  it("el técnico solo ve visitas confirmadas asignadas", async () => {
    const rows = await visibleTickets(env.DB, { id: "tec", role: "technician", email: "t@example.com" });
    expect(rows.map((r) => r.id)).toEqual(["t1"]);
    expect(rows[0]).toHaveProperty("latitude");
    expect(rows[0]).toHaveProperty("longitude");
  });

  it("el supervisor ve todo", async () => {
    const rows = await visibleTickets(env.DB, { id: "sup", role: "supervisor", email: "s@example.com" });
    expect(rows).toHaveLength(2);
  });
});
