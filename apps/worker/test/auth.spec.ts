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
});
