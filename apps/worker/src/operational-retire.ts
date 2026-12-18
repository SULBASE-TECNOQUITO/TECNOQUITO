import type { Actor } from "./authz";

export const RETIRE_REASON_CODES = [
  "danio_fisico",
  "obsolescencia",
  "perdida_robo",
  "costo_reparable",
  "otro",
] as const;

export type RetireReasonCode = (typeof RETIRE_REASON_CODES)[number];

function isReasonCode(value: unknown): value is RetireReasonCode {
  return typeof value === "string" && (RETIRE_REASON_CODES as readonly string[]).includes(value);
}

function parsePhotoKeys(body: Record<string, unknown>, retireId: string): string[] | Response {
  const raw = body.photos;
  if (!Array.isArray(raw) || raw.length < 1) {
    return Response.json({ error: "Adjunta al menos una foto del equipo o situación." }, { status: 400 });
  }
  if (raw.length > 8) {
    return Response.json({ error: "Máximo 8 fotos." }, { status: 400 });
  }
  const prefix = `retirements/${retireId}/`;
  const keys: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") {
      return Response.json({ error: "Las fotos no son válidas." }, { status: 400 });
    }
    const trimmed = item.trim();
    if (!trimmed.startsWith(prefix)) {
      return Response.json({ error: "Las fotos de baja no son válidas." }, { status: 400 });
    }
    keys.push(trimmed);
  }
  return keys;
}

export async function retireEligibility(db: D1Database, serial: string) {
  const unit = await db.prepare(`select u.serial, u.product_id, u.in_stock, u.retired_at, p.name as product_name
    from catalog_inventory_units u join catalog_products p on p.id = u.product_id
    where u.serial = ? and p.category_id = 'impresoras'`).bind(serial).first<{
    serial: string;
    product_id: string;
    in_stock: number;
    retired_at: string | null;
    product_name: string;
  }>();
  if (!unit) return Response.json({ error: "Esa serie no está en el inventario de impresoras." }, { status: 404 });
  if (unit.retired_at) {
    return Response.json({ error: "Esta serie ya está registrada como baja operativa." }, { status: 409 });
  }
  const rental = await db.prepare(`select r.id, r.kind, c.name as company_name, l.label as location_label
    from printer_rentals r
    join companies c on c.id = r.company_id
    left join locations l on l.id = r.location_id
    where r.serial = ? and r.returned_at is null`).bind(serial).first<{
    id: string;
    kind: "rent" | "sale";
    company_name: string;
    location_label: string | null;
  }>();
  const canRetire = unit.in_stock === 1 || Boolean(rental);
  if (!canRetire) {
    return Response.json({ error: "Solo puedes dar de baja equipos en stock o con asignación activa." }, { status: 409 });
  }
  return Response.json({
    unit: {
      serial: unit.serial,
      productName: unit.product_name,
      inStock: unit.in_stock === 1,
      rental: rental
        ? {
            id: rental.id,
            kind: rental.kind,
            companyName: rental.company_name,
            locationLabel: rental.location_label,
          }
        : null,
    },
  });
}

export async function operationalRetire(env: Env, db: D1Database, actor: Actor, body: Record<string, unknown> | null) {
  const serial = typeof body?.serial === "string" ? body.serial.trim().toUpperCase() : "";
  const reasonCode = body?.reasonCode;
  const observations = typeof body?.observations === "string" ? body.observations.trim() : "";
  if (!serial) return Response.json({ error: "Indica el número de serie." }, { status: 400 });
  if (!isReasonCode(reasonCode)) {
    return Response.json({ error: "Elige un motivo de baja." }, { status: 400 });
  }
  if (reasonCode === "otro" && observations.length < 10) {
    return Response.json({ error: "Describe el motivo (mínimo 10 caracteres)." }, { status: 400 });
  }
  if (observations.length > 2000) {
    return Response.json({ error: "La descripción es demasiado larga." }, { status: 400 });
  }

  const rawId = body?.retireId;
  const retireId = typeof rawId === "string" && /^[a-f0-9-]{36}$/i.test(rawId.trim()) ? rawId.trim() : crypto.randomUUID();
  const photoKeys = parsePhotoKeys(body ?? {}, retireId);
  if (photoKeys instanceof Response) return photoKeys;

  for (const key of photoKeys) {
    const head = await env.MEDIA.head(key);
    if (!head) return Response.json({ error: "No se encontró una de las fotos. Vuelve a adjuntarlas." }, { status: 400 });
  }

  const unit = await db.prepare(`select serial, product_id, in_stock, retired_at from catalog_inventory_units where serial = ?`)
    .bind(serial).first<{ serial: string; product_id: string; in_stock: number; retired_at: string | null }>();
  if (!unit) return Response.json({ error: "Esa serie no está en el inventario." }, { status: 404 });
  if (unit.retired_at) return Response.json({ ok: true, id: retireId });

  const rental = await db.prepare("select id from printer_rentals where serial = ? and returned_at is null")
    .bind(serial).first<{ id: string }>();
  if (unit.in_stock !== 1 && !rental) {
    return Response.json({ error: "Solo puedes dar de baja equipos en stock o con asignación activa." }, { status: 409 });
  }

  const now = new Date().toISOString();
  const photosJson = JSON.stringify(photoKeys);

  const statements = [
    db.prepare(`insert into printer_operational_retirements (id, serial, rental_id, actor_id, reason_code, observations, photos_json, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?)`).bind(retireId, serial, rental?.id ?? null, actor.id, reasonCode, observations, photosJson, now),
  ];

  if (rental) {
    statements.push(
      db.prepare("update printer_rentals set returned_at = ? where id = ? and returned_at is null").bind(now, rental.id),
      db.prepare(`update equipment set archived_serial = serial, serial = 'returned:' || id
        where id = (select equipment_id from printer_rentals where id = ?)`).bind(rental.id),
    );
  } else {
    // Salida de stock vía movimiento; el trigger actualiza in_stock. retired_at va después.
    statements.push(
      db.prepare(`insert into catalog_inventory_movements (id, product_id, actor_id, direction, quantity, serial, created_at)
        values (?, ?, ?, -1, 1, ?, ?)`).bind(`baja-operativa:${retireId}`, unit.product_id, actor.id, serial, now),
    );
  }

  statements.push(
    db.prepare("update catalog_inventory_units set retired_at = ? where serial = ? and retired_at is null").bind(now, serial),
  );

  const results = await db.batch(statements);
  const updated = results[results.length - 1]?.meta?.changes ?? 0;
  if (!updated) return Response.json({ error: "No se pudo registrar la baja." }, { status: 409 });
  return Response.json({ ok: true as const, id: retireId });
}