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

  if (request.method === "GET" && path === "/v1/admin/control") {
    const supervisor = await requireSupervisor(env, request);
    if (!supervisor) return json(403, { error: "forbidden" });
    const roleFilter = (url.searchParams.get("role") ?? "all").trim().toLowerCase();
    const areaFilter = (url.searchParams.get("area") ?? "all").trim().toLowerCase();
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
    const rawLimit = Number(url.searchParams.get("limit") ?? 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(10, Math.floor(rawLimit))) : 100;

    type ControlItem = {
      id: string;
      area: "admin" | "tickets" | "inventory" | "rentals";
      action: string;
      summary: string;
      detail: string | null;
      actorId: string | null;
      actorName: string;
      actorRole: string;
      ticketId: string | null;
      at: string;
    };

    const ADMIN_LABELS: Record<string, string> = {
      password_reset: "Envió enlace para restablecer contraseña",
      resend_invite: "Reenvió invitación de acceso",
      email_update: "Cambió el correo de acceso de un usuario",
      contact_update: "Actualizó datos de contacto de un cliente",
      company_legal: "Modificó datos legales de una empresa",
      admin_create: "Asignó una nueva cuenta de administrador",
      admin_enable: "Reactivó una cuenta de administrador",
      admin_disable: "Desactivó una cuenta de administrador",
    };

    const TICKET_STATUS_LABELS: Record<string, string> = {
      requested: "Solicitado",
      scheduled: "Programado",
      en_route: "En camino",
      on_site: "En sitio",
      completed: "Completado",
      cancelled: "Cancelado",
      preparing: "En preparación",
      dispatched: "Despachado",
      delivered: "Entregado",
      equipment_verification_reported: "Reportó serie de impresora por revisar",
      equipment_corrected: "Corrigió equipo en sitio",
    };

    const items: ControlItem[] = [];
    const fetchAll = areaFilter === "all" || !areaFilter;

    if (fetchAll || areaFilter === "admin") {
      const { results } = await env.DB.prepare(
        `select a.id, a.action, a.actor_user_id, a.target_user_id, a.meta_json, a.created_at,
                u.name as actor_name, u.email as actor_email, u.role as actor_role,
                t.name as target_name, t.email as target_email
         from admin_audit a
         left join "user" u on u.id = a.actor_user_id
         left join "user" t on t.id = a.target_user_id
         order by a.created_at desc
         limit ?`,
      ).bind(limit).all<{
        id: string;
        action: string;
        actor_user_id: string;
        target_user_id: string | null;
        meta_json: string | null;
        created_at: string;
        actor_name: string | null;
        actor_email: string | null;
        actor_role: string | null;
        target_name: string | null;
        target_email: string | null;
      }>();
      for (const row of results) {
        const label = ADMIN_LABELS[row.action] ?? row.action;
        const target = row.target_name || row.target_email || null;
        items.push({
          id: `admin:${row.id}`,
          area: "admin",
          action: row.action,
          summary: target ? `${label} (${target})` : label,
          detail: row.meta_json,
          actorId: row.actor_user_id,
          actorName: row.actor_name || row.actor_email || "Sistema",
          actorRole: row.actor_role || "supervisor",
          ticketId: null,
          at: row.created_at,
        });
      }
    }

    if (fetchAll || areaFilter === "tickets") {
      const { results } = await env.DB.prepare(
        `select e.id, e.ticket_id, e.status, e.at, e.actor_id, e.note,
                u.name as actor_name, u.email as actor_email, u.role as actor_role,
                t.number as ticket_number, c.name as company_name
         from ticket_events e
         left join "user" u on u.id = e.actor_id
         left join tickets t on t.id = e.ticket_id
         left join companies c on c.id = t.company_id
         order by e.at desc
         limit ?`,
      ).bind(limit).all<{
        id: string;
        ticket_id: string;
        status: string;
        at: string;
        actor_id: string | null;
        note: string | null;
        actor_name: string | null;
        actor_email: string | null;
        actor_role: string | null;
        ticket_number: string | null;
        company_name: string | null;
      }>();
      for (const row of results) {
        const statusLabel = TICKET_STATUS_LABELS[row.status] ?? row.status;
        const ref = [row.ticket_number, row.company_name].filter(Boolean).join(" · ");
        items.push({
          id: `ticket:${row.id}`,
          area: "tickets",
          action: row.status,
          summary: ref ? `${ref} → ${statusLabel}` : `Ticket → ${statusLabel}`,
          detail: row.note || null,
          actorId: row.actor_id,
          actorName: row.actor_name || row.actor_email || "Sistema",
          actorRole: row.actor_role || "system",
          ticketId: row.ticket_id,
          at: row.at,
        });
      }
    }

    if (fetchAll || areaFilter === "inventory") {
      const { results } = await env.DB.prepare(
        `select m.id, m.product_id, m.actor_id, m.direction, m.quantity, m.serial, m.created_at,
                p.name as product_name,
                u.name as actor_name, u.email as actor_email, u.role as actor_role
         from catalog_inventory_movements m
         left join catalog_products p on p.id = m.product_id
         left join "user" u on u.id = m.actor_id
         order by m.created_at desc
         limit ?`,
      ).bind(limit).all<{
        id: string;
        product_id: string;
        actor_id: string;
        direction: number;
        quantity: number;
        serial: string | null;
        created_at: string;
        product_name: string | null;
        actor_name: string | null;
        actor_email: string | null;
        actor_role: string | null;
      }>();
      for (const row of results) {
        const verb = row.direction === 1 ? "Ingresó" : "Egresó";
        const source = row.id.startsWith("excel:") ? "Importación Excel" : null;
        const prod = row.product_name || row.product_id;
        items.push({
          id: `inv:${row.id}`,
          area: "inventory",
          action: row.direction === 1 ? "stock_in" : "stock_out",
          summary: `${verb} ${row.quantity} × ${prod}${row.serial ? ` · N/S ${row.serial}` : ""}`,
          detail: source,
          actorId: row.actor_id,
          actorName: row.actor_name || row.actor_email || "Sistema",
          actorRole: row.actor_role || "supervisor",
          ticketId: null,
          at: row.created_at,
        });
      }
    }

    if (fetchAll || areaFilter === "rentals") {
      const { results } = await env.DB.prepare(
        `select e.id, e.rental_id, e.action, e.actor_id, e.created_at, e.previous_ends_on, e.ends_on,
                r.serial, c.name as company_name,
                u.name as actor_name, u.email as actor_email, u.role as actor_role
         from printer_rental_events e
         left join printer_rentals r on r.id = e.rental_id
         left join companies c on c.id = r.company_id
         left join "user" u on u.id = e.actor_id
         order by e.created_at desc
         limit ?`,
      ).bind(limit).all<{
        id: string;
        rental_id: string;
        action: string;
        actor_id: string;
        created_at: string;
        previous_ends_on: string | null;
        ends_on: string | null;
        serial: string | null;
        company_name: string | null;
        actor_name: string | null;
        actor_email: string | null;
        actor_role: string | null;
      }>();
      for (const row of results) {
        const label = row.action === "renew" ? "Renovó alquiler" : "Registró devolución";
        const ref = [row.serial ? `N/S ${row.serial}` : null, row.company_name].filter(Boolean).join(" · ");
        const detail = row.action === "renew" && row.ends_on ? `Nuevo fin: ${row.ends_on}` : null;
        items.push({
          id: `rental:${row.id}`,
          area: "rentals",
          action: row.action,
          summary: ref ? `${label} (${ref})` : label,
          detail,
          actorId: row.actor_id,
          actorName: row.actor_name || row.actor_email || "Sistema",
          actorRole: row.actor_role || "supervisor",
          ticketId: null,
          at: row.created_at,
        });
      }
    }

    const filtered = items
      .filter((item) => {
        if (roleFilter && roleFilter !== "all" && item.actorRole !== roleFilter) return false;
        if (!q) return true;
        const hay = [item.actorName, item.actorRole, item.summary, item.detail, item.action]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
      .slice(0, limit);

    return json(200, { events: filtered });
  }

  return null;
}
