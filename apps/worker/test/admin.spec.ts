import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { applyMigrations } from "./apply-migrations";
import { createAuth } from "../src/auth";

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
      body: JSON.stringify({ email: "admin@example.com", name: "Admin", password: "clave-segura" }),
    }),
  );
  expect([201, 409]).toContain(setup.status);
  const signed = await exports.default.fetch(
    new Request(`${origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ email: "admin@example.com", password: "clave-segura" }),
    }),
  );
  expect(signed.status).toBe(200);
  return signed.headers.get("set-cookie") ?? "";
}

describe("administración de acceso", () => {
  it("cambia el correo del técnico conservando su identidad y revoca el acceso anterior", async () => {
    const cookie = await supervisorCookie();
    const ctx = await createAuth(env).$context;
    const password = "clave-tecnico-segura";
    const oldEmail = "anterior@tecnico.test";
    const newEmail = "nuevo@tecnico.test";
    const user = await ctx.internalAdapter.createUser({
      name: "Técnico", email: oldEmail, emailVerified: true, role: "technician", active: true,
    }, { method: "admin" });
    await ctx.internalAdapter.createAccount({
      userId: user.id, accountId: user.id, providerId: "credential", password: await ctx.password.hash(password),
    });
    await env.DB.prepare("insert into technicians (user_id) values (?)").bind(user.id).run();
    await ctx.internalAdapter.createVerificationValue({
      identifier: "reset-password:correo-anterior", value: user.id, expiresAt: new Date(Date.now() + 60_000),
    });
    const signIn = (email: string) => exports.default.fetch(new Request(`${origin}/api/auth/sign-in/email`, {
      method: "POST", headers: headers(), body: JSON.stringify({ email, password }),
    }));
    expect((await signIn(oldEmail)).status).toBe(200);
    const change = (supervisorPassword: string) => exports.default.fetch(
      new Request(`${origin}/v1/admin/users/${user.id}/email`, {
        method: "PATCH", headers: headers({ cookie }),
        body: JSON.stringify({ email: newEmail, notify: false, supervisorPassword }),
      }),
    );
    expect((await change("incorrecta")).status).toBe(403);
    expect((await change("clave-segura")).status).toBe(200);
    expect(await env.DB.prepare('select id from "session" where userId = ?').bind(user.id).first()).toBeNull();
    expect(await ctx.internalAdapter.findVerificationValue("reset-password:correo-anterior")).toBeFalsy();
    expect(await env.DB.prepare("select user_id from technicians where user_id = ?").bind(user.id).first()).toBeTruthy();
    expect((await signIn(oldEmail)).status).toBe(401);
    const signed = await signIn(newEmail);
    expect(signed.status).toBe(200);
    expect(await signed.json()).toMatchObject({ user: { id: user.id, email: newEmail } });
  });

  it("bloquea PUT legacy de empresa y actualiza correo sin perder vínculo", async () => {
    const cookie = await supervisorCookie();
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(
        `insert into "user" (id, name, email, emailVerified, createdAt, updatedAt, role, phone)
         values ('cli-adm', 'Cliente Admin', 'viejo@cliente.test', 1, ?, ?, 'client', '0991112233')`,
      ).bind(now, now),
      env.DB.prepare(
        `insert into companies (id, name, ruc, company_type, created_at) values ('co-adm', 'Empresa Admin', '1799999999001', 'juridica', ?)`,
      ).bind(now),
      env.DB.prepare(`insert into company_users (company_id, user_id) values ('co-adm', 'cli-adm')`),
    ]);

    const blocked = await exports.default.fetch(
      new Request(`${origin}/v1/companies/co-adm`, {
        method: "PUT",
        headers: headers({ cookie }),
        body: JSON.stringify({ name: "Cambio" }),
      }),
    );
    expect(blocked.status).toBe(400);

    const patch = await exports.default.fetch(
      new Request(`${origin}/v1/admin/users/cli-adm/email`, {
        method: "PATCH",
        headers: headers({ cookie }),
        body: JSON.stringify({
          email: "nuevo@cliente.test",
          notify: false,
          supervisorPassword: "clave-segura",
        }),
      }),
    );
    expect(patch.status).toBe(200);
    const user = await env.DB.prepare(`select email from "user" where id = 'cli-adm'`).first<{ email: string }>();
    expect(user?.email).toBe("nuevo@cliente.test");
    const link = await env.DB.prepare(`select 1 as ok from company_users where company_id = 'co-adm' and user_id = 'cli-adm'`).first();
    expect(link).toBeTruthy();
  });

  it("limita envíos de reset de contraseña", async () => {
    const cookie = await supervisorCookie();
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(
        `insert into "user" (id, name, email, emailVerified, createdAt, updatedAt, role, phone)
         values ('cli-rate', 'Rate', 'rate@cliente.test', 1, ?, ?, 'client', null)`,
      ).bind(now, now),
    ]);
    for (let i = 0; i < 3; i++) {
      const res = await exports.default.fetch(
        new Request(`${origin}/v1/admin/users/cli-rate/send-password-reset`, {
          method: "POST",
          headers: headers({ cookie }),
        }),
      );
      expect(res.status).toBe(200);
    }
    const limited = await exports.default.fetch(
      new Request(`${origin}/v1/admin/users/cli-rate/send-password-reset`, {
        method: "POST",
        headers: headers({ cookie }),
      }),
    );
    expect(limited.status).toBe(429);
  });

  it("permite al superadmin asignar admins y bloquea al admin en rutas exclusivas del superadmin", async () => {
    const supCookie = await supervisorCookie();

    const createdRes = await exports.default.fetch(
      new Request(`${origin}/v1/admin/admins`, {
        method: "POST",
        headers: headers({ cookie: supCookie }),
        body: JSON.stringify({
          name: "Operador Oficina",
          email: "operador@tecnoquito.test",
          phone: "0998887766",
        }),
      }),
    );
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as { id: string; active: boolean };
    expect(created.active).toBe(true);

    const listRes = await exports.default.fetch(
      new Request(`${origin}/v1/admin/admins`, { headers: headers({ cookie: supCookie }) }),
    );
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as { admins: { id: string; email: string; active: boolean }[] };
    expect(listed.admins.some((a) => a.id === created.id && a.email === "operador@tecnoquito.test")).toBe(true);

    // Definir clave al admin para iniciar sesión y probar permisos reales
    const ctx = await createAuth(env).$context;
    const hash = await ctx.password.hash("ClaveAdmin1!");
    await env.DB.prepare(`update "user" set emailVerified = 1 where id = ?`).bind(created.id).run();
    await env.DB.prepare(`update "account" set password = ? where userId = ? and providerId = 'credential'`)
      .bind(hash, created.id)
      .run();

    const loginRes = await exports.default.fetch(
      new Request(`${origin}/api/auth/sign-in/email`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ email: "operador@tecnoquito.test", password: "ClaveAdmin1!" }),
      }),
    );
    expect(loginRes.status).toBe(200);
    const adminCookie = loginRes.headers.get("set-cookie") ?? "";

    // Puede operar en /office
    expect((await exports.default.fetch(new Request(`${origin}/v1/companies`, { headers: headers({ cookie: adminCookie }) }))).status).toBe(200);
    expect((await exports.default.fetch(new Request(`${origin}/v1/tickets`, { headers: headers({ cookie: adminCookie }) }))).status).toBe(200);
    expect((await exports.default.fetch(new Request(`${origin}/v1/technicians`, { headers: headers({ cookie: adminCookie }) }))).status).toBe(200);

    // Bloqueado (403) en rutas exclusivas de superadmin
    expect((await exports.default.fetch(new Request(`${origin}/v1/admin/admins`, { headers: headers({ cookie: adminCookie }) }))).status).toBe(403);
    expect((await exports.default.fetch(new Request(`${origin}/v1/admin/service-prices`, { headers: headers({ cookie: adminCookie }) }))).status).toBe(403);
    expect((await exports.default.fetch(new Request(`${origin}/v1/team/technicians`, { headers: headers({ cookie: adminCookie }) }))).status).toBe(403);
    expect(
      (await exports.default.fetch(
        new Request(`${origin}/v1/org/hq`, {
          method: "PUT",
          headers: headers({ cookie: adminCookie }),
          body: JSON.stringify({ label: "HQ", address: "Dir", latitude: -0.18, longitude: -78.48 }),
        }),
      )).status,
    ).toBe(403);

    // Superadmin desactiva al admin
    const disableRes = await exports.default.fetch(
      new Request(`${origin}/v1/admin/admins/${created.id}`, {
        method: "PATCH",
        headers: headers({ cookie: supCookie }),
        body: JSON.stringify({ active: false }),
      }),
    );
    expect(disableRes.status).toBe(200);
    expect(await disableRes.json()).toEqual({ id: created.id, active: false });
  });
});
