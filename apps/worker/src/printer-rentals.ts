import { forbid, type Actor } from "./authz";
import { isOfficeRole } from "./domain/ticket";
import { operationalRetire, retireEligibility } from "./operational-retire";
import { checkoutDetail, checkoutStock, savePrinterCheckout } from "./printer-checkout";
import { notifyUsers } from "./push";

async function notifyPrinterAssignment(
  env: Env,
  opts: { companyId: string; kind: "rent" | "sale"; serials: string[] },
): Promise<void> {
  try {
    const [company, supervisors, clients] = await Promise.all([
      env.DB.prepare(`select name from companies where id = ?`).bind(opts.companyId).first<{ name: string }>(),
      env.DB.prepare(`select id from "user" where role in ('supervisor', 'admin') and active = 1`).all<{ id: string }>(),
      env.DB.prepare(
        `select cu.user_id as id
         from company_users cu
         join "user" u on u.id = cu.user_id
         where cu.company_id = ? and u.role = 'client' and u.active = 1`,
      )
        .bind(opts.companyId)
        .all<{ id: string }>(),
    ]);
    const recipients = [
      ...new Set([
        ...(supervisors.results ?? []).map((r) => r.id),
        ...(clients.results ?? []).map((r) => r.id),
      ]),
    ];
    if (recipients.length === 0) return;

    const kindLabel = opts.kind === "sale" ? "Compra" : "Renta";
    const count = opts.serials.length;
    const title = count === 1 ? `Impresora asignada (${kindLabel})` : `${count} impresoras asignadas (${kindLabel})`;
    const companyName = company?.name || "cliente";
    const body =
      count === 1
        ? `Serie ${opts.serials[0]} asignada a ${companyName}.`
        : `Se asignaron ${count} impresoras a ${companyName}.`;
    const now = new Date().toISOString();

    await env.DB.batch(
      recipients.map((userId) =>
        env.DB.prepare(
          `insert into notifications (id, user_id, kind, title, body, ticket_id, created_at)
           values (?, ?, 'printer_assigned', ?, ?, null, ?)`,
        ).bind(crypto.randomUUID(), userId, title, body, now),
      ),
    );
    await notifyUsers(env, recipients, title, body);
  } catch {
    // La notificación no debe abortar una asignación ya confirmada.
  }
}

/** Fecha de hoy en Bogotá (UTC-5, sin horario de verano) como AAAA-MM-DD. */
function bogotaDateKey() {
  return new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
}

function dateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function addMonthsKey(dateKey: string, months: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const base = new Date(Date.UTC(y!, m! - 1, d!, 17, 0, 0));
  base.setUTCMonth(base.getUTCMonth() + months);
  return base.toISOString().slice(0, 10);
}

function rentMinEndKey(startsOn: string): string {
  return addMonthsKey(startsOn, 1);
}

function addDaysKey(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const base = new Date(Date.UTC(y!, m! - 1, d!, 17, 0, 0));
  base.setUTCDate(base.getUTCDate() + delta);
  return base.toISOString().slice(0, 10);
}

/** Mínimo vencimiento al renovar: si ya venció, al menos un mes desde hoy; si no, día después del fin actual. */
function renewMinEndKey(currentEndsOn: string | null, today: string): string {
  if (!currentEndsOn || currentEndsOn < today) return rentMinEndKey(today);
  return addDaysKey(currentEndsOn, 1);
}

const MAX_RECEIPT_PHOTOS = 5;

async function lastCounterField(
  db: D1Database,
  serial: string,
  field: "counter_bn" | "counter_color",
): Promise<number | null> {
  const col = field;
  const fromReceipt = await db.prepare(
    `select ${col} as value, created_at as recorded_at from printer_rental_receipts
     where serial = ? and ${col} is not null order by created_at desc limit 1`,
  ).bind(serial).first<{ value: number; recorded_at: string }>();
  const fromVisit = await db.prepare(
    `select vr.${col} as value, coalesce(vr.left_at, vr.arrived_at, t.updated_at) as recorded_at
     from visit_reports vr
     join tickets t on t.id = vr.ticket_id
     join equipment e on e.id = t.equipment_id
     where upper(trim(coalesce(e.serial, ''))) = ? and vr.${col} is not null
     order by recorded_at desc limit 1`,
  ).bind(serial).first<{ value: number; recorded_at: string }>();
  if (fromReceipt && fromVisit) {
    return fromReceipt.recorded_at >= fromVisit.recorded_at ? fromReceipt.value : fromVisit.value;
  }
  return fromReceipt?.value ?? fromVisit?.value ?? null;
}

async function validateCounterRegression(
  db: D1Database,
  serial: string,
  bn: number | null,
  color: number | null,
  counterCorrection: boolean,
  photoList: string[],
): Promise<Response | null> {
  const lastBn = await lastCounterField(db, serial, "counter_bn");
  const lastColor = await lastCounterField(db, serial, "counter_color");
  const regressBn = bn !== null && lastBn !== null && bn < lastBn;
  const regressColor = color !== null && lastColor !== null && color < lastColor;
  if (!regressBn && !regressColor) return null;
  if (!counterCorrection) {
    const parts: string[] = [];
    if (regressBn) parts.push(`B/N no puede ser menor que ${lastBn}`);
    if (regressColor) parts.push(`Color no puede ser menor que ${lastColor}`);
    return Response.json({
      error: `${parts.join(". ")}. Marca la casilla si la lectura anterior estaba mal.`,
    }, { status: 400 });
  }
  if (!photoList.length) {
    return Response.json({ error: "Adjunta al menos una imagen del contador del equipo." }, { status: 400 });
  }
  return null;
}

type ParsedRentalReceipt = {
  bn: number | null;
  color: number | null;
  notes: string;
  photoList: string[];
};

function parseRentalReceiptBody(
  body: Record<string, unknown> | null | undefined,
  rentalId: string,
  options: { requirePhotos: boolean },
): ParsedRentalReceipt | Response {
  const { counterBn, counterColor, observations, photos } = body ?? {};
  const photoList = Array.isArray(photos)
    ? photos.map((p) => String(p).trim()).filter(Boolean).slice(0, MAX_RECEIPT_PHOTOS)
    : [];
  if (options.requirePhotos && !photoList.length) {
    return Response.json({ error: "Agrega al menos una foto de recepción." }, { status: 400 });
  }
  const prefix = `returns/${rentalId}/`;
  if (photoList.length && !photoList.every((key) => key.startsWith(prefix))) {
    return Response.json({ error: "Las fotos de recepción no son válidas." }, { status: 400 });
  }
  const bn = counterBn === null || counterBn === undefined ? null : Number(counterBn);
  const color = counterColor === null || counterColor === undefined ? null : Number(counterColor);
  if (bn !== null && (!Number.isFinite(bn) || bn < 0 || bn > 99_999_999)) {
    return Response.json({ error: "Contador B/N no válido." }, { status: 400 });
  }
  if (color !== null && (!Number.isFinite(color) || color < 0 || color > 99_999_999)) {
    return Response.json({ error: "Contador color no válido." }, { status: 400 });
  }
  const notes = typeof observations === "string" ? observations.trim().slice(0, 2000) : "";
  return { bn, color, notes, photoList };
}

async function saveRentalReceipt(
  db: D1Database,
  eventId: string,
  rentalId: string,
  serial: string,
  actorId: string,
  receipt: ParsedRentalReceipt,
) {
  await db.prepare(`insert into printer_rental_receipts (
      event_id, rental_id, serial, counter_bn, counter_color, observations, photos_json, actor_id
    ) values (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(
      eventId,
      rentalId,
      serial,
      receipt.bn,
      receipt.color,
      receipt.notes,
      JSON.stringify(receipt.photoList),
      actorId,
    )
    .run();
}

export async function handlePrinterRentals(request: Request, env: Env, actor: Actor) {
  const db = env.DB;
  const url = new URL(request.url);
  if (!isOfficeRole(actor.role)) return forbid();
  const action = url.searchParams.get("action");
  if (request.method === "GET" && action === "checkout-stock") return checkoutStock(db);
  if (request.method === "GET" && action === "checkout-detail") {
    return checkoutDetail(db, url.searchParams.get("id") ?? "");
  }
  if (request.method === "GET" && action === "retire-eligibility") {
    const serial = url.searchParams.get("serial")?.trim().toUpperCase();
    if (!serial) return Response.json({ error: "Indica el número de serie." }, { status: 400 });
    return retireEligibility(db, serial);
  }
  if (request.method === "GET" && action === "active-rental") {
    const serial = url.searchParams.get("serial")?.trim().toUpperCase();
    if (!serial) return Response.json({ error: "Indica el número de serie." }, { status: 400 });
    const row = await db.prepare(`select r.id as rental_id, r.serial, r.kind, r.starts_on, r.ends_on, r.assigned_at,
        u.product_id, u.in_stock, c.name as company_name, l.label as location_label, assigned.name as assigned_by_name,
        r.document_number, r.document_key
      from printer_rentals r
      join catalog_inventory_units u on u.serial = r.serial
      left join locations l on l.id = r.location_id
      join companies c on c.id = r.company_id
      left join "user" assigned on assigned.id = r.assigned_by
      where r.serial = ? and r.returned_at is null`).bind(serial).first<{
        rental_id: string; serial: string; kind: string; product_id: string;
        company_name: string; location_label: string; assigned_by_name: string | null;
        starts_on: string; ends_on: string | null; assigned_at: string | null;
      }>();
    if (!row) return Response.json({ error: "No hay una asignación activa con esa serie." }, { status: 404 });
    return Response.json({ rental: row });
  }
  if (request.method === "GET" && action === "last-counters") {
    const serial = url.searchParams.get("serial")?.trim().toUpperCase();
    if (!serial) return Response.json({ error: "Indica el número de serie." }, { status: 400 });
    const counter_bn = await lastCounterField(db, serial, "counter_bn");
    const counter_color = await lastCounterField(db, serial, "counter_color");
    return Response.json({ counter_bn, counter_color });
  }
  if (request.method === "GET" && (action === "history" || action === "machine-history")) {
    const serial = url.searchParams.get("serial")?.trim().toUpperCase();
    if (!serial) return Response.json({ error: "Selecciona una impresora." }, { status: 400 });
    const { results: events } = await db.prepare(`select e.id, e.action, e.created_at, e.previous_ends_on, e.ends_on,
        u.name as actor_name, c.name as company_name, r.starts_on, r.id as rental_id
      from printer_rental_events e join printer_rentals r on r.id = e.rental_id
      join companies c on c.id = r.company_id
      left join "user" u on u.id = e.actor_id
      where r.serial = ?`).bind(serial).all<Record<string, unknown>>();
    const { results: rentals } = await db.prepare(`select r.id, r.starts_on, r.ends_on, r.assigned_at, assigned.name as actor_name,
        c.name as company_name
      from printer_rentals r
      join companies c on c.id = r.company_id
      left join "user" assigned on assigned.id = r.assigned_by
      where r.serial = ?`).bind(serial).all<Record<string, unknown>>();
    const renewals = new Set(events.filter((e) => e.action === "renew").map((e) => String(e.rental_id)));
    const timeline = [
      ...rentals.map((row) => ({
        id: `assign:${row.id}`,
        action: "assign",
        created_at: row.assigned_at,
        starts_on: row.starts_on,
        ends_on: renewals.has(String(row.id)) ? null : row.ends_on,
        actor_name: row.actor_name,
        company_name: row.company_name,
        previous_ends_on: null,
      })),
      ...events.map((row) => ({
        id: row.id,
        action: row.action,
        created_at: row.created_at,
        previous_ends_on: row.previous_ends_on,
        ends_on: row.ends_on,
        starts_on: null,
        actor_name: row.actor_name,
        company_name: row.company_name,
      })),
    ].sort((a, b) => {
      const at = String(a.created_at ?? "");
      const bt = String(b.created_at ?? "");
      return bt.localeCompare(at);
    });
    if (action === "history") return Response.json({ items: timeline });

    const { results: movements } = await db.prepare(`select m.id, m.direction, m.created_at, u.name as actor_name
      from catalog_inventory_movements m left join "user" u on u.id = m.actor_id where m.serial = ?`)
      .bind(serial).all<{ id: string; direction: number; created_at: string; actor_name: string | null }>();
    const stockItems = movements.filter((row) => {
      const movementId = String(row.id);
      // Movimientos que el trigger crea al asignar/devolver; el timeline ya muestra assign/return.
      return !movementId.startsWith("devolucion:") && !movementId.startsWith("alquiler:");
    }).map((row) => {
      const kind = row.direction === -1
        ? "stock_out" as const
        : "stock_in" as const;
      return {
        id: `mov:${row.id}`,
        kind,
        created_at: row.created_at,
        actor_name: row.actor_name,
      };
    });

    const { results: rentalsFull } = await db.prepare(`select r.id, r.kind, r.starts_on, r.ends_on, r.assigned_at,
        assigned.name as actor_name, c.name as company_name, l.label as location_label
      from printer_rentals r
      left join locations l on l.id = r.location_id join companies c on c.id = r.company_id
      left join "user" assigned on assigned.id = r.assigned_by
      where r.serial = ?`).bind(serial).all<Record<string, unknown>>();
    const { results: receipts } = await db.prepare(`select rr.event_id, rr.counter_bn, rr.counter_color, rr.observations,
        rr.photos_json
      from printer_rental_receipts rr join printer_rentals r on r.id = rr.rental_id
      where r.serial = ?`).bind(serial).all<{
        event_id: string;
        counter_bn: number | null;
        counter_color: number | null;
        observations: string;
        photos_json: string;
      }>();
    const receiptByEvent = new Map(receipts.map((row) => [row.event_id, row]));

    const rentalItems = [
      ...rentalsFull.map((row) => ({
        id: `assign:${row.id}`,
        kind: "assign" as const,
        created_at: row.assigned_at,
        rental_kind: row.kind,
        starts_on: row.starts_on,
        ends_on: renewals.has(String(row.id)) ? null : row.ends_on,
        actor_name: row.actor_name,
        company_name: row.company_name,
        location_label: row.location_label,
        previous_ends_on: null,
      })),
      ...events.map((row) => {
        const receipt = receiptByEvent.get(String(row.id));
        let photoKeys: string[] = [];
        if (receipt?.photos_json) {
          try {
            const parsed = JSON.parse(receipt.photos_json) as unknown;
            if (Array.isArray(parsed)) {
              photoKeys = parsed.map((key) => String(key).trim()).filter(Boolean);
            }
          } catch {
            photoKeys = [];
          }
        }
        return {
          id: String(row.id),
          kind: row.action === "return" ? "return" as const : "renew" as const,
          created_at: row.created_at,
          actor_name: row.actor_name,
          company_name: row.company_name,
          previous_ends_on: row.previous_ends_on,
          ends_on: row.ends_on,
          starts_on: null,
          counter_bn: receipt?.counter_bn ?? null,
          counter_color: receipt?.counter_color ?? null,
          observations: receipt?.observations ?? null,
          photo_count: photoKeys.length || null,
          photo_keys: photoKeys,
        };
      }),
    ];

    const { results: visits } = await db.prepare(`select t.id as ticket_id, t.number as ticket_number, t.type as ticket_type,
        t.visit_status, coalesce(vr.left_at, vr.arrived_at, t.updated_at, t.created_at) as event_at,
        u.name as actor_name, c.name as company_name, l.label as location_label
      from tickets t
      join equipment e on e.id = t.equipment_id
      join companies c on c.id = e.company_id
      join locations l on l.id = t.location_id
      left join visit_reports vr on vr.ticket_id = t.id
      left join "user" u on u.id = t.technician_id
      where t.type != 'supplies' and (upper(trim(e.serial)) = ? or e.archived_serial = ?)`)
      .bind(serial, serial).all<Record<string, unknown>>();
    const visitItems = visits.map((row) => ({
      id: `visit:${row.ticket_id}`,
      kind: "visit" as const,
      created_at: row.event_at,
      actor_name: row.actor_name,
      company_name: row.company_name,
      location_label: row.location_label,
      ticket_number: row.ticket_number,
      ticket_type: row.ticket_type,
      visit_status: row.visit_status,
    }));

    const { results: retirements } = await db.prepare(`select r.id, r.created_at, r.reason_code, r.observations, r.photos_json,
        u.name as actor_name
      from printer_operational_retirements r
      left join "user" u on u.id = r.actor_id
      where r.serial = ?`).bind(serial).all<{
      id: string;
      created_at: string;
      reason_code: string;
      observations: string;
      photos_json: string;
      actor_name: string | null;
    }>();
    const retireItems = retirements.map((row) => {
      let photoKeys: string[] = [];
      try {
        const parsed = JSON.parse(row.photos_json) as unknown;
        if (Array.isArray(parsed)) photoKeys = parsed.map((key) => String(key).trim()).filter(Boolean);
      } catch {
        photoKeys = [];
      }
      return {
        id: `retire:${row.id}`,
        kind: "operational_retire" as const,
        created_at: row.created_at,
        actor_name: row.actor_name,
        reason_code: row.reason_code,
        observations: row.observations || null,
        photo_count: photoKeys.length || null,
        photo_keys: photoKeys,
      };
    });

    const machineTimeline = [...stockItems, ...rentalItems, ...visitItems, ...retireItems].sort((a, b) => {
      const at = String(a.created_at ?? "");
      const bt = String(b.created_at ?? "");
      return bt.localeCompare(at);
    });
    return Response.json({ items: machineTimeline });
  }
  if (request.method === "GET") {
    const productId = url.searchParams.get("productId")?.trim();
    if (!productId) return Response.json({ error: "Selecciona un producto válido." }, { status: 400 });
    const { results } = await db.prepare(`select u.serial, u.in_stock, u.retired_at, r.id as rental_id, r.kind, r.starts_on, r.ends_on,
        r.assigned_at, r.linked_at, c.name as company_name, l.label as location_label, r.document_number, r.document_key, r.checkout_id,
        assigned.name as assigned_by, linked.name as linked_by,
        m.created_at as received_at, received.name as received_by
      from catalog_inventory_units u
      left join printer_rentals r on r.serial = u.serial and r.returned_at is null
      left join equipment e on e.id = r.equipment_id
      left join locations l on l.id = coalesce(e.location_id, r.location_id)
      left join companies c on c.id = r.company_id
      left join "user" assigned on assigned.id = r.assigned_by
      left join "user" linked on linked.id = r.linked_by
      left join catalog_inventory_movements m on m.id = (
        select id from catalog_inventory_movements where serial = u.serial and direction = 1 and id not like 'devolucion:%'
        order by created_at desc, rowid desc limit 1)
      left join "user" received on received.id = m.actor_id
      where u.product_id = ? order by u.serial`).bind(productId).all();
    return Response.json({ items: results });
  }
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const body = await request.json<Record<string, unknown>>().catch(() => null);
  if (action === "operational-retire") {
    return operationalRetire(env, db, actor, body);
  }
  if (action === "renew" || action === "return") {
    const { rentalId, endsOn, previousEndsOn } = body ?? {};
    if (typeof rentalId !== "string" || !rentalId) {
      return Response.json({ error: "Selecciona un alquiler." }, { status: 400 });
    }
    if (action === "return") {
      const active = await db.prepare(`select id, serial from printer_rentals
        where id = ? and returned_at is null and kind in ('rent', 'sale')`)
        .bind(rentalId).first<{ id: string; serial: string }>();
      if (!active) {
        const ended = await db.prepare("select id, returned_at from printer_rentals where id = ?")
          .bind(rentalId).first<{ returned_at: string | null }>();
        if (!ended) return Response.json({ error: "No encontramos esa asignación." }, { status: 404 });
        if (ended.returned_at) return Response.json({ ok: true });
        return Response.json({ error: "No encontramos esa asignación." }, { status: 404 });
      }
      const withoutReport = body?.receiptMode === "without_report";
      const parsedReceipt = parseRentalReceiptBody(body, rentalId, { requirePhotos: !withoutReport });
      if (parsedReceipt instanceof Response) return parsedReceipt;
      if (!withoutReport) {
        if (parsedReceipt.bn === null) {
          return Response.json({ error: "Ingresa el contador B/N." }, { status: 400 });
        }
        if (parsedReceipt.color === null) {
          return Response.json({ error: "Ingresa el contador color." }, { status: 400 });
        }
        const counterCorrection = body?.counterCorrection === true;
        const counterError = await validateCounterRegression(
          db, active.serial, parsedReceipt.bn, parsedReceipt.color, counterCorrection, parsedReceipt.photoList,
        );
        if (counterError) return counterError;
      }
      const eventId = `return:${rentalId}`;
      const inserted = await db.prepare(`insert into printer_rental_events (id, rental_id, action, actor_id, previous_ends_on)
        select ?, id, 'return', ?, ends_on from printer_rentals where id = ? and returned_at is null and kind in ('rent', 'sale')
        returning id`).bind(eventId, actor.id, rentalId).first();
      if (!inserted) return Response.json({ ok: true });
      await saveRentalReceipt(db, eventId, rentalId, active.serial, actor.id, parsedReceipt);
      return Response.json({ ok: true });
    }
    if (endsOn !== null && !dateKey(endsOn)) {
      return Response.json({ error: "Ingresa una fecha de finalización válida." }, { status: 400 });
    }
    if (previousEndsOn !== null && !dateKey(previousEndsOn)) {
      return Response.json({ error: "El vencimiento actual no coincide." }, { status: 400 });
    }
    const rental = await db.prepare(`select id, serial, starts_on, ends_on from printer_rentals
      where id = ? and returned_at is null and kind = 'rent'`)
      .bind(rentalId)
      .first<{ id: string; serial: string; starts_on: string; ends_on: string | null }>();
    if (!rental) return Response.json({ error: "No encontramos ese alquiler." }, { status: 404 });
    const renewRentalId = rentalId;
    const rentalSerial = rental.serial;
    const currentEnd = rental.ends_on;
    if (currentEnd !== previousEndsOn) {
      return Response.json({ error: "El alquiler cambió; cierra y vuelve a abrir el detalle." }, { status: 409 });
    }
    const today = bogotaDateKey();
    async function renewReceiptForInsert(): Promise<ParsedRentalReceipt | Response> {
      const withReport = body?.receiptMode === "with_report";
      const parsedReceipt = parseRentalReceiptBody(body, renewRentalId, { requirePhotos: withReport });
      if (parsedReceipt instanceof Response) return parsedReceipt;
      const counterCorrection = body?.counterCorrection === true;
      if (withReport) {
        if (parsedReceipt.bn === null) {
          return Response.json({ error: "Ingresa el contador B/N." }, { status: 400 });
        }
        if (parsedReceipt.color === null) {
          return Response.json({ error: "Ingresa el contador color." }, { status: 400 });
        }
        const counterError = await validateCounterRegression(
          db, rentalSerial, parsedReceipt.bn, parsedReceipt.color, counterCorrection, parsedReceipt.photoList,
        );
        if (counterError) return counterError;
      }
      return parsedReceipt;
    }
    if (endsOn === null) {
      if (currentEnd === null) return Response.json({ ok: true });
      const parsedReceipt = await renewReceiptForInsert();
      if (parsedReceipt instanceof Response) return parsedReceipt;
      const eventId = crypto.randomUUID();
      const inserted = await db.prepare(`insert into printer_rental_events (id, rental_id, action, actor_id, previous_ends_on, ends_on)
        values (?, ?, 'renew', ?, ?, null) returning id`)
        .bind(eventId, rentalId, actor.id, currentEnd).first<{ id: string }>();
      if (!inserted) return Response.json({ error: "No se pudo registrar la renovación." }, { status: 409 });
      await saveRentalReceipt(db, eventId, rentalId, rental.serial, actor.id, parsedReceipt);
      return Response.json({ ok: true });
    }
    if (currentEnd === endsOn) {
      if (currentEnd === null) return Response.json({ ok: true });
      const lastRenew = await db.prepare(`select ends_on from printer_rental_events
        where rental_id = ? and action = 'renew' order by created_at desc limit 1`)
        .bind(rentalId).first<{ ends_on: string | null }>();
      if (lastRenew && lastRenew.ends_on === endsOn) return Response.json({ ok: true });
      return Response.json({
        error: currentEnd < today
          ? `El alquiler está vencido; el nuevo fin debe ser al menos ${renewMinEndKey(currentEnd, today)}.`
          : "Elige un vencimiento posterior al actual.",
      }, { status: 409 });
    }
    const minEnd = renewMinEndKey(currentEnd, today);
    if (endsOn < minEnd || endsOn < rental.starts_on) {
      return Response.json({
        error: currentEnd && currentEnd < today
          ? `Si el alquiler está vencido, el nuevo fin debe ser al menos ${minEnd} (un mes desde hoy).`
          : `El nuevo vencimiento debe ser ${minEnd} o posterior.`,
      }, { status: 409 });
    }
    const parsedReceipt = await renewReceiptForInsert();
    if (parsedReceipt instanceof Response) return parsedReceipt;
    const eventId = crypto.randomUUID();
    const inserted = await db.prepare(`insert into printer_rental_events (id, rental_id, action, actor_id, previous_ends_on, ends_on)
      values (?, ?, 'renew', ?, ?, ?) returning id`)
      .bind(eventId, rentalId, actor.id, currentEnd, endsOn).first<{ id: string }>();
    if (!inserted) return Response.json({ error: "No se pudo registrar la renovación." }, { status: 409 });
    await saveRentalReceipt(db, eventId, rentalId, rental.serial, actor.id, parsedReceipt);
    return Response.json({ ok: true });
  }
  const { serial, companyId, locationId = null, endsOn = null, kind = "rent" } = body ?? {};
  const batchCheckout = action === "checkout";
  const rawSerials = batchCheckout ? body?.serials : [serial];
  const checkoutId = body?.checkoutId;
  if (kind !== "rent" && kind !== "sale") {
    return Response.json({ error: "Indica si la impresora es en renta o en compra." }, { status: 400 });
  }
  // La compra no pide fecha: queda el momento de la asignación (assigned_at) y la fecha de Bogotá como inicio.
  const startsOn = kind === "sale" ? bogotaDateKey() : body?.startsOn;
  const today = bogotaDateKey();
  if (!Array.isArray(rawSerials) || rawSerials.length === 0 || rawSerials.length > 100 ||
    rawSerials.some((value) => typeof value !== "string" || !value.trim() || value.length > 150) ||
    (batchCheckout && (typeof checkoutId !== "string" || !/^[a-f0-9-]{36}$/.test(checkoutId))) ||
    typeof companyId !== "string" || (locationId !== null && typeof locationId !== "string") ||
    !dateKey(startsOn) || (kind === "rent" && startsOn < today) ||
    (endsOn !== null && (!dateKey(endsOn) || endsOn < rentMinEndKey(startsOn))) ||
    (kind === "sale" && endsOn !== null)) {
    return Response.json({ error: "Verifica el cliente, la sede y las fechas." }, { status: 400 });
  }
  const serials = rawSerials.map((value: string) => value.trim().toUpperCase());
  if (new Set(serials).size !== serials.length) {
    return Response.json({ error: "Quita las series repetidas antes de guardar." }, { status: 400 });
  }
  const normalizedSerial = serials[0]!;
  const documentNumber = typeof body?.documentNumber === "string" ? body.documentNumber.trim() : "";
  const documentKey = typeof body?.documentKey === "string" ? body.documentKey : "";
  const document = /^checkout-documents\/[a-f0-9-]{36}\.pdf$/.test(documentKey) ? await env.MEDIA.head(documentKey) : null;
  if (!documentNumber || documentNumber.length > 100 || document?.httpMetadata?.contentType !== "application/pdf") {
    return Response.json({ error: "Ingresa el número y adjunta el PDF de la factura o contrato." }, { status: 400 });
  }
  if (batchCheckout && typeof checkoutId === "string") {
    const res = await savePrinterCheckout(env, {
      id: checkoutId, actorId: actor.id, companyId, locationId, kind, startsOn, endsOn,
      documentNumber, documentKey, serials,
    });
    if (res.status === 201) {
      await notifyPrinterAssignment(env, { companyId, kind, serials });
    }
    return res;
  }
  // El cliente no confirma nada: la asignación crea de una vez su equipo en Mis equipos.
  const rentalId = crypto.randomUUID();
  const now = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
  const [, , , created] = await db.batch<{ id: string }>([
    db.prepare(`insert into printer_rentals (id, serial, company_id, location_id, starts_on, ends_on, assigned_by, kind, document_number, document_key)
      select ?, u.serial, c.id, ?, ?, ?, ?, ?, ?, ?
      from catalog_inventory_units u
      join catalog_products p on p.id = u.product_id and p.category_id = 'impresoras'
      join equipment_models model on model.id = u.product_id
      join companies c on c.id = ?
      where u.serial = ? and u.in_stock = 1 and u.retired_at is null
        and (? is null or exists (select 1 from locations l where l.id = ? and l.company_id = c.id))
        and not exists (select 1 from printer_rentals where serial = u.serial and returned_at is null)
        and not exists (select 1 from equipment where upper(trim(serial)) = u.serial)`)
      .bind(rentalId, locationId, startsOn, endsOn, actor.id, kind, documentNumber, documentKey, companyId, normalizedSerial, locationId, locationId),
    db.prepare(`insert into equipment (id, company_id, location_id, model_id, serial, created_at)
      select r.id, r.company_id, r.location_id, u.product_id, u.serial, ${now}
      from printer_rentals r
      join catalog_inventory_units u on u.serial = r.serial
      where r.id = ? and r.equipment_id is null`).bind(rentalId),
    db.prepare(`update printer_rentals set equipment_id = id, linked_by = assigned_by, linked_at = assigned_at
      where id = ? and equipment_id is null and exists (select 1 from equipment where id = ?)`).bind(rentalId, rentalId),
    db.prepare("select id from printer_rentals where id = ? and equipment_id is not null").bind(rentalId),
  ]);
  const assignment = created?.results[0];
  if (assignment) {
    await notifyPrinterAssignment(env, { companyId, kind, serials: [normalizedSerial] });
    return Response.json(assignment, { status: 201 });
  }
  const previous = await db.prepare(`select r.id from printer_rentals r
    where r.serial = ? and r.returned_at is null and r.location_id is ? and r.company_id = ? and (r.kind = 'sale' or r.starts_on = ?)
      and r.ends_on is ? and r.assigned_by = ? and r.kind = ? and r.document_number = ? and r.document_key = ?`)
    .bind(normalizedSerial, locationId, companyId, startsOn, endsOn, actor.id, kind, documentNumber, documentKey).first();
  return previous ? Response.json(previous)
    : Response.json({ error: "La impresora no está disponible para asignar o la sede no pertenece al cliente." }, { status: 409 });
}
