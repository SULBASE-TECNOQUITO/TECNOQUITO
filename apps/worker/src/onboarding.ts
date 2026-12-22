import { actorFrom, forbid, unauthorized } from "./authz";
import { seedCatalog } from "./catalog";

function json(status: number, body: unknown) {
  return Response.json(body, { status });
}

function maskSegment(seg: string, head: number, tail: number): string {
  if (seg.length === 0) return "";
  if (seg.length <= 2) return `${seg[0]}*`;
  if (seg.length <= head + tail) return `${seg[0]}${"*".repeat(Math.max(1, seg.length - 2))}${seg[seg.length - 1]}`;
  return `${seg.slice(0, head)}${"*".repeat(Math.max(3, seg.length - head - tail))}${seg.slice(seg.length - tail)}`;
}

/** Enmascara un correo para dar pista sin exponerlo: ej. kpalvarez@hotmail.com → kp*****ez@h*****l.com. */
export function maskEmail(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.indexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return "***";
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  const dot = domain.lastIndexOf(".");
  if (dot <= 0) {
    return `${maskSegment(local, 2, 2)}@${maskSegment(domain, 1, 1)}`;
  }
  const host = domain.slice(0, dot);
  const tld = domain.slice(dot);
  return `${maskSegment(local, 2, 2)}@${maskSegment(host, 1, 1)}${tld}`;
}

export function normalizeTaxId(raw: string | null | undefined): string {
  return String(raw ?? "").replace(/\D/g, "");
}

function validEcuadorProvince(code: number): boolean {
  return (code >= 1 && code <= 24) || code === 30;
}

function validCedulaEC(digits: string): boolean {
  if (!/^\d{10}$/.test(digits)) return false;
  const prov = Number(digits.slice(0, 2));
  const third = Number(digits[2]);
  if (!validEcuadorProvince(prov) || third >= 6) return false;
  const coeff = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let val = Number(digits[i]) * coeff[i]!;
    if (val >= 10) val -= 9;
    sum += val;
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === Number(digits[9]);
}

function validMod11(digits: string, coeff: number[], checkIdx: number): boolean {
  let sum = 0;
  for (let i = 0; i < coeff.length; i++) {
    sum += Number(digits[i]) * coeff[i]!;
  }
  const rem = sum % 11;
  const expected = rem === 0 ? 0 : 11 - rem;
  return expected === Number(digits[checkIdx]);
}

/** Valida cédula (10) o RUC (13) de Ecuador según tipo de contribuyente. */
export function isValidEcuadorTaxId(digits: string, companyType: "natural" | "juridica"): boolean {
  if (companyType === "natural") {
    if (digits.length === 10) return validCedulaEC(digits);
    if (digits.length === 13) return validCedulaEC(digits.slice(0, 10)) && digits.slice(10) !== "000";
    return false;
  }
  if (!/^\d{13}$/.test(digits) || digits.slice(10) === "000") return false;
  const prov = Number(digits.slice(0, 2));
  const third = Number(digits[2]);
  if (!validEcuadorProvince(prov)) return false;
  if (third === 9) return validMod11(digits, [4, 3, 2, 7, 6, 5, 4, 3, 2], 9);
  if (third === 6) return validMod11(digits, [3, 2, 7, 6, 5, 4, 3, 2], 8);
  return false;
}

const RUC_DIGITS_SQL = `replace(replace(replace(replace(replace(coalesce(c.ruc, ''), '-', ''), ' ', ''), '.', ''), '_', ''), '/', '')`;

/** Cédula de 10 dígitos y RUC de persona natural (cédula + 001) identifican al mismo contribuyente. */
export function taxIdLookupKeys(digits: string): string[] {
  if (digits.length === 10) return [digits, `${digits}001`];
  if (digits.length === 13 && digits.endsWith("001") && validCedulaEC(digits.slice(0, 10))) {
    return [digits, digits.slice(0, 10)];
  }
  return [digits];
}

async function findCompanyByRuc(db: D1Database, ruc: string) {
  const keys = taxIdLookupKeys(ruc);
  const placeholders = keys.map(() => "?").join(", ");
  return db
    .prepare(
      `select c.id, u.email as owner_email
       from companies c
       left join company_users cu on cu.company_id = c.id
       left join "user" u on u.id = cu.user_id and u.role = 'client'
       where ${RUC_DIGITS_SQL} in (${placeholders})
       order by case when u.email is not null then 0 else 1 end, u.createdAt asc
       limit 1`,
    )
    .bind(...keys)
    .first<{ id: string; owner_email: string | null }>();
}

function rucConflictResponse(ownerEmail: string | null): Response {
  if (ownerEmail) {
    const masked = maskEmail(ownerEmail);
    return json(409, {
      code: "ruc_exists",
      maskedEmail: masked,
      error: `Ya ha sido registrado con el correo ${masked}. Inicia sesión con ese correo o contacta a oficina si necesitas cambiarlo.`,
    });
  }
  return json(409, {
    code: "ruc_exists",
    maskedEmail: null,
    error: "Ya existe una ficha registrada con ese RUC o cédula. Contacta a oficina para vincular tu correo.",
  });
}

export async function createOnboardingCompany(env: Env, request: Request): Promise<Response> {
  const actor = await actorFrom(env, request);
  if (!actor) return unauthorized();
  if (actor.role !== "client") return forbid();

  const existingLink = await env.DB.prepare(`select company_id from company_users where user_id = ? limit 1`)
    .bind(actor.id)
    .first<{ company_id: string }>();
  if (existingLink) {
    return json(409, { error: "Ya tienes una ficha registrada en TecnoQuito." });
  }

  const body = (await request.json().catch(() => null)) as {
    companyType?: string;
    name?: string;
    ruc?: string;
    provinceId?: string;
    cantonId?: string;
    address?: string;
    locationLabel?: string;
  } | null;

  const companyType = body?.companyType === "natural" || body?.companyType === "juridica" ? body.companyType : null;
  if (!companyType) {
    return json(400, { error: "Selecciona si eres persona natural o empresa." });
  }

  const ruc = normalizeTaxId(body?.ruc);
  if (companyType === "natural") {
    if (!isValidEcuadorTaxId(ruc, "natural")) {
      return json(400, { error: "Ingresa una cédula (10 dígitos) o RUC (13 dígitos) válido de Ecuador." });
    }
  } else if (!isValidEcuadorTaxId(ruc, "juridica")) {
    return json(400, { error: "Ingresa un RUC jurídico válido de Ecuador (13 dígitos)." });
  }

  const userRow = await env.DB.prepare(`select name, phone from "user" where id = ?`)
    .bind(actor.id)
    .first<{ name: string; phone: string | null }>();

  const name = (body?.name ?? (companyType === "natural" ? userRow?.name ?? "" : "")).trim();
  if (name.length < 2) {
    return json(400, {
      error: companyType === "natural" ? "Escribe tu nombre completo." : "Escribe la razón social o nombre de la empresa.",
    });
  }

  const address = (body?.address ?? "").trim();
  if (address.length < 4) {
    return json(400, { error: "Escribe la dirección principal." });
  }

  const provinceId = (body?.provinceId ?? "").trim();
  const cantonId = (body?.cantonId ?? "").trim();
  if (!provinceId || !cantonId) {
    return json(400, { error: "Selecciona la provincia y el cantón." });
  }

  await seedCatalog(env.DB);
  const validGeo = await env.DB.prepare(
    `select c.id from geo_cantons c
     join geo_provinces p on p.id = c.province_id
     where c.id = ? and c.province_id = ?`,
  )
    .bind(cantonId, provinceId)
    .first<{ id: string }>();
  if (!validGeo) {
    return json(400, { error: "La provincia o el cantón seleccionado no es válido." });
  }

  const dup = await findCompanyByRuc(env.DB, ruc);
  if (dup) return rucConflictResponse(dup.owner_email);

  const companyId = crypto.randomUUID();
  const locationId = crypto.randomUUID();
  const locationLabel = (body?.locationLabel ?? "").trim() || (companyType === "natural" ? "Principal" : "Matriz");
  const now = new Date().toISOString();

  try {
    await env.DB.batch([
      env.DB.prepare(`insert into companies (id, name, ruc, company_type, created_at) values (?, ?, ?, ?, ?)`).bind(
        companyId,
        name,
        ruc,
        companyType,
        now,
      ),
      env.DB.prepare(`insert into company_users (company_id, user_id) values (?, ?)`).bind(companyId, actor.id),
      env.DB.prepare(
        `insert into locations (id, company_id, label, address, province_id, canton_id, phone, created_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(locationId, companyId, locationLabel, address, provinceId, cantonId, userRow?.phone ?? null, now),
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.toLowerCase().includes("unique") || msg.toLowerCase().includes("constraint")) {
      const winner = await findCompanyByRuc(env.DB, ruc);
      return rucConflictResponse(winner?.owner_email ?? null);
    }
    throw err;
  }

  return json(201, {
    company: { id: companyId, name, ruc, company_type: companyType },
    locationId,
  });
}
