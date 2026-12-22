import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { applyMigrations } from "./apply-migrations";

beforeAll(applyMigrations);

const origin = "http://example.com";

function headers(extra?: HeadersInit): Headers {
  return new Headers({
    origin,
    "content-type": "application/json",
    ...Object.fromEntries(new Headers(extra).entries()),
  });
}

async function setupSupervisor() {
  const response = await exports.default.fetch(
    new Request(`${origin}/v1/setup`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        email: "oficina@example.com",
        name: "Oficina",
        password: "clave-segura",
      }),
    }),
  );
  expect(response.status).toBe(201);
}

async function signIn(email: string, password: string) {
  return exports.default.fetch(
    new Request(`${origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ email, password }),
    }),
  );
}

describe("auth", () => {
  it("rechaza una clave mala", async () => {
    await setupSupervisor();
    const response = await signIn("oficina@example.com", "clave-mala");
    expect(response.status).toBe(401);
  });

  it("cierra una sesión vencida y deja entrar con cookie y bearer", async () => {
    const signed = await signIn("oficina@example.com", "clave-segura");
    expect(signed.status).toBe(200);
    const cookie = signed.headers.get("set-cookie") ?? "";
    const token = signed.headers.get("set-auth-token") ?? "";
    expect(cookie).toContain("session_token=");
    expect(token.length).toBeGreaterThan(10);

    const session = await exports.default.fetch(
      new Request(`${origin}/api/auth/get-session`, { headers: headers({ cookie }) }),
    );
    expect(session.status).toBe(200);
    expect(session.headers.get("set-auth-token")).toBeNull();
    const body = (await session.json()) as {
      user: { role: string };
      session: { token: string };
    };
    expect(body.user.role).toBe("supervisor");
    expect(body.session.token.length).toBeGreaterThan(10);

    const bearer = await exports.default.fetch(
      new Request(`${origin}/api/auth/get-session`, {
        headers: headers({ authorization: `Bearer ${token}` }),
      }),
    );
    expect(bearer.status).toBe(200);

    await env.DB.prepare(`update "session" set expiresAt = ?`).bind("2000-01-01T00:00:00.000Z").run();
    const expired = await exports.default.fetch(
      new Request(`${origin}/api/auth/get-session`, { headers: headers({ cookie }) }),
    );
    const expiredBody = await expired.json();
    expect(expiredBody).toBeNull();
  });

  it("niega la invitación a quien no es supervisor", async () => {
    await env.DB.prepare(`update "user" set role = 'client' where email = ?`)
      .bind("oficina@example.com")
      .run();
    await env.DB.prepare(`update "session" set expiresAt = ?`).bind("2099-01-01T00:00:00.000Z").run();
    const signed = await signIn("oficina@example.com", "clave-segura");
    const cookie = signed.headers.get("set-cookie") ?? "";
    const invite = await exports.default.fetch(
      new Request(`${origin}/v1/users/invite`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({
          email: "tecnico@example.com",
          name: "Técnico",
          phone: "+593991234567",
        }),
      }),
    );
    expect(invite.status).toBe(403);
  });

  it("deja pedir el reset y guarda el token", async () => {
    await env.DB.prepare(`update "user" set role = 'supervisor' where email = ?`)
      .bind("oficina@example.com")
      .run();
    const response = await exports.default.fetch(
      new Request(`${origin}/api/auth/request-password-reset`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ email: "oficina@example.com", redirectTo: `${origin}/reset` }),
      }),
    );
    expect(response.status).toBe(200);
    const row = await env.DB.prepare(
      `select count(*) as n from verification where identifier like 'reset-password:%'`,
    ).first<{ n: number }>();
    expect(row?.n).toBeGreaterThan(0);
  });

  it("permite registro público como cliente, exige verificación y no duplica cuentas existentes", async () => {
    const email = "nuevo-cliente@example.com";
    const signUp = await exports.default.fetch(
      new Request(`${origin}/api/auth/sign-up/email`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          name: "Cliente Nuevo",
          email,
          password: "ClaveCliente1!",
          role: "supervisor",
        }),
      }),
    );
    expect(signUp.status).toBe(200);

    const created = await env.DB.prepare(`select role, emailVerified, phone from "user" where email = ?`)
      .bind(email)
      .first<{ role: string; emailVerified: number; phone: string | null }>();
    expect(created?.role).toBe("client");
    expect(created?.emailVerified).toBe(0);
    expect(created?.phone).toBeNull();

    const unverifiedMail = await env.DB.prepare(
      `select count(*) as n from outbox where to_email = ? and subject like '%Verifica%'`,
    )
      .bind(email)
      .first<{ n: number }>();
    expect(unverifiedMail?.n).toBe(1);

    const blockedSignIn = await signIn(email, "ClaveCliente1!");
    expect(blockedSignIn.status).toBe(403);

    const dupSupervisor = await exports.default.fetch(
      new Request(`${origin}/api/auth/sign-up/email`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          name: "Intento Duplicado",
          email: "oficina@example.com",
          password: "OtraClave1!",
        }),
      }),
    );
    // Better Auth con requireEmailVerification devuelve 200 (o 422) sin duplicar ni revelar si el correo existe.
    expect([200, 422]).toContain(dupSupervisor.status);
    const supervisorRows = await env.DB.prepare(`select role from "user" where email = ?`)
      .bind("oficina@example.com")
      .all<{ role: string }>();
    expect(supervisorRows.results.length).toBe(1);
    expect(supervisorRows.results[0]?.role).toBe("supervisor");
    const supervisorSignIn = await signIn("oficina@example.com", "clave-segura");
    expect(supervisorSignIn.status).toBe(200);

    await env.DB.prepare(`update "user" set emailVerified = 1 where email = ?`).bind(email).run();
    const signed = await signIn(email, "ClaveCliente1!");
    expect(signed.status).toBe(200);
    const token = signed.headers.get("set-auth-token") ?? "";
    expect(token.length).toBeGreaterThan(10);

    const meBefore = await exports.default.fetch(
      new Request(`${origin}/v1/me`, { headers: headers({ authorization: `Bearer ${token}` }) }),
    );
    expect(meBefore.status).toBe(200);
    const meBeforeBody = (await meBefore.json()) as {
      role: string;
      requiresPhone: boolean;
      pendingCompanyLink: boolean;
    };
    expect(meBeforeBody.role).toBe("client");
    expect(meBeforeBody.requiresPhone).toBe(true);
    expect(meBeforeBody.pendingCompanyLink).toBe(true);

    const savedPhone = await exports.default.fetch(
      new Request(`${origin}/v1/me`, {
        method: "PUT",
        headers: headers({ authorization: `Bearer ${token}` }),
        body: JSON.stringify({ name: "Cliente Nuevo", phone: "+593991234567" }),
      }),
    );
    expect(savedPhone.status).toBe(200);
    const meAfterBody = (await savedPhone.json()) as {
      phone: string | null;
      requiresPhone: boolean;
      pendingCompanyLink: boolean;
    };
    expect(meAfterBody.phone).toBe("+593991234567");
    expect(meAfterBody.requiresPhone).toBe(false);
    expect(meAfterBody.pendingCompanyLink).toBe(true);

    const changeEmailRes = await exports.default.fetch(
      new Request(`${origin}/api/auth/change-email`, {
        method: "POST",
        headers: headers({ authorization: `Bearer ${token}` }),
        body: JSON.stringify({ newEmail: "nuevo-correo@example.com", callbackURL: `${origin}/` }),
      }),
    );
    expect(changeEmailRes.status).toBe(200);
    const stillOld = await env.DB.prepare(`select email from "user" where email = ?`)
      .bind(email)
      .first<{ email: string }>();
    expect(stillOld?.email).toBe(email);
    const changeMailOutbox = await env.DB.prepare(`select count(*) as n from outbox where to_email = ?`)
      .bind("nuevo-correo@example.com")
      .first<{ n: number }>();
    expect(changeMailOutbox?.n).toBeGreaterThan(0);
  });

  it("rechaza un registro con contraseña débil", async () => {
    const response = await exports.default.fetch(
      new Request(`${origin}/api/auth/sign-up/email`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          name: "Cliente Debil",
          email: "debil@example.com",
          password: "clave-cliente-segura",
        }),
      }),
    );
    expect(response.status).toBe(400);
    const row = await env.DB.prepare(`select id from "user" where email = ?`).bind("debil@example.com").first();
    expect(row).toBeNull();
  });
});
