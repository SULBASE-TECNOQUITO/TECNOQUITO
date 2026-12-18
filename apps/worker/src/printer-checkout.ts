const availableStock = `from catalog_inventory_units u
  join catalog_products p on p.id = u.product_id and p.category_id = 'impresoras'
  join equipment_models m on m.id = u.product_id
  where u.in_stock = 1 and u.retired_at is null
    and not exists (select 1 from printer_rentals r where r.serial = u.serial and r.returned_at is null)
    and not exists (select 1 from equipment e where upper(trim(e.serial)) = u.serial)`;

export async function checkoutStock(db: D1Database) {
  const { results } = await db.prepare(
    `select u.serial, m.name as model ${availableStock} order by m.name, u.serial`,
  ).all<{ serial: string; model: string }>();
  return Response.json({ items: results });
}

export async function checkoutDetail(db: D1Database, id: string) {
  const checkout = await db.prepare(
    `select p.id, p.kind, p.document_number, p.document_key, p.starts_on, p.ends_on,
       c.name as company_name, l.label as location_label
     from printer_checkouts p join companies c on c.id = p.company_id
     left join locations l on l.id = p.location_id where p.id = ?`,
  ).bind(id).first();
  if (!checkout) return Response.json({ error: "Egreso no encontrado." }, { status: 404 });
  const { results } = await db.prepare(
    `select r.serial, m.name as model from printer_rentals r
     join catalog_inventory_units u on u.serial = r.serial
     join equipment_models m on m.id = u.product_id where r.checkout_id = ? order by m.name, r.serial`,
  ).bind(id).all<CheckoutStockRow>();
  return Response.json({ checkout, items: results });
}

type CheckoutStockRow = { serial: string; model: string };

export async function savePrinterCheckout(env: Env, checkout: {
  id: string;
  actorId: string;
  companyId: string;
  locationId: string | null;
  kind: "rent" | "sale";
  startsOn: string;
  endsOn: string | null;
  documentNumber: string;
  documentKey: string;
  serials: string[];
}) {
  const db = env.DB;
  const { id, actorId, companyId, locationId, kind, startsOn, endsOn, documentNumber, documentKey, serials } = checkout;
  const requested = JSON.stringify(serials);
  // El lote de D1 es transaccional. La cabecera solo se inserta si el conjunto
  // completo sigue disponible. Las siguientes sentencias dependen de esa cabecera.
  const [inserted] = await db.batch([
    db.prepare(`insert into printer_checkouts (id, company_id, location_id, kind, starts_on, ends_on, document_number, document_key, actor_id)
      select ?, c.id, ?, ?, ?, ?, ?, ?, ? from companies c
      where c.id = ?
        and not exists (select 1 from printer_checkouts where id = ?)
        and (? is null or exists (select 1 from locations l where l.id = ? and l.company_id = c.id))
        and (select count(*) ${availableStock} and u.serial in (select value from json_each(?))) = ?`)
      .bind(id, locationId, kind, startsOn, endsOn, documentNumber, documentKey, actorId,
        companyId, id, locationId, locationId, requested, serials.length),
    db.prepare(`insert into printer_rentals (id, checkout_id, serial, company_id, location_id, kind, starts_on, ends_on,
        assigned_by, assigned_at, document_number, document_key)
      select lower(hex(randomblob(16))), c.id, s.value, c.company_id, c.location_id, c.kind, c.starts_on, c.ends_on,
        c.actor_id, c.created_at, c.document_number, c.document_key
      from printer_checkouts c cross join json_each(?) s
      where c.id = ? and changes() = 1`).bind(requested, id),
    db.prepare(`insert into equipment (id, company_id, location_id, model_id, serial, created_at)
      select r.id, r.company_id, r.location_id, u.product_id, r.serial, r.assigned_at
      from printer_rentals r join catalog_inventory_units u on u.serial = r.serial
      where r.checkout_id = ? and r.equipment_id is null and changes() > 0`).bind(id),
    db.prepare(`update printer_rentals set equipment_id = id, linked_by = assigned_by, linked_at = assigned_at
      where checkout_id = ? and equipment_id is null and changes() > 0`).bind(id),
  ]);
  if (inserted?.meta.changes) return Response.json({ id, count: serials.length }, { status: 201 });

  const existing = await db.prepare(`select c.id, c.actor_id, c.company_id, c.location_id, c.kind, c.starts_on, c.ends_on,
      c.document_key, c.document_number, r.serial
    from printer_checkouts c join printer_rentals r on r.checkout_id = c.id where c.id = ? order by r.serial`)
    .bind(id).all<{
      actor_id: string; company_id: string; location_id: string | null; kind: string; starts_on: string;
      ends_on: string | null; document_key: string; document_number: string; serial: string;
    }>();
  const header = existing.results[0];
  if (header) {
    const same = header.actor_id === actorId && header.company_id === companyId && header.location_id === locationId &&
      header.kind === kind && (kind === "sale" || header.starts_on === startsOn) && header.ends_on === endsOn &&
      header.document_key === documentKey && header.document_number === documentNumber &&
      existing.results.length === serials.length && existing.results.every((row) => serials.includes(row.serial));
    return same ? Response.json({ id, count: serials.length })
      : Response.json({ error: "Ese egreso ya fue registrado con otros datos." }, { status: 409 });
  }
  const { results } = await db.prepare(
    `select u.serial ${availableStock} and u.serial in (select value from json_each(?))`,
  ).bind(requested).all<{ serial: string }>();
  const available = new Set(results.map((row) => row.serial));
  const unavailable = serials.filter((serial) => !available.has(serial));
  return Response.json({
    error: unavailable.length ? `Series no disponibles: ${unavailable.join(", ")}.` : "Revisa que la sede pertenezca al cliente.",
  }, { status: 409 });
}
