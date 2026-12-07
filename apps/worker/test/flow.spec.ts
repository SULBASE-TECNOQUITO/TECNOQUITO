import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { expoMessages } from "../src/push";
import { applyMigrations } from "./apply-migrations";

const origin = "http://example.com";

function headers(extra?: HeadersInit): Headers {
  return new Headers({ origin, "content-type": "application/json", ...Object.fromEntries(new Headers(extra).entries()) });
}

beforeAll(applyMigrations);

async function supervisorCookie(): Promise<string> {
  const setup = await exports.default.fetch(
    new Request(`${origin}/v1/setup`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ email: "oficina@example.com", name: "Oficina", password: "clave-segura" }),
    }),
  );
  expect([201, 409]).toContain(setup.status);
  const signed = await exports.default.fetch(
    new Request(`${origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ email: "oficina@example.com", password: "clave-segura" }),
    }),
  );
  expect(signed.status).toBe(200);
  return signed.headers.get("set-cookie") ?? "";
}

describe("flujo de negocio", () => {
  it("siembra el catálogo y publica una ruta", async () => {
    const cookie = await supervisorCookie();
    const models = await exports.default.fetch(new Request(`${origin}/v1/models`, { headers: headers({ cookie }) }));
    expect(models.status).toBe(200);
    const listed = (await models.json()) as { models: unknown[] };
    expect(listed.models.length).toBeGreaterThan(10);

    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(`insert into companies (id, name, created_at) values ('c1', 'Acme', ?)`).bind(now),
      env.DB.prepare(
        `insert into locations (id, company_id, label, address, province_id, canton_id, latitude, longitude, created_at)
         values ('l1', 'c1', 'Norte', 'Av 1', 'pichincha', 'quito', -0.18, -78.48, ?)`,
      ).bind(now),
      env.DB.prepare(
        `insert into equipment (id, company_id, model_id, serial, created_at) values ('e1', 'c1', 'im-c300', 'SN9', ?)`,
      ).bind(now),
    ]);

    const created = await exports.default.fetch(
      new Request(`${origin}/v1/tickets`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ companyId: "c1", locationId: "l1", equipmentId: "e1", type: "corrective" }),
      }),
    );
    expect(created.status).toBe(201);
    const ticket = (await created.json()) as { id: string };

    const moved = await exports.default.fetch(
      new Request(`${origin}/v1/tickets/${ticket.id}/transition`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ to: "scheduled" }),
      }),
    );
    expect(moved.status).toBe(200);

    const skipped = await exports.default.fetch(
      new Request(`${origin}/v1/tickets/${ticket.id}/transition`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ to: "completed" }),
      }),
    );
    expect(skipped.status).toBe(409);

    await env.DB.prepare(`update tickets set visit_status = 'requested' where id = ?`).bind(ticket.id).run();
    const clustered = await exports.default.fetch(
      new Request(`${origin}/v1/routes/cluster`, { method: "POST", headers: headers({ cookie }) }),
    );
    expect(clustered.status).toBe(200);
    const groups = (await clustered.json()) as { groups: unknown[] };
    const published = await exports.default.fetch(
      new Request(`${origin}/v1/routes/publish`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ date: "2026-12-08", groups: groups.groups }),
      }),
    );
    expect(published.status).toBe(200);
  });

  it("sube y lee un objeto privado", async () => {
    const cookie = await supervisorCookie();
    const presigned = await exports.default.fetch(
      new Request(`${origin}/v1/media/presign`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ key: "models/im-c300/photo.jpg", contentType: "image/jpeg" }),
      }),
    );
    expect(presigned.status).toBe(200);
    const upload = (await presigned.json()) as { uploadUrl: string };
    const put = await exports.default.fetch(
      new Request(upload.uploadUrl, { method: "PUT", body: new Uint8Array([1, 2, 3]) }),
    );
    expect(put.status).toBe(201);
    const read = await exports.default.fetch(
      new Request(`${origin}/v1/media/object?key=${encodeURIComponent("models/im-c300/photo.jpg")}`, {
        headers: headers({ cookie }),
      }),
    );
    expect(read.status).toBe(200);
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("guarda el reset en la cola de correo y el token de push", async () => {
    const cookie = await supervisorCookie();
    const reset = await exports.default.fetch(
      new Request(`${origin}/api/auth/request-password-reset`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ email: "oficina@example.com", redirectTo: `${origin}/reset` }),
      }),
    );
    expect(reset.status).toBe(200);
    const mail = await env.DB.prepare(`select subject from outbox`).all<{ subject: string }>();
    expect(mail.results.some((row) => row.subject.includes("contraseña"))).toBe(true);

    const saved = await exports.default.fetch(
      new Request(`${origin}/v1/push/tokens`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ token: "ExponentPushToken[abc]", platform: "android" }),
      }),
    );
    expect(saved.status).toBe(201);
    expect(expoMessages(["ExponentPushToken[abc]"], "Hola", "Cuerpo")).toEqual([
      { to: "ExponentPushToken[abc]", title: "Hola", body: "Cuerpo", sound: "default" },
    ]);
  });
});
