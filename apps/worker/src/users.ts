import { sendActivationLink } from "./activation";
import { createAuth, isRole } from "./auth";

function json(status: number, body: unknown) {
  return Response.json(body, { status });
}

export async function bootstrapSupervisor(env: Env, request: Request): Promise<Response> {
  const count = await env.DB.prepare(`select count(*) as n from "user"`).first<{ n: number }>();
  if ((count?.n ?? 0) > 0) {
    return json(409, { error: "already_initialized" });
  }
  const body = (await request.json().catch(() => null)) as {
    email?: string;
    name?: string;
    password?: string;
  } | null;
  if (!body?.email || !body.name || !body.password || body.password.length < 8) {
    return json(400, { error: "invalid_body" });
  }

  const auth = createAuth(env);
  const ctx = await auth.$context;
  const password = await ctx.password.hash(body.password);
  const user = await ctx.internalAdapter.createUser(
    {
      email: body.email,
      name: body.name,
      role: "supervisor",
      emailVerified: true,
      active: true,
    },
    { method: "admin" },
  );
  await ctx.internalAdapter.createAccount(
    {
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password,
    },
  );
  return json(201, { id: user.id, role: "supervisor" });
}

function normalizePhoneInput(raw: string | null | undefined): string | null | { error: string } {
  if (raw == null) return null;
  const phoneInput = String(raw).trim();
  if (!phoneInput) return null;
  if (phoneInput.startsWith("+")) {
    const digits = phoneInput.slice(1).replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) return { error: "Teléfono no válido" };
    return `+${digits}`;
  }
  const digits = phoneInput.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return { error: "Teléfono no válido" };
  return digits;
}

export async function inviteUser(env: Env, request: Request): Promise<Response> {
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  const role = session?.user.role;
  if (!session || role !== "supervisor") {
    return json(403, { error: "forbidden" });
  }

  const body = (await request.json().catch(() => null)) as {
    email?: string;
    name?: string;
    phone?: string;
  } | null;
  const email = body?.email?.trim().toLowerCase() ?? "";
  const name = body?.name?.trim() ?? "";
  if (!email.includes("@") || name.length < 2) {
    return json(400, { error: "Nombre y correo son obligatorios" });
  }
  const phone = normalizePhoneInput(body?.phone);
  if (phone && typeof phone === "object") return json(400, { error: phone.error });
  if (!phone) return json(400, { error: "El celular es obligatorio" });

  const ctx = await auth.$context;
  const password = await ctx.password.hash(`${crypto.randomUUID()}${crypto.randomUUID()}`);
  const user = await ctx.internalAdapter.createUser(
    {
      email,
      name,
      role: "technician",
      phone,
      emailVerified: false,
      active: true,
    },
    { method: "admin" },
  );
  await ctx.internalAdapter.createAccount(
    {
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password,
    },
  );

  await env.DB.prepare(`insert into technicians (user_id, specialty, active) values (?, 'Ricoh', 1)`)
    .bind(user.id)
    .run();

  await sendActivationLink(env, auth, {
    userId: user.id,
    email,
    name,
    kind: "invite-technician",
  });

  return json(201, { id: user.id, role: "technician" });
}

export async function setUserImage(env: Env, request: Request, userId: string): Promise<Response> {
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || session.user.role !== "supervisor") {
    return json(403, { error: "forbidden" });
  }

  const target = await env.DB.prepare(`select id, role from "user" where id = ?`)
    .bind(userId)
    .first<{ id: string; role: string }>();
  if (!target || target.role !== "technician") {
    return json(404, { error: "not_found" });
  }

  const body = (await request.json().catch(() => null)) as { image?: string | null } | null;
  const image = body?.image?.trim() || null;
  if (
    image &&
    !image.startsWith(`profiles/${userId}/`) &&
    !image.startsWith(`contacts/${userId}/`) &&
    !image.startsWith(`faces/${userId}/`)
  ) {
    return json(400, { error: "Imagen no válida" });
  }

  const now = new Date().toISOString();
  await env.DB.prepare(`update "user" set image = ?, updatedAt = ? where id = ?`)
    .bind(image, now, userId)
    .run();
  return json(200, { id: userId, image });
}

async function requireSessionUser(env: Env, request: Request) {
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id) return null;
  if (session.user.active === false) return null;
  const role = session.user.role;
  if (!isRole(String(role ?? ""))) return null;
  return session.user as {
    id: string;
    name: string;
    email: string;
    role: string;
    phone?: string | null;
    image?: string | null;
  };
}

export const CURRENT_TERMS_VERSION = "2026-12";

export const DEFAULT_TERMS_CONTENT = `TÉRMINOS DE USO Y POLÍTICA DE PRIVACIDAD — TECNOQUITO

1. Responsable del tratamiento
TecnoQuito (Quito, Ecuador) es responsable de la administración de esta plataforma y del tratamiento de los datos personales registrados en ella.

2. Datos que recolectamos
Nombre, correo electrónico, teléfono, firma digital, fotografías de equipos/reportes, notificaciones y, en el caso de técnicos, ubicación GPS durante la jornada operativa.

3. Finalidad del uso
Gestionar solicitudes, visitas técnicas, rutas, informes de servicio con firma y comunicaciones operativas mediante la app, correo electrónico o WhatsApp.

4. Proveedores y terceros
La plataforma opera sobre infraestructura en la nube (Cloudflare), servicios de correo transaccional y, cuando corresponda, proveedores de mensajería (como WhatsApp/Meta) estrictamente para prestar el servicio.

5. Conservación de datos
Los datos se conservan mientras la cuenta permanezca activa y durante el tiempo necesario para obligaciones legales, contables o de garantía del servicio.

6. Derechos y contacto
Puedes solicitar acceso, rectificación, eliminación u oposición respecto a tus datos personales escribiendo al administrador de TecnoQuito.`;

async function readTermsRecord(env: Env): Promise<{ version: string; content: string; updatedAt: string | null }> {
  const row = await env.DB.prepare(`select version, content, updated_at from legal_terms where id = 1`).first<{
    version: string;
    content: string;
    updated_at: string;
  }>();
  if (row) return { version: row.version, content: row.content, updatedAt: row.updated_at };
  return { version: CURRENT_TERMS_VERSION, content: DEFAULT_TERMS_CONTENT, updatedAt: null };
}

export async function getTerms(env: Env): Promise<Response> {
  return json(200, await readTermsRecord(env));
}

export async function updateTerms(env: Env, request: Request): Promise<Response> {
  const user = await requireSessionUser(env, request);
  if (!user || user.role !== "supervisor") return json(403, { error: "forbidden" });

  const body = (await request.json().catch(() => null)) as {
    content?: string;
    requireReacceptance?: boolean;
  } | null;
  const content = body?.content?.trim() ?? "";
  if (content.length < 20) {
    return json(400, { error: "El texto de términos y condiciones es demasiado corto" });
  }

  const current = await readTermsRecord(env);
  const now = new Date().toISOString();
  const version = body?.requireReacceptance ? now : current.version;

  await env.DB.prepare(
    `insert into legal_terms (id, version, content, updated_at)
     values (1, ?, ?, ?)
     on conflict(id) do update set
       version = excluded.version,
       content = excluded.content,
       updated_at = excluded.updated_at`,
  )
    .bind(version, content, now)
    .run();

  return json(200, { version, content, updatedAt: now });
}

export async function getMe(env: Env, request: Request): Promise<Response> {
  const user = await requireSessionUser(env, request);
  if (!user) return json(401, { error: "unauthorized" });

  const row = await env.DB.prepare(
    `select id, name, email, role, phone, image, signature_key,
            terms_accepted_at, terms_version, location_consent_at
     from "user" where id = ?`,
  )
    .bind(user.id)
    .first<{
      id: string;
      name: string;
      email: string;
      role: string;
      phone: string | null;
      image: string | null;
      signature_key: string | null;
      terms_accepted_at: string | null;
      terms_version: string | null;
      location_consent_at: string | null;
    }>();
  if (!row) return json(404, { error: "not_found" });

  let company: { id: string; name: string; ruc: string | null } | null = null;
  if (row.role === "client") {
    company =
      (await env.DB.prepare(
        `select c.id, c.name, c.ruc
         from company_users cu
         join companies c on c.id = cu.company_id
         where cu.user_id = ?
         order by c.name
         limit 1`,
      )
        .bind(row.id)
        .first<{ id: string; name: string; ruc: string | null }>()) ?? null;
  }

  const push = await env.DB.prepare(
    `select 1 as ok from device_push_tokens where user_id = ? and enabled = 1 limit 1`,
  )
    .bind(row.id)
    .first<{ ok: number }>();

  const terms = await readTermsRecord(env);
  const requiresTermsAcceptance =
    row.terms_version !== terms.version ||
    (row.role === "technician" && !row.location_consent_at);

  const requiresPhone = row.role === "client" && !row.phone?.trim();
  const pendingCompanyLink = row.role === "client" && !company;

  return json(200, {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    phone: row.phone,
    image: row.image,
    signatureKey: row.signature_key,
    company,
    notificationsEnabled: Boolean(push?.ok),
    termsAcceptedAt: row.terms_accepted_at,
    termsVersion: row.terms_version,
    locationConsentAt: row.location_consent_at,
    currentTermsVersion: terms.version,
    requiresTermsAcceptance,
    requiresPhone,
    pendingCompanyLink,
  });
}

export async function acceptMyTerms(env: Env, request: Request): Promise<Response> {
  const user = await requireSessionUser(env, request);
  if (!user) return json(401, { error: "unauthorized" });

  const body = (await request.json().catch(() => null)) as {
    acceptTerms?: boolean;
    acceptLocation?: boolean;
  } | null;

  if (body?.acceptTerms !== true) {
    return json(400, { error: "Debes aceptar los términos y la política de privacidad" });
  }
  if (user.role === "technician" && body?.acceptLocation !== true) {
    return json(400, { error: "Debes autorizar el registro de ubicación para técnicos" });
  }

  const terms = await readTermsRecord(env);
  const now = new Date().toISOString();
  const locationConsentAt = user.role === "technician" && body.acceptLocation ? now : null;
  await env.DB.prepare(
    `update "user"
     set terms_accepted_at = ?,
         terms_version = ?,
         location_consent_at = coalesce(?, location_consent_at),
         updatedAt = ?
     where id = ?`,
  )
    .bind(now, terms.version, locationConsentAt, now, user.id)
    .run();

  return json(200, {
    ok: true,
    termsVersion: terms.version,
    termsAcceptedAt: now,
    locationConsentAt,
  });
}

export async function updateMe(env: Env, request: Request): Promise<Response> {
  const user = await requireSessionUser(env, request);
  if (!user) return json(401, { error: "unauthorized" });

  const body = (await request.json().catch(() => null)) as {
    name?: string;
    phone?: string | null;
    image?: string | null;
    signatureKey?: string | null;
  } | null;

  const name = body?.name?.trim() ?? "";
  if (name.length < 2) return json(400, { error: "El nombre es obligatorio" });

  /** Acepta E.164 (+593…) o dígitos locales; ya no fuerza 10 fijos. */
  const phoneNorm = normalizePhoneInput(body?.phone);
  if (phoneNorm && typeof phoneNorm === "object") return json(400, { error: phoneNorm.error });
  const phone = phoneNorm;

  const image = body?.image === undefined ? undefined : body.image?.trim() || null;
  if (image && !image.startsWith(`profiles/${user.id}/`) && !image.startsWith(`contacts/${user.id}/`) && !image.startsWith(`faces/${user.id}/`)) {
    return json(400, { error: "Imagen no válida" });
  }

  const signatureKey =
    body?.signatureKey === undefined ? undefined : body.signatureKey?.trim() || null;
  if (
    signatureKey &&
    !signatureKey.startsWith(`profiles/${user.id}/signature-`) &&
    !signatureKey.startsWith(`profiles/${user.id}/`)
  ) {
    return json(400, { error: "Firma no válida" });
  }

  const now = new Date().toISOString();
  if (image === undefined && signatureKey === undefined) {
    await env.DB.prepare(`update "user" set name = ?, phone = ?, updatedAt = ? where id = ?`)
      .bind(name, phone, now, user.id)
      .run();
  } else if (image !== undefined && signatureKey !== undefined) {
    await env.DB.prepare(
      `update "user" set name = ?, phone = ?, image = ?, signature_key = ?, updatedAt = ? where id = ?`,
    )
      .bind(name, phone, image, signatureKey, now, user.id)
      .run();
  } else if (image !== undefined) {
    await env.DB.prepare(`update "user" set name = ?, phone = ?, image = ?, updatedAt = ? where id = ?`)
      .bind(name, phone, image, now, user.id)
      .run();
  } else {
    await env.DB.prepare(
      `update "user" set name = ?, phone = ?, signature_key = ?, updatedAt = ? where id = ?`,
    )
      .bind(name, phone, signatureKey, now, user.id)
      .run();
  }

  return getMe(env, request);
}

export async function changeMyPassword(env: Env, request: Request): Promise<Response> {
  const user = await requireSessionUser(env, request);
  if (!user) return json(401, { error: "unauthorized" });

  const body = (await request.json().catch(() => null)) as {
    currentPassword?: string;
    newPassword?: string;
  } | null;
  const currentPassword = body?.currentPassword ?? "";
  const newPassword = body?.newPassword ?? "";
  if (currentPassword.length < 1) return json(400, { error: "Introduce tu contraseña actual" });
  if (
    newPassword.length < 8 ||
    !/\d/.test(newPassword) ||
    !/[A-Z]/.test(newPassword) ||
    !/[a-z]/.test(newPassword) ||
    !/[^A-Za-z0-9]/.test(newPassword)
  ) {
    return json(400, {
      error: "La nueva contraseña debe tener al menos 8 caracteres, 1 número, 1 mayúscula, 1 minúscula y 1 carácter especial",
    });
  }
  if (newPassword === currentPassword) return json(400, { error: "La nueva contraseña debe ser distinta" });

  const auth = createAuth(env);
  const ctx = await auth.$context;
  const account = await ctx.internalAdapter.findCredentialAccount(user.id);
  if (!account?.password) return json(400, { error: "No hay contraseña configurada" });

  const ok = await ctx.password.verify({ hash: account.password, password: currentPassword });
  if (!ok) return json(400, { error: "Contraseña incorrecta" });

  const hashed = await ctx.password.hash(newPassword);
  await ctx.internalAdapter.updateAccount(account.id, { password: hashed });
  return json(200, { ok: true });
}

export async function setMyNotifications(env: Env, request: Request): Promise<Response> {
  const user = await requireSessionUser(env, request);
  if (!user) return json(401, { error: "unauthorized" });

  const body = (await request.json().catch(() => null)) as { enabled?: boolean; token?: string; platform?: string } | null;
  if (typeof body?.enabled !== "boolean") return json(400, { error: "invalid_body" });

  const now = new Date().toISOString();
  if (body.enabled) {
    const token = (body.token ?? `pref:${user.id}`).trim();
    if (!token) return json(400, { error: "invalid_body" });
    const platform = body.platform ?? "web";
    await env.DB.prepare(
      `insert into device_push_tokens (id, user_id, token, platform, updated_at, created_at)
       values (?, ?, ?, ?, ?, ?)
       on conflict(user_id, token) do update set enabled = 1, platform = excluded.platform, updated_at = excluded.updated_at`,
    )
      .bind(crypto.randomUUID(), user.id, token, platform, now, now)
      .run();
  } else {
    await env.DB.prepare(`update device_push_tokens set enabled = 0, updated_at = ? where user_id = ?`)
      .bind(now, user.id)
      .run();
  }

  return json(200, { notificationsEnabled: body.enabled });
}
