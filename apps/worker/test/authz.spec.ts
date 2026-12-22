import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { visibleTickets } from "../src/authz";
import { handleBusiness } from "../src/business";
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
    env.DB.prepare(`insert or ignore into geo_provinces (id, name) values ('pichincha', 'Pichincha')`),
    env.DB.prepare(`insert or ignore into geo_cantons (id, province_id, name) values ('quito', 'pichincha', 'Quito')`),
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

  it("emite enlaces temporales de PDF solo para informes visibles", async () => {
    const actor = { id: "cli", role: "client", email: "c@example.com" } as const;
    const ticketId = "t-pdf";
    const key = `reports/${ticketId}/informe.pdf`;
    const pdf = "%PDF-1.7";
    await env.DB.prepare(
      `insert into tickets (id, number, type, company_id, location_id, equipment_id, visit_status, created_at, updated_at)
       select ?, 'PDF-TEST', type, company_id, location_id, equipment_id, 'completed', created_at, updated_at
       from tickets where id = 't1'`,
    ).bind(ticketId).run();
    await env.MEDIA.put(key, pdf, { httpMetadata: { contentType: "application/pdf" } });
    await env.DB.prepare(
      "insert into visit_reports (ticket_id, status, output_docx_key, created_at, updated_at) values (?, 'submitted', ?, datetime('now'), datetime('now'))",
    ).bind(ticketId, key).run();

    const issue = (id: string, signedIn = true) =>
      handleBusiness(new Request(`http://example.com/v1/tickets/${id}/report/pdf`, { method: "POST" }),
        env, signedIn ? actor : undefined);

    expect((await issue("t2"))?.status).toBe(403);
    expect((await issue(ticketId, false))?.status).toBe(401);
    const issued = await issue(ticketId);
    expect(issued?.status).toBe(200);
    const { url } = await issued!.json<{ url: string }>();
    const open = (url: string) => handleBusiness(new Request(url), env);
    const response = await open(url);
    expect(response?.status).toBe(200);
    expect(response?.headers.get("cache-control")).toBe("private, no-store");
    expect(response?.headers.get("content-type")).toBe("application/pdf");
    expect(new TextDecoder().decode(await response?.arrayBuffer())).toBe(pdf);

    const changed = new URL(url);
    changed.searchParams.set("token", changed.searchParams.get("token")!.replace(ticketId, "t2"));
    expect((await open(changed.href))?.status).toBe(401);

    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 6 * 60 * 1000);
    try {
      expect((await open(url))?.status).toBe(401);
    } finally {
      clock.mockRestore();
    }
  });

  it("verifica en sitio, reporta series ajenas y corrige solo dentro de la misma sede", async () => {
    const technician = { id: "tec", role: "technician", email: "t@example.com" } as const;
    const request = (path: string, body?: object) => handleBusiness(new Request(`http://example.com/v1/tickets/${path}`,
      body ? { method: "POST", body: JSON.stringify(body) } : {}), env, technician);
    await env.DB.prepare(
      "insert into equipment (id, company_id, location_id, model_id, serial, created_at) values ('e3','c1','l1','m1','SN3',?)",
    ).bind(new Date().toISOString()).run();
    expect((await request("t1/transition", { to: "en_route" }))?.status).toBe(200);
    expect((await request("t1/transition", { to: "on_site" }))?.status).toBe(200);
    expect((await request("t1/report"))?.status).toBe(409);
    expect((await request("t2/verify-equipment", { serial: "SN2", action: "check" }))?.status).toBe(403);
    const verify = async (serial: string, action: string, reason?: string) =>
      (await request("t1/verify-equipment", { serial, action, reason }))?.json();
    expect(await verify("SN2", "check")).toEqual({ status: "review" });
    expect(await verify("SN2", "report")).toEqual({ status: "reported" });
    await verify("SN2", "report");
    expect(await env.DB.prepare("select count(*) as n from notifications where kind = 'equipment_verification_reported'").first()).toEqual({ n: 1 });
    expect(await verify("sn3", "check")).toEqual({ status: "correction", equipmentName: "IM" });
    expect(await verify("SN3", "confirm", "El cliente seleccionó otra impresora")).toEqual({ status: "verified" });
    expect(await env.DB.prepare("select equipment_id, original_equipment_id from tickets where id = 't1'").first())
      .toEqual({ equipment_id: "e3", original_equipment_id: "e1" });
    expect(await env.DB.prepare("select count(*) as n from ticket_events where status = 'equipment_corrected'").first()).toEqual({ n: 1 });
    expect((await request("t1/report"))?.status).toBe(200);
  });

  it("rechaza preventivo urgente, permite al cliente agregar equipo propio y evita duplicar notificaciones de ruta", async () => {
    const client = { id: "cli", role: "client", email: "c@example.com" } as const;
    const supervisor = { id: "sup", role: "supervisor", email: "s@example.com" } as const;

    const urgentPreventive = await handleBusiness(
      new Request("http://example.com/v1/tickets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          companyId: "c1",
          locationId: "l1",
          equipmentId: "e1",
          type: "preventive",
          urgency: "urgent",
          notes: "Preventivo de rutina",
        }),
      }),
      env,
      client,
    );
    expect(urgentPreventive?.status).toBe(400);

    const normalPreventive = await handleBusiness(
      new Request("http://example.com/v1/tickets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          companyId: "c1",
          locationId: "l1",
          equipmentId: "e1",
          type: "preventive",
          urgency: "normal",
          notes: "Preventivo normal",
        }),
      }),
      env,
      client,
    );
    expect(normalPreventive?.status).toBe(201);
    const createdPrev = (await normalPreventive!.json()) as { id: string };

    const editUrgent = await handleBusiness(
      new Request(`http://example.com/v1/tickets/${createdPrev.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ urgency: "urgent", notes: "Cambio a urgente" }),
      }),
      env,
      client,
    );
    expect(editUrgent?.status).toBe(400);

    // Cliente agrega su propia impresora y bloquea series del inventario.
    await env.DB.prepare(
      `insert or ignore into catalog_inventory_units (serial, product_id, in_stock)
       values ('INV-OWN-9', (select id from catalog_products where category_id = 'impresoras' limit 1), 1)`,
    ).run();

    const blockedInv = await handleBusiness(
      new Request("http://example.com/v1/companies/c1/equipment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ locationId: "l1", modelId: "m1", serial: "INV-OWN-9" }),
      }),
      env,
      client,
    );
    expect(blockedInv?.status).toBe(409);

    const ownEq = await handleBusiness(
      new Request("http://example.com/v1/companies/c1/equipment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ locationId: "l1", modelId: "m1", serial: "OWN-CLI-99" }),
      }),
      env,
      client,
    );
    expect(ownEq?.status).toBe(201);

    // Publicar dos grupos para el mismo técnico en el mismo día: solo 1 notificación "Ruta asignada".
    // Republicar el mismo día envía "Ruta actualizada" en vez de duplicar "Ruta asignada".
    const now = "2026-12-22T12:00:00.000Z";
    await env.DB.batch([
      env.DB.prepare(
        `insert into tickets (id, number, type, company_id, location_id, equipment_id, visit_status, created_at, updated_at) values
         ('tr1', 'R1', 'corrective', 'c1', 'l1', 'e1', 'requested', ?, ?),
         ('tr2', 'R2', 'corrective', 'c2', 'l2', 'e2', 'requested', ?, ?)`,
      ).bind(now, now, now, now),
    ]);

    const publish = (ticketGroups: { id: string; technicianId: string; ticketIds: string[] }[]) =>
      handleBusiness(
        new Request("http://example.com/v1/routes/publish", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ date: "2026-12-24", groups: ticketGroups }),
        }),
        env,
        supervisor,
      );

    expect(
      (await publish([
        { id: "g1", technicianId: "tec", ticketIds: ["tr1"] },
        { id: "g2", technicianId: "tec", ticketIds: ["tr2"] },
      ]))?.status,
    ).toBe(200);

    const firstNotifs = await env.DB.prepare(
      `select title from notifications where user_id = 'tec' and kind = 'route_assigned' order by created_at asc`,
    ).all<{ title: string }>();
    expect(firstNotifs.results).toEqual([{ title: "Ruta asignada" }]);

    expect(
      (await publish([{ id: "g1", technicianId: "tec", ticketIds: ["tr1", "tr2"] }]))?.status,
    ).toBe(200);

    const secondNotifs = await env.DB.prepare(
      `select kind, title from notifications where user_id = 'tec' and kind in ('route_assigned', 'route_updated')`,
    ).all<{ kind: string; title: string }>();
    expect(secondNotifs.results).toHaveLength(2);
    expect(secondNotifs.results.filter((r) => r.title === "Ruta asignada")).toHaveLength(1);
    expect(secondNotifs.results.filter((r) => r.title === "Ruta actualizada")).toHaveLength(1);
  });
});
