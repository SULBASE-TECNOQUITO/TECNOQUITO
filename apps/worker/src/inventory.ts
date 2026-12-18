function code(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= 150 && !/[\x00-\x1f\x7f]/.test(trimmed) ? trimmed : null;
}

async function receivePrinters(request: Request, db: D1Database, actorId: string): Promise<Response> {
  const body = await request.json<Record<string, unknown>>().catch(() => null);
  const batchId = code(body?.id);
  const productId = code(body?.productId);
  const serials = Array.isArray(body?.serials) ? body.serials.map((value) => code(value)?.toUpperCase()) : [];
  if (!batchId || !/^[a-f0-9-]{36}$/.test(batchId) || !productId ||
      serials.length < 1 || serials.length > 100 || serials.some((serial) => !serial) ||
      new Set(serials).size !== serials.length) {
    return Response.json({ error: "El lote debe contener entre 1 y 100 seriales válidos y distintos." }, { status: 400 });
  }
  serials.sort();
  const model = await db.prepare("select id from catalog_products where id = ? and category_id = 'impresoras'")
    .bind(productId).first();
  if (!model) return Response.json({ error: "Selecciona un modelo de impresora válido." }, { status: 404 });

  const prefix = `recepcion:${batchId}:`;
  const input = JSON.stringify(serials);
  try {
    const inserted = await db.prepare(
      `insert into catalog_inventory_movements (id, product_id, actor_id, direction, quantity, serial)
       select ? || printf('%03d', item.key), ?, ?, 1, 1, item.value
       from json_each(?) item
       where not exists (select 1 from catalog_inventory_movements where id = ?)`,
    ).bind(prefix, productId, actorId, input, `${prefix}000`).run();
    if (inserted.meta.changes === 0) {
      const previous = await db.prepare(
        `select product_id, actor_id, serial from catalog_inventory_movements
         where id glob ? order by id`,
      ).bind(`${prefix}*`).all<{ product_id: string; actor_id: string; serial: string }>();
      if (previous.results.length !== serials.length ||
          previous.results.some((row, index) => row.product_id !== productId || row.actor_id !== actorId || row.serial !== serials[index])) {
        return Response.json({ error: "Esa recepción ya se aplicó con otros datos." }, { status: 409 });
      }
    }
  } catch (error) {
    if (!String(error).includes("inventory_serial_conflict")) throw error;
    const conflicts = await db.prepare(
      `select serial from catalog_inventory_units
       where serial in (select value from json_each(?)) and (product_id != ? or in_stock = 1
         or exists (select 1 from printer_rentals r where r.serial = catalog_inventory_units.serial and r.returned_at is null))
       order by serial`,
    ).bind(input, productId).all<{ serial: string }>();
    const conflictingSerials = conflicts.results.map((row) => row.serial).join(", ");
    return Response.json({
      error: conflictingSerials
        ? `Series que ya están en inventario, asignadas a un cliente o pertenecen a otro modelo: ${conflictingSerials}. Retíralas del resumen y vuelve a aplicar.`
        : "Hay series en conflicto. Revisa el lote y vuelve a aplicar.",
    }, { status: 409 });
  }
  return Response.json({ count: serials.length });
}

export async function handleInventory(request: Request, db: D1Database, actorId: string): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "POST" && url.searchParams.get("action") === "receive-printers") {
    return receivePrinters(request, db, actorId);
  }
  if (request.method === "GET") {
    if (url.searchParams.get("action") === "stock-serials") {
      const productId = code(url.searchParams.get("productId"));
      if (!productId) return Response.json({ error: "Selecciona un producto válido." }, { status: 400 });
      const { results } = await db.prepare(
        "select serial from catalog_inventory_units where product_id = ? and in_stock = 1 and retired_at is null order by serial",
      ).bind(productId).all<{ serial: string }>();
      return Response.json({ serials: results.map((unit) => unit.serial) });
    }
    const scanned = code(url.searchParams.get("code"));
    if (scanned) {
      const unit = url.searchParams.get("kind") === "serial" ? await db.prepare(
        "select serial, product_id, in_stock, retired_at from catalog_inventory_units where serial = ?",
      ).bind(scanned.toUpperCase()).first() : null;
      if (url.searchParams.get("kind") === "serial") {
        return Response.json({ product: unit ? { id: unit.product_id } : null, unit });
      }
      const product = await db.prepare(
        `select p.id, p.name from catalog_products p
         left join catalog_barcodes b on b.product_id = p.id and b.code = ?
         where b.code is not null or p.sku = ?
         order by b.code is not null desc limit 1`,
      ).bind(scanned, scanned.toUpperCase()).first();
      return Response.json({ product, unit });
    }
    const history = await db.prepare(
      `select m.id, p.name, m.direction, m.quantity, m.serial, m.created_at
       from catalog_inventory_movements m join catalog_products p on p.id = m.product_id
       order by m.created_at desc, m.rowid desc limit 30`,
    ).all();
    return Response.json({ items: history.results });
  }
  if (request.method !== "POST") return Response.json({ error: "Método no permitido" }, { status: 405 });

  const body = await request.json<Record<string, unknown>>().catch(() => null);
  const productId = code(body?.productId);
  const id = code(body?.id);
  const barcode = body?.barcode == null ? null : code(body.barcode);
  const serial = body?.serial == null ? null : code(body.serial)?.toUpperCase();
  const direction = body?.direction;
  const quantity = body?.quantity;
  if (!id || !productId || (direction !== 1 && direction !== -1) ||
      typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100_000 ||
      (body?.barcode != null && !barcode) || (body?.serial != null && !serial) || (serial && quantity !== 1)) {
    return Response.json({ error: "Revisa el producto, los códigos y la cantidad" }, { status: 400 });
  }

  const product = await db.prepare("select id from catalog_products where id = ?").bind(productId).first();
  if (!product) return Response.json({ error: "Producto no encontrado" }, { status: 404 });
  const previous = db.prepare(
    "select actor_id, product_id, direction, quantity, serial from catalog_inventory_movements where id = ?",
  ).bind(id);
  async function checkRetry() {
    const row = await previous.first();
    if (!row) return null;
    if (row.actor_id === actorId && row.product_id === productId && row.direction === direction &&
        row.quantity === quantity && row.serial === (serial ?? null)) return Response.json({ ok: true });
    return Response.json({ error: "El movimiento ya se registró con otros datos." }, { status: 409 });
  }
  const retry = await checkRetry();
  if (retry) return retry;

  const movement = db.prepare(
    `insert into catalog_inventory_movements (id, product_id, actor_id, direction, quantity, serial)
     select ?, ?, ?, ?, ?, ?
     where ? is null or exists (select 1 from catalog_barcodes where code = ? and product_id = ?)
     on conflict(id) do nothing`,
  ).bind(id, productId, actorId, direction, quantity, serial ?? null, barcode, barcode, productId);

  try {
    if (barcode) {
      const [_, result] = await db.batch([
        db.prepare(`insert into catalog_barcodes (code, product_id)
          select ?, ? where not exists (select 1 from catalog_products where sku = ? and id != ?)
            and not exists (select 1 from catalog_inventory_movements where id = ?)
          on conflict(code) do nothing`).bind(barcode, productId, barcode.toUpperCase(), productId, id),
        movement,
      ]);
      if (!result?.meta.changes) {
        return await checkRetry() ?? Response.json({ error: "El código ya pertenece a otro producto" }, { status: 409 });
      }
    } else {
      const result = await movement.run();
      if (!result.meta.changes) {
        return await checkRetry() ?? Response.json({ error: "No se pudo registrar el movimiento" }, { status: 409 });
      }
    }
  } catch (error) {
    const message = String(error);
    const reasons = {
      inventory_serial_required: "Las impresoras requieren un número de serie. Los demás productos se registran por cantidad.",
      inventory_serial_conflict: "El serial ya pertenece a otro producto o ya se encuentra en ese estado.",
      inventory_serial_missing: "Ese serial todavía no tiene una entrada registrada.",
      inventory_insufficient_stock: "No hay existencias suficientes para esta salida.",
    };
    const reason = Object.entries(reasons).find(([key]) => message.includes(key));
    if (!reason) throw error;
    return Response.json({ error: reason[1] }, { status: 409 });
  }
  return Response.json({ ok: true });
}
