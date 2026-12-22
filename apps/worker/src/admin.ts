import { sendActivationLink } from "./activation";
import { createAuth, type Auth } from "./auth";
import { queueMail } from "./mail";
import { loadServicePrices, servicePricesSchema } from "./service-prices";

function json(status: number, body: unknown) {
  return Response.json(body, { status });
}

function normalizeContactPhone(
  raw: string | null | undefined,
  required = false,
): { ok: true; phone: string | null } | { ok: false; error: string } {
  const phoneInput = raw == null ? "" : String(raw).trim();
  if (!phoneInput) {
    if (required) return { ok: false, error: "Teléfono requerido" };
    return { ok: true, phone: null };
  }
  if (phoneInput.startsWith("+")) {
    const digits = phoneInput.slice(1).replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) return { ok: false, error: "Teléfono no válido" };
    return { ok: true, phone: `+${digits}` };
  }
  const digits = phoneInput.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return { ok: false, error: "Teléfono no válido" };
  return { ok: true, phone: digits };
}

async function requireSupervisor(env: Env, request: Request) {
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id || session.user.role !== "supervisor" || session.user.active === false) {
    return null;
  }
  return { id: session.user.id as string, auth };
}

async function writeAudit(
  env: Env,
  row: { actorId: string; action: string; targetUserId?: string | null; meta?: Record<string, string> },
) {
  await env.DB.prepare(
    `insert into admin_audit (id, actor_user_id, action, target_user_id, meta_json, created_at) values (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      row.actorId,
      row.action,
      row.targetUserId ?? null,
      row.meta ? JSON.stringify(row.meta) : null,
      new Date().toISOString(),
    )
    .run();
}

async function rateLimited(env: Env, targetUserId: string, action: string, maxPerHour = 3): Promise<boolean> {
  const since = new Date(Date.now() - 3600 * 1000).toISOString();
  const row = await env.DB.prepare(
    `select count(*) as n from admin_audit where target_user_id = ? and action = ? and created_at >= ?`,
  )
    .bind(targetUserId, action, since)
    .first<{ n: number }>();
  return (row?.n ?? 0) >= maxPerHour;
}

async function loadUser(env: Env, userId: string) {
  return env.DB.prepare(`select id, name, email, role, phone, emailVerified, active from "user" where id = ?`)
    .bind(userId)
    .first<{
      id: string;
      name: string;
      email: string;
      role: string;
      phone: string | null;
      emailVerified: number | boolean;
      active: number | boolean;
    }>();
}

async function verifySupervisorPassword(auth: Auth, supervisorId: string, password: string) {
  if (!password) return false;
  const ctx = await auth.$context;
  const account = await ctx.internalAdapter.findCredentialAccount(supervisorId);
  if (!account?.password) return false;
  return ctx.password.verify({ hash: account.password, password });
}

async function companyLinkedToUser(env: Env, companyId: string, userId: string) {
  const link = await env.DB.prepare(`select 1 as ok from company_users where company_id = ? and user_id = ?`)
    .bind(companyId, userId)
    .first();
  return Boolean(link);
}

export async function handleAdmin(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === "/v1/admin/service-prices" && (request.method === "GET" || request.method === "PUT")) {
    if (!await requireSupervisor(env, request)) return json(403, { error: "forbidden" });
    if (request.method === "GET") return json(200, await loadServicePrices(env.DB));
    const settings = servicePricesSchema.safeParse(await request.json().catch(() => null));
    if (!settings.success) return json(400, { error: "Configuración de precios inválida" });
    await env.DB.prepare(`insert into service_prices (id, settings) values (1, ?)
      on conflict(id) do update set settings = excluded.settings`).bind(JSON.stringify(settings.data)).run();
    return json(200, settings.data);
  }

  const sendReset = path.match(/^\/v1\/admin\/users\/([^/]+)\/send-password-reset$/);
  if (request.method === "POST" && sendReset) {
    const supervisor = await requireSupervisor(env, request);
    if (!supervisor) return json(403, { error: "forbidden" });
    const userId = decodeURIComponent(sendReset[1]!);
    const user = await loadUser(env, userId);
    if (!user || user.role !== "client") return json(404, { error: "not_found" });
    if (await rateLimited(env, userId, "password_reset")) {
      return json(429, { error: "Demasiados envíos. Espera un momento e intenta de nuevo." });
    }
    try {
      await sendActivationLink(env, supervisor.auth, {
        userId,
        email: user.email,
        name: user.name,
        kind: "reset",
      });
      await writeAudit(env, {
        actorId: supervisor.id,
        action: "password_reset",
        targetUserId: userId,
      });
      return json(200, { ok: true });
    } catch {
      return json(503, { error: "No se pudo enviar el correo" });
    }
  }

  const resendInvite = path.match(/^\/v1\/admin\/users\/([^/]+)\/resend-invite$/);
  if (request.method === "POST" && resendInvite) {
    const supervisor = await requireSupervisor(env, request);
    if (!supervisor) return json(403, { error: "forbidden" });
    const userId = decodeURIComponent(resendInvite[1]!);
    const user = await loadUser(env, userId);
    if (!user || user.role !== "client") return json(404, { error: "not_found" });
    if (await rateLimited(env, userId, "resend_invite")) {
      return json(429, { error: "Demasiados envíos. Espera un momento e intenta de nuevo." });
    }
    try {
      await sendActivationLink(env, supervisor.auth, {
        userId,
        email: user.email,
        name: user.name,
        kind: "invite-client",
      });
      await writeAudit(env, {
        actorId: supervisor.id,
        action: "resend_invite",
        targetUserId: userId,
      });
      return json(200, { ok: true });
    } catch {
      return json(503, { error: "No se pudo enviar el correo" });
    }
  }

  const patchEmail = path.match(/^\/v1\/admin\/users\/([^/]+)\/email$/);
  if (request.method === "PATCH" && patchEmail) {
    const supervisor = await requireSupervisor(env, request);
    if (!supervisor) return json(403, { error: "forbidden" });
    const userId = decodeURIComponent(patchEmail[1]!);
    const user = await loadUser(env, userId);
    if (!user || (user.role !== "client" && user.role !== "technician")) return json(404, { error: "not_found" });
    const body = (await request.json().catch(() => null)) as {
      email?: string;
      notify?: boolean;
      supervisorPassword?: string;
    } | null;
    const supervisorPassword = typeof body?.supervisorPassword === "string" ? body.supervisorPassword : "";
    if (!supervisorPassword) return json(400, { error: "Ingresa tu contraseña para confirmar" });
    const passwordOk = await verifySupervisorPassword(supervisor.auth, supervisor.id, supervisorPassword);
    if (!passwordOk) return json(403, { error: "Contraseña incorrecta" });

    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return json(400, { error: "Correo inválido" });
    }
    if (email === user.email.toLowerCase()) return json(400, { error: "Es el mismo correo actual" });
    const clash = await env.DB.prepare(`select id from "user" where lower(email) = lower(?) and id != ?`)
      .bind(email, userId)
      .first();
    if (clash) return json(409, { error: "Ese correo ya está en uso" });

    const oldEmail = user.email;
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(`update "user" set email = ?, emailVerified = 1, updatedAt = ? where id = ?`).bind(email, now, userId),
      env.DB.prepare(`delete from "session" where userId = ?`).bind(userId),
      env.DB.prepare(`delete from "verification" where value = ? and identifier like 'reset-password:%'`).bind(userId),
    ]);

    const notify = body?.notify !== false;
    if (notify) {
      try {
        await queueMail(
          env,
          oldEmail,
          "Tu correo de acceso en TecnoQuito cambió",
          "Hola,\n\nOficina actualizó el correo de acceso de tu cuenta TecnoQuito. Si no reconoces este cambio, contacta a TecnoQuito de inmediato.",
        );
        await queueMail(
          env,
          email,
          "Tu nuevo correo de acceso en TecnoQuito",
          `Hola ${user.name},\n\nTu cuenta TecnoQuito quedó asociada a este correo. Entra con él y la misma contraseña que ya tenías (o usa «Olvidé mi contraseña» si hace falta).`,
        );
      } catch {
        /* correo opcional */
      }
    }

    await writeAudit(env, {
      actorId: supervisor.id,
      action: "email_change",
      targetUserId: userId,
      meta: { oldDomain: oldEmail.split("@")[1] ?? "", newDomain: email.split("@")[1] ?? "" },
    });
    return json(200, { id: userId, email });
  }

  const patchContact = path.match(/^\/v1\/admin\/users\/([^/]+)\/contact$/);
  if (request.method === "PATCH" && patchContact) {
    const supervisor = await requireSupervisor(env, request);
    if (!supervisor) return json(403, { error: "forbidden" });
    const userId = decodeURIComponent(patchContact[1]!);
    const user = await loadUser(env, userId);
    if (!user || user.role !== "client") return json(404, { error: "not_found" });
    const body = (await request.json().catch(() => null)) as { contactName?: string; phone?: string | null } | null;
    const contactName = body?.contactName?.trim() ?? "";
    if (contactName.length < 2) return json(400, { error: "Nombre de contacto inválido" });

    const phoneResult = normalizeContactPhone(body?.phone, false);
    if (!phoneResult.ok) return json(400, { error: phoneResult.error });
    const phone = phoneResult.phone;
    const now = new Date().toISOString();
    await env.DB.prepare(`update "user" set name = ?, phone = ?, updatedAt = ? where id = ?`)
      .bind(contactName, phone, now, userId)
      .run();
    await writeAudit(env, { actorId: supervisor.id, action: "contact_update", targetUserId: userId });
    return json(200, { id: userId, name: contactName, phone });
  }

  const legal = path.match(/^\/v1\/admin\/companies\/([^/]+)\/legal$/);
  if (request.method === "PUT" && legal) {
    const supervisor = await requireSupervisor(env, request);
    if (!supervisor) return json(403, { error: "forbidden" });
    const companyId = decodeURIComponent(legal[1]!);
    const existing = await env.DB.prepare(`select id from companies where id = ?`).bind(companyId).first();
    if (!existing) return json(404, { error: "not_found" });
    const body = (await request.json().catch(() => null)) as {
      name?: string;
      companyType?: "natural" | "juridica" | null;
      ruc?: string | null;
      contactName?: string;
      phone?: string | null;
      confirmModify?: boolean;
      confirmLegal?: boolean;
    } | null;
    const name = body?.name?.trim() ?? "";
    if (!name) return json(400, { error: "Nombre requerido" });
    const companyType = body?.companyType ?? null;
    if (companyType !== null && companyType !== "natural" && companyType !== "juridica") {
      return json(400, { error: "Tipo de persona inválido" });
    }
    const ruc = body?.ruc == null ? null : String(body.ruc).replace(/\D/g, "") || null;
    if (companyType === "juridica" && ruc && ruc.length !== 13) return json(400, { error: "El RUC debe tener 13 dígitos" });
    if (companyType === "natural" && ruc && ruc.length !== 10) return json(400, { error: "La cédula debe tener 10 dígitos" });
    if (body?.confirmModify !== true && body?.confirmLegal !== true) {
      return json(400, { error: "Confirma la modificación de datos" });
    }

    const contactName = body?.contactName?.trim() ?? "";
    if (contactName.length > 0 && contactName.length < 2) {
      return json(400, { error: "Nombre de contacto inválido" });
    }
    const phoneResult = normalizeContactPhone(body?.phone, false);
    if (!phoneResult.ok) return json(400, { error: phoneResult.error });
    const phone = phoneResult.phone;

    await env.DB.prepare(`update companies set name = ?, ruc = ?, company_type = ? where id = ?`)
      .bind(name, ruc, companyType, companyId)
      .run();

    if (contactName) {
      const contact = await env.DB.prepare(
        `select u.id from company_users cu
         join "user" u on u.id = cu.user_id
         where cu.company_id = ? and u.role = 'client'
         order by u.createdAt
         limit 1`,
      )
        .bind(companyId)
        .first<{ id: string }>();
      if (contact) {
        const now = new Date().toISOString();
        await env.DB.prepare(`update "user" set name = ?, phone = ?, updatedAt = ? where id = ?`)
          .bind(contactName, phone, now, contact.id)
          .run();
        await writeAudit(env, {
          actorId: supervisor.id,
          action: "contact_update",
          targetUserId: contact.id,
        });
      }
    }

    await writeAudit(env, {
      actorId: supervisor.id,
      action: "company_legal",
      targetUserId: null,
      meta: { companyId },
    });
    return json(200, { id: companyId });
  }

  if (request.method === "GET" && path === "/v1/admin/companies/access") {
    const supervisor = await requireSupervisor(env, request);
    if (!supervisor) return json(403, { error: "forbidden" });
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
    const { results } = await env.DB.prepare(
      `select c.id, c.name, c.ruc, c.company_type,
              u.id as contact_user_id, u.name as contact_name, u.email as contact_email,
              u.phone as contact_phone, u.emailVerified as email_verified, u.active as contact_active
       from companies c
       left join (
         select cu.company_id, us.id, us.name, us.email, us.phone, us.emailVerified, us.active,
           row_number() over (
             partition by cu.company_id
             order by case when us.role = 'client' then 0 else 1 end, us.createdAt
           ) as rn
         from company_users cu
         join "user" us on us.id = cu.user_id
       ) u on u.company_id = c.id and u.rn = 1
       order by c.name collate nocase`,
    ).all();
    let items = results as {
      id: string;
      name: string;
      ruc: string | null;
      company_type: string | null;
      contact_user_id: string | null;
      contact_name: string | null;
      contact_email: string | null;
      contact_phone: string | null;
      email_verified: number | null;
      contact_active: number | null;
    }[];
    if (q) {
      items = items.filter((row) => {
        const hay = [row.name, row.ruc, row.contact_name, row.contact_email, row.contact_phone]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    }
    return json(200, { items: items.slice(0, 80) });
  }

  const accessOne = path.match(/^\/v1\/admin\/companies\/([^/]+)\/access$/);
  if (request.method === "GET" && accessOne) {
    const supervisor = await requireSupervisor(env, request);
    if (!supervisor) return json(403, { error: "forbidden" });
    const companyId = decodeURIComponent(accessOne[1]!);
    const company = await env.DB.prepare(`select id, name, ruc, company_type, created_at from companies where id = ?`)
      .bind(companyId)
      .first();
    if (!company) return json(404, { error: "not_found" });
    const contact = await env.DB.prepare(
      `select u.id, u.name, u.email, u.phone, u.emailVerified, u.active
       from company_users cu
       join "user" u on u.id = cu.user_id
       where cu.company_id = ? and u.role = 'client'
       order by u.createdAt
       limit 1`,
    )
      .bind(companyId)
      .first<{
        id: string;
        name: string;
        email: string;
        phone: string | null;
        emailVerified: number | boolean;
        active: number | boolean;
      }>();
    return json(200, { company, contact: contact ?? null });
  }

  // Validate user belongs to company for combined operations from mobile
  const linkCheck = path.match(/^\/v1\/admin\/companies\/([^/]+)\/users\/([^/]+)\/linked$/);
  if (request.method === "GET" && linkCheck) {
    const supervisor = await requireSupervisor(env, request);
    if (!supervisor) return json(403, { error: "forbidden" });
    const companyId = decodeURIComponent(linkCheck[1]!);
    const userId = decodeURIComponent(linkCheck[2]!);
    const ok = await companyLinkedToUser(env, companyId, userId);
    return json(200, { linked: ok });
  }

  if (request.method === "GET" && path === "/v1/admin/admins") {
    const supervisor = await requireSupervisor(env, request);
    if (!supervisor) return json(403, { error: "forbidden" });
    const { results } = await env.DB.prepare(
      `select id, name, email, phone, emailVerified, active, createdAt
       from "user"
       where role = 'admin'
       order by active desc, name collate nocase`,
    ).all<{
      id: string;
      name: string;
      email: string;
      phone: string | null;
      emailVerified: number | boolean;
      active: number | boolean;
      createdAt: string;
    }>();
    return json(200, {
      admins: results.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        emailVerified: Boolean(row.emailVerified),
        active: Boolean(row.active),
        createdAt: row.createdAt,
      })),
    });
  }

  if (request.method === "POST" && path === "/v1/admin/admins") {
    const supervisor = await requireSupervisor(env, request);
    if (!supervisor) return json(403, { error: "forbidden" });
    const body = (await request.json().catch(() => null)) as {
      name?: string;
      email?: string;
      phone?: string | null;
    } | null;
    const name = body?.name?.trim() ?? "";
    const email = body?.email?.trim().toLowerCase() ?? "";
    if (name.length < 2 || !email.includes("@")) {
      return json(400, { error: "Nombre y correo válidos son obligatorios" });
    }
    const phoneResult = normalizeContactPhone(body?.phone, false);
    if (!phoneResult.ok) return json(400, { error: phoneResult.error });
    const phone = phoneResult.phone;

    const existing = await env.DB.prepare(`select id from "user" where lower(email) = ?`)
      .bind(email)
      .first<{ id: string }>();
    if (existing) {
      return json(409, { error: "Ya existe una cuenta registrada con ese correo" });
    }

    const ctx = await supervisor.auth.$context;
    const password = await ctx.password.hash(`${crypto.randomUUID()}${crypto.randomUUID()}`);
    const user = await ctx.internalAdapter.createUser(
      {
        email,
        name,
        role: "admin",
        phone,
        emailVerified: false,
        active: true,
      },
      { method: "admin" },
    );
    await ctx.internalAdapter.createAccount({
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password,
    });

    let inviteOk = true;
    let message = "Administrador creado. Se envió el correo de activación.";
    try {
      await sendActivationLink(env, supervisor.auth, {
        userId: user.id,
        email,
        name,
        kind: "invite-admin",
      });
    } catch {
      inviteOk = false;
      message = "Administrador creado, pero no se pudo enviar el correo de activación.";
    }

    await writeAudit(env, {
      actorId: supervisor.id,
      action: "admin_create",
      targetUserId: user.id,
      meta: { email },
    });

    return json(201, {
      id: user.id,
      name,
      email,
      phone,
      emailVerified: false,
      active: true,
      inviteOk,
      message,
    });
  }

  const adminOne = path.match(/^\/v1\/admin\/admins\/([^/]+)$/);
  if (request.method === "PATCH" && adminOne) {
    const supervisor = await requireSupervisor(env, request);
    if (!supervisor) return json(403, { error: "forbidden" });
    const userId = decodeURIComponent(adminOne[1]!);
    const user = await loadUser(env, userId);
    if (!user || user.role !== "admin") return json(404, { error: "not_found" });
    const body = (await request.json().catch(() => null)) as { active?: boolean } | null;
    if (typeof body?.active !== "boolean") return json(400, { error: "invalid_body" });
    const now = new Date().toISOString();
    await env.DB.prepare(`update "user" set active = ?, updatedAt = ? where id = ?`)
      .bind(body.active ? 1 : 0, now, userId)
      .run();
    await writeAudit(env, {
      actorId: supervisor.id,
      action: body.active ? "admin_enable" : "admin_disable",
      targetUserId: userId,
    });
    return json(200, { id: userId, active: body.active });
  }

  return null;
}
