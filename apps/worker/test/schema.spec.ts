import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { applyMigrations } from "./apply-migrations";

beforeAll(applyMigrations);

describe("esquema D1", () => {
  it("crea las tablas de auth y de negocio", async () => {
    const { results } = await env.DB.prepare(
      "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name != 'd1_migrations'",
    ).all<{ name: string }>();
    const names = new Set(results.map((row) => row.name));
    for (const table of [
      "user",
      "session",
      "account",
      "verification",
      "companies",
      "locations",
      "equipment",
      "tickets",
      "service_reports",
      "route_plans",
      "announcements",
      "device_push_tokens",
      "technician_locations",
    ]) {
      expect(names.has(table)).toBe(true);
    }
  });

  it("rechaza un ticket de visita sin estado de visita", async () => {
    const now = "2026-12-07T12:00:00.000Z";
    await env.DB.prepare(
      `insert into "user" (id, name, email, emailVerified, createdAt, updatedAt, role) values (?, ?, ?, 1, ?, ?, 'supervisor')`,
    )
      .bind("u1", "Oficina", "oficina@example.com", now, now)
      .run();
    await env.DB.prepare(`insert or ignore into geo_provinces (id, name) values ('pichincha', 'Pichincha')`).run();
    await env.DB.prepare(
      `insert or ignore into geo_cantons (id, province_id, name) values ('quito', 'pichincha', 'Quito')`,
    ).run();
    await env.DB.prepare(`insert into companies (id, name, created_at) values ('c1', 'Acme', ?)`).bind(now).run();
    await env.DB.prepare(
      `insert into locations (id, company_id, label, address, province_id, canton_id, created_at) values ('l1', 'c1', 'Matriz', 'Av. 1', 'pichincha', 'quito', ?)`,
    )
      .bind(now)
      .run();
    await env.DB.prepare(
      `insert or ignore into equipment_models (id, family, name, ppm) values ('im-c300', 'IM', 'IM C300', 30)`,
    ).run();
    await env.DB.prepare(
      `insert into equipment (id, company_id, location_id, model_id, serial, created_at) values ('e1', 'c1', 'l1', 'im-c300', 'SN1', ?)`,
    )
      .bind(now)
      .run();

    await expect(
      env.DB.prepare(
        `insert into tickets (id, number, type, company_id, location_id, equipment_id, created_at, updated_at)
         values ('t1', 'TQ-1', 'corrective', 'c1', 'l1', 'e1', ?, ?)`,
      )
        .bind(now, now)
        .run(),
    ).rejects.toThrow();
  });
});
