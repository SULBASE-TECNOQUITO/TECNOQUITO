import { env } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { handleBusiness } from "../src/business";
import { applyMigrations } from "./apply-migrations";

const checkoutDocument = {
  documentNumber: "TEST-001",
  documentKey: "checkout-documents/00000000-0000-4000-8000-000000000001.pdf",
};

beforeAll(async () => {
  await applyMigrations();
  await env.MEDIA.put(checkoutDocument.documentKey, "%PDF-1.4", { httpMetadata: { contentType: "application/pdf" } });
});

const actor = { id: "inventory-supervisor", email: "office@example.com", role: "supervisor" as const };
const url = "http://example.com/v1/catalog/inventory";

function movement(input: Record<string, unknown>) {
  return handleBusiness(new Request(url, { method: "POST", body: JSON.stringify(input) }), env, actor);
}

function bogotaToday(): string {
  return new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
}

function addMonthsKey(dateKey: string, months: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const base = new Date(Date.UTC(y!, m! - 1, d!, 17, 0, 0));
  base.setUTCMonth(base.getUTCMonth() + months);
  return base.toISOString().slice(0, 10);
}

function addDaysKey(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const base = new Date(Date.UTC(y!, m! - 1, d!, 17, 0, 0));
  base.setUTCDate(base.getUTCDate() + delta);
  return base.toISOString().slice(0, 10);
}

it("assigns a rental that appears at once in the client equipment without a confirmation step", async () => {
  const serial = "RENTAL-SCAN-001";
  const model = "im-c3000";
  await env.DB.batch([
    env.DB.prepare("insert into companies (id, name, created_at) values ('rental-company', 'Cliente alquiler', '2026-12-15')"),
    env.DB.prepare("insert into geo_provinces (id, name) values ('rental-province', 'Provincia alquiler')"),
    env.DB.prepare("insert into geo_cantons (id, province_id, name) values ('rental-canton', 'rental-province', 'Cantón alquiler')"),
    env.DB.prepare(`insert into locations (id, company_id, label, address, province_id, canton_id, created_at)
      values ('rental-site', 'rental-company', 'Matriz', 'Quito', 'rental-province', 'rental-canton', '2026-12-15')`),
    env.DB.prepare(`insert into "user" (id, name, email, role, "createdAt", "updatedAt")
      values ('rental-client', 'Cliente', 'renter@example.com', 'client', current_timestamp, current_timestamp)`),
    env.DB.prepare("insert into company_users (company_id, user_id) values ('rental-company', 'rental-client')"),
  ]);
  expect((await movement({ id: "rent-receipt", productId: model, serial, quantity: 1, direction: 1 }))?.status).toBe(200);
  const call = (path: string, body: object, caller: Parameters<typeof handleBusiness>[2] = actor) => handleBusiness(
    new Request("http://example.com/v1/printer-rentals" + path, { method: "POST", body: JSON.stringify({ ...checkoutDocument, ...body }) }), env, caller,
  );
  const today = bogotaToday();
  const rental = { serial, companyId: "rental-company", locationId: null, startsOn: today };
  expect((await call("", { ...rental, documentKey: undefined }))?.status).toBe(400);
  expect((await call("", { ...rental, startsOn: "2020-01-01" }))?.status).toBe(400);
  expect((await call("", { ...rental, endsOn: addDaysKey(today, 10) }))?.status).toBe(400);
  const created = await call("", rental);
  expect(created?.status).toBe(201);
  const clientNotif = await env.DB.prepare(
    `select kind, title, body from notifications where user_id = 'rental-client' and kind = 'printer_assigned'`,
  ).first<{ kind: string; title: string; body: string }>();
  expect(clientNotif?.kind).toBe("printer_assigned");
  expect(clientNotif?.title).toContain("Impresora asignada");
  expect(clientNotif?.body).toContain(serial);
  const { id } = await created!.json<{ id: string }>();
  expect((await call("", rental))?.status).toBe(200);
  expect((await call("", { ...rental, endsOn: "2027-01-15" }))?.status).toBe(400);
  expect(await env.DB.prepare("select in_stock from catalog_inventory_units where serial = ?").bind(serial).first("in_stock")).toBe(0);
  const client = { id: "rental-client", email: "renter@example.com", role: "client" as const };
  const list = await handleBusiness(new Request("http://example.com/v1/equipment"), env, client);
  expect(await list?.json()).toMatchObject({ items: [expect.objectContaining({ serial, company_id: "rental-company", location_id: null })] });
  const history = await handleBusiness(new Request(`http://example.com/v1/equipment/${id}/history`), env, client);
  expect(await history?.json()).toMatchObject({ equipment: { id, location_id: null } });
  const pdf = await handleBusiness(new Request(`http://example.com/v1/media/object?key=${checkoutDocument.documentKey}`), env, client);
  expect(pdf?.status).toBe(403);
  const placed = await handleBusiness(new Request(`http://example.com/v1/equipment/${id}`, {
    method: "PUT", body: JSON.stringify({ locationId: "rental-site" }),
  }), env, client);
  expect(placed?.status).toBe(200);
  expect(await env.DB.prepare("select location_id from printer_rentals where id = ?").bind(id).first("location_id")).toBe("rental-site");
  expect(await env.DB.prepare("select count(*) as n from equipment where serial = ?").bind(serial).first("n")).toBe(1);
  const outsider = await handleBusiness(new Request("http://example.com/v1/equipment"), env, { id: "outsider", email: "other@example.com", role: "client" });
  expect(await outsider?.json()).toMatchObject({ items: [] });
  const inventory = await handleBusiness(new Request("http://example.com/v1/printer-rentals?productId=" + model), env, actor);
  expect(await inventory?.json()).toMatchObject({ items: expect.arrayContaining([expect.objectContaining({
    serial, ends_on: null, assigned_at: expect.any(String), linked_at: expect.any(String),
  })]) });
});

it("renews and returns a linked rental, restocking the printer and recording both in the history", async () => {
  const serial = "RENTAL-LIFECYCLE-001";
  const model = "im-c3000";
  await env.DB.batch([
    env.DB.prepare("insert into companies (id, name, created_at) values ('life-company', 'Cliente ciclo', '2026-12-15')"),
    env.DB.prepare("insert into geo_provinces (id, name) values ('life-province', 'Provincia ciclo')"),
    env.DB.prepare("insert into geo_cantons (id, province_id, name) values ('life-canton', 'life-province', 'Cantón ciclo')"),
    env.DB.prepare(`insert into locations (id, company_id, label, address, province_id, canton_id, created_at)
      values ('life-site', 'life-company', 'Matriz', 'Quito', 'life-province', 'life-canton', '2026-12-15')`),
    env.DB.prepare(`insert into "user" (id, name, email, role, "createdAt", "updatedAt")
      values ('life-client', 'Cliente ciclo', 'life@example.com', 'client', current_timestamp, current_timestamp)`),
    env.DB.prepare("insert into company_users (company_id, user_id) values ('life-company', 'life-client')"),
  ]);
  expect((await movement({ id: "life-receipt", productId: model, serial, quantity: 1, direction: 1 }))?.status).toBe(200);
  const call = (path: string, body: object, caller: Parameters<typeof handleBusiness>[2] = actor) => handleBusiness(
    new Request("http://example.com/v1/printer-rentals" + path, { method: "POST", body: JSON.stringify({ ...checkoutDocument, ...body }) }), env, caller,
  );
  const today = bogotaToday();
  const firstEnd = addMonthsKey(today, 1);
  const secondEnd = addMonthsKey(today, 2);
  const created = await call("", { serial, companyId: "life-company", locationId: "life-site", startsOn: today, endsOn: firstEnd });
  expect(created?.status).toBe(201);
  const { id: rentalId } = await created!.json<{ id: string }>();
  const client = { id: "life-client", email: "life@example.com", role: "client" as const };

  const act = (body: object) => call("?action=" + (body as { action: string }).action, body);
  const returnAct = (id: string, extra: Record<string, unknown> = {}) => act({
    action: "return",
    rentalId: id,
    receiptMode: "with_report",
    photos: [`returns/${id}/receipt-test.jpg`],
    counterBn: 3000,
    counterColor: 950,
    observations: "Recepción de prueba",
    ...extra,
  });
  expect((await act({ action: "renew", rentalId, previousEndsOn: firstEnd, endsOn: firstEnd }))?.status).toBe(409);
  expect((await act({
    action: "renew",
    rentalId,
    previousEndsOn: firstEnd,
    endsOn: secondEnd,
    receiptMode: "with_report",
    counterBn: 2500,
    counterColor: 900,
    observations: "Renovación con lectura",
    photos: [`returns/${rentalId}/renew-test.jpg`],
  }))?.status).toBe(200);
  expect((await act({
    action: "renew",
    rentalId,
    previousEndsOn: secondEnd,
    endsOn: secondEnd,
    receiptMode: "without_report",
  }))?.status).toBe(200);
  expect(await env.DB.prepare("select ends_on from printer_rentals where id = ?").bind(rentalId).first("ends_on")).toBe(secondEnd);
  expect(await env.DB.prepare("select count(*) as n from printer_rental_events where rental_id = ?").bind(rentalId).first("n")).toBe(1);
  expect(await env.DB.prepare("select counter_bn, observations from printer_rental_receipts where rental_id = ? and counter_bn = 2500")
    .bind(rentalId).first()).toMatchObject({ counter_bn: 2500, observations: "Renovación con lectura" });
  expect((await call("?action=renew", { action: "renew", rentalId, previousEndsOn: secondEnd, endsOn: addMonthsKey(today, 3) }, client))?.status).toBe(403);

  expect((await returnAct(rentalId))?.status).toBe(200);
  expect((await returnAct(rentalId))?.status).toBe(200);
  expect(await env.DB.prepare("select in_stock from catalog_inventory_units where serial = ?").bind(serial).first("in_stock")).toBe(1);
  expect(await env.DB.prepare("select count(*) as n from printer_rental_events where rental_id = ? and action = 'return'")
    .bind(rentalId).first("n")).toBe(1);
  expect((await act({ action: "renew", rentalId, previousEndsOn: secondEnd, endsOn: addMonthsKey(today, 3) }))?.status).toBe(404);

  const history = await handleBusiness(new Request("http://example.com/v1/printer-rentals?action=history&serial=" + serial), env, actor);
  expect(await history?.json()).toMatchObject({ items: [
    expect.objectContaining({ action: "return", previous_ends_on: secondEnd }),
    expect.objectContaining({ action: "renew", previous_ends_on: firstEnd, ends_on: secondEnd }),
    expect.objectContaining({ action: "assign", starts_on: today }),
  ] });
  const machine = await handleBusiness(new Request("http://example.com/v1/printer-rentals?action=machine-history&serial=" + serial), env, actor);
  const machineItems = (await machine?.json() as { items: { kind: string }[] }).items;
  expect(machineItems.some((row) => row.kind === "stock_in")).toBe(true);
  expect(machineItems.some((row) => row.kind === "assign")).toBe(true);
  expect(machineItems.some((row) => row.kind === "renew" && row.counter_bn === 2500)).toBe(true);
  expect(machineItems.some((row) => row.kind === "return")).toBe(true);
  expect((await call("", { serial, companyId: "life-company", locationId: "life-site", startsOn: today }))?.status).toBe(201);
});

it("renews an expired rental from today and can remove the end date", async () => {
  const serial = "RENTAL-EXPIRED-001";
  const model = "im-c3000";
  await env.DB.batch([
    env.DB.prepare("insert into companies (id, name, created_at) values ('exp-company', 'Cliente vencido', '2026-12-15')"),
    env.DB.prepare("insert into geo_provinces (id, name) values ('exp-province', 'Provincia vencido')"),
    env.DB.prepare("insert into geo_cantons (id, province_id, name) values ('exp-canton', 'exp-province', 'Cantón vencido')"),
    env.DB.prepare(`insert into locations (id, company_id, label, address, province_id, canton_id, created_at)
      values ('exp-site', 'exp-company', 'Matriz', 'Quito', 'exp-province', 'exp-canton', '2026-12-15')`),
  ]);
  expect((await movement({ id: "exp-receipt", productId: model, serial, quantity: 1, direction: 1 }))?.status).toBe(200);
  const call = (path: string, body: object) => handleBusiness(
    new Request("http://example.com/v1/printer-rentals" + path, { method: "POST", body: JSON.stringify({ ...checkoutDocument, ...body }) }), env, actor,
  );
  const today = bogotaToday();
  const expiredEnd = addDaysKey(today, -5);
  const fromToday = addMonthsKey(today, 1);
  const created = await call("", {
    serial, companyId: "exp-company", locationId: "exp-site", startsOn: today, endsOn: addMonthsKey(today, 1),
  });
  expect(created?.status).toBe(201);
  const { id: rentalId } = await created!.json<{ id: string }>();
  await env.DB.prepare("update printer_rentals set starts_on = ?, ends_on = ? where id = ?")
    .bind(addMonthsKey(today, -3), expiredEnd, rentalId).run();
  const act = (body: object) => call("?action=" + (body as { action: string }).action, body);
  expect((await act({ action: "renew", rentalId, previousEndsOn: expiredEnd, endsOn: expiredEnd }))?.status).toBe(409);
  expect((await act({
    action: "renew", rentalId, previousEndsOn: expiredEnd, endsOn: fromToday, receiptMode: "without_report",
  }))?.status).toBe(200);
  expect(await env.DB.prepare("select ends_on from printer_rentals where id = ?").bind(rentalId).first("ends_on")).toBe(fromToday);
  expect((await act({
    action: "renew", rentalId, previousEndsOn: fromToday, endsOn: null, receiptMode: "without_report",
  }))?.status).toBe(200);
  expect(await env.DB.prepare("select ends_on from printer_rentals where id = ?").bind(rentalId).first("ends_on")).toBeNull();
});

it("assigns a purchased printer without end date; it can be returned but not renewed", async () => {
  const serial = "SALE-001";
  const model = "im-c3000";
  await env.DB.batch([
    env.DB.prepare("insert into companies (id, name, created_at) values ('sale-company', 'Cliente compra', '2026-12-15')"),
    env.DB.prepare("insert into geo_provinces (id, name) values ('sale-province', 'Provincia compra')"),
    env.DB.prepare("insert into geo_cantons (id, province_id, name) values ('sale-canton', 'sale-province', 'Cantón compra')"),
    env.DB.prepare(`insert into locations (id, company_id, label, address, province_id, canton_id, created_at)
      values ('sale-site', 'sale-company', 'Matriz', 'Quito', 'sale-province', 'sale-canton', '2026-12-15')`),
  ]);
  expect((await movement({ id: "sale-receipt", productId: model, serial, quantity: 1, direction: 1 }))?.status).toBe(200);
  const call = (path: string, body: object) => handleBusiness(
    new Request("http://example.com/v1/printer-rentals" + path, { method: "POST", body: JSON.stringify({ ...checkoutDocument, ...body }) }), env, actor,
  );
  const sale = { serial, companyId: "sale-company", locationId: "sale-site", kind: "sale" };
  expect((await call("", { ...sale, kind: "gift" }))?.status).toBe(400);
  expect((await call("", { ...sale, endsOn: "2027-12-15" }))?.status).toBe(400);
  const created = await call("", sale);
  expect(created?.status).toBe(201);
  expect((await call("", sale))?.status).toBe(200);
  const { id: rentalId } = await created!.json<{ id: string }>();
  // La compra no recibe fecha: queda el momento de la asignación y la fecha de Bogotá como inicio.
  expect(await env.DB.prepare("select kind, ends_on, starts_on, assigned_at from printer_rentals where id = ?").bind(rentalId).first())
    .toEqual({
      kind: "sale", ends_on: null,
      starts_on: new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10),
      assigned_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });
  expect(await env.DB.prepare("select count(*) as n from equipment where serial = ?").bind(serial).first("n")).toBe(1);
  expect((await call("?action=return", {
    action: "return",
    rentalId,
    receiptMode: "with_report",
    photos: [`returns/${rentalId}/sale-return.jpg`],
    counterBn: 1200,
    counterColor: 400,
  }))?.status).toBe(200);
  expect(await env.DB.prepare("select returned_at from printer_rentals where id = ?").bind(rentalId).first("returned_at"))
    .toEqual(expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/));
  expect(await env.DB.prepare("select in_stock from catalog_inventory_units where serial = ?").bind(serial).first("in_stock")).toBe(1);
  expect(await env.DB.prepare("select archived_serial from equipment where archived_serial = ?").bind(serial).first("archived_serial")).toBe(serial);
  expect((await call("?action=return", {
    action: "return",
    rentalId,
    receiptMode: "without_report",
  }))?.status).toBe(200);
  expect((await call("?action=renew", { action: "renew", rentalId, previousEndsOn: null, endsOn: "2027-12-15" }))?.status).toBe(404);
  const inventory = await handleBusiness(new Request("http://example.com/v1/printer-rentals?productId=" + model), env, actor);
  expect(await inventory?.json()).toMatchObject({
    items: expect.arrayContaining([expect.objectContaining({ serial, in_stock: 1 })]),
  });

  // Una serie del inventario no se registra a mano como equipo del cliente, ni en stock ni asignada.
  expect((await movement({ id: "sale-exit-1", productId: model, serial, quantity: 1, direction: -1 }))?.status).toBe(200);
  expect((await movement({ id: "sale-receipt-2", productId: model, serial: "SALE-002", quantity: 1, direction: 1 }))?.status).toBe(200);
  for (const manual of ["sale-002", serial]) {
    const rejected = await handleBusiness(new Request("http://example.com/v1/companies/sale-company/equipment", {
      method: "POST", body: JSON.stringify({ locationId: "sale-site", modelId: model, serial: manual }),
    }), env, actor);
    expect(rejected?.status).toBe(409);
  }
  const stockSerials = await handleBusiness(
    new Request("http://example.com/v1/catalog/inventory?action=stock-serials&productId=" + model), env, actor);
  expect(await stockSerials?.json()).toMatchObject({ serials: expect.arrayContaining(["SALE-002"]) });
  // Deja el balance en cero para la prueba de productos sin stock.
  expect((await movement({ id: "sale-exit-2", productId: model, serial: "SALE-002", quantity: 1, direction: -1 }))?.status).toBe(200);
});

it("starts seeded catalog products without stock", async () => {
  const balance = await env.DB.prepare(
    "select count(*) as quantity from catalog_products where stock_qty is not null or in_stock != 0",
  ).first<number>("quantity");
  expect(balance).toBe(0);
});

it("links the factory code and applies product stock exactly once", async () => {
  const product = await env.DB.prepare(
    "select id, coalesce(stock_qty, 0) as stock from catalog_products where category_id != 'impresoras' limit 1",
  ).first<{ id: string; stock: number }>();
  const entry = { id: "inventory-entry", productId: product!.id, barcode: "0012345678905", quantity: 3, direction: 1 };
  expect((await movement(entry))?.status).toBe(200);
  expect((await movement(entry))?.status).toBe(200);
  const found = await handleBusiness(new Request(url + "?code=0012345678905"), env, actor);
  expect(await found?.json()).toMatchObject({ product: { id: product!.id } });
  expect((await movement({ ...entry, id: "too-many", quantity: product!.stock + 4, direction: -1 }))?.status).toBe(409);
  expect(await env.DB.prepare("select stock_qty from catalog_products where id = ?").bind(product!.id).first())
    .toMatchObject({ stock_qty: product!.stock + 3 });
});

it("requires a unique printer serial and records entry and exit in the history", async () => {
  const entry = { id: "printer-entry", productId: "im-c3000", serial: "mi-serie-123", quantity: 1, direction: 1 };
  expect((await movement({ ...entry, serial: null }))?.status).toBe(409);
  expect((await movement(entry))?.status).toBe(200);
  const stockUrl = url + "?action=stock-serials&productId=" + entry.productId;
  const inStock = await handleBusiness(new Request(stockUrl), env, actor);
  expect(await inStock?.json()).toMatchObject({ serials: expect.arrayContaining(["MI-SERIE-123"]) });
  expect((await movement({ ...entry, id: "duplicate-printer" }))?.status).toBe(409);
  expect((await movement({ ...entry, id: "printer-exit", direction: -1 }))?.status).toBe(200);
  const afterExit = await handleBusiness(new Request(stockUrl), env, actor);
  expect((await afterExit?.json()) as { serials: string[] }).not.toMatchObject({ serials: expect.arrayContaining(["MI-SERIE-123"]) });
  const found = await handleBusiness(new Request(url + "?code=MI-SERIE-123&kind=serial"), env, actor);
  expect(await found?.json()).toMatchObject({ unit: { in_stock: 0, product_id: entry.productId } });
  const history = await handleBusiness(new Request(url), env, actor);
  expect(await history?.json()).toMatchObject({
    items: expect.arrayContaining([
      expect.objectContaining({ serial: "MI-SERIE-123", direction: 1 }),
      expect.objectContaining({ serial: "MI-SERIE-123", direction: -1 }),
    ]),
  });
});

it("applies a printer receipt once and rolls back the whole lot if one serial conflicts", async () => {
  const productId = "im-c3000";
  const receive = (id: string, serials: string[]) => handleBusiness(
    new Request(url + "?action=receive-printers", {
      method: "POST", body: JSON.stringify({ id, productId, serials }),
    }),
    env, actor,
  );
  const original = "00000000-0000-4000-8000-000000000001";
  const conflict = "00000000-0000-4000-8000-000000000002";
  const stock = () => env.DB.prepare("select coalesce(stock_qty, 0) as quantity from catalog_products where id = ?")
    .bind(productId).first<number>("quantity");
  const initial = (await stock())!;
  const first = await receive(original, ["zzz-batch", "bbb-batch"]);
  expect(first?.status).toBe(200);
  expect(await first?.json()).toEqual({ count: 2 });
  expect((await receive(original, ["bbb-batch", "zzz-batch"]))?.status).toBe(200);
  expect(await stock()).toBe(initial + 2);
  const rejected = await receive(conflict, ["aaa-batch", "zzz-batch"]);
  expect(rejected?.status).toBe(409);
  expect(await rejected?.json()).toMatchObject({ error: expect.stringContaining("ZZZ-BATCH") });
  expect(await stock()).toBe(initial + 2);
  expect(await env.DB.prepare("select serial from catalog_inventory_units where serial = 'AAA-BATCH'").first()).toBeNull();
});

it("operational retire keeps the serial, clears stock, and blocks checkout", async () => {
  const serial = "RETIRE-WAREHOUSE-1";
  const model = "im-c3000";
  expect((await movement({ id: "retire-entry", productId: model, serial, quantity: 1, direction: 1 }))?.status).toBe(200);
  const retireId = "00000000-0000-4000-8000-0000000000a1";
  await env.MEDIA.put(`retirements/${retireId}/evidence.jpg`, "bytes", { httpMetadata: { contentType: "image/jpeg" } });
  const retire = await handleBusiness(new Request("http://example.com/v1/printer-rentals?action=operational-retire", {
    method: "POST",
    body: JSON.stringify({
      retireId,
      serial,
      reasonCode: "danio_fisico",
      observations: "Placa quemada",
      photos: [`retirements/${retireId}/evidence.jpg`],
    }),
  }), env, actor);
  expect(retire?.status).toBe(200);
  expect(await env.DB.prepare("select in_stock, retired_at from catalog_inventory_units where serial = ?").bind(serial).first())
    .toMatchObject({ in_stock: 0, retired_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) });
  const stock = await handleBusiness(new Request("http://example.com/v1/printer-rentals?action=checkout-stock"), env, actor);
  const items = (await stock?.json() as { items: { serial: string }[] }).items;
  expect(items.some((row) => row.serial === serial)).toBe(false);
});

it("registers one documented checkout across models and rejects unavailable stock atomically", async () => {
  await env.DB.prepare("insert into companies (id, name, created_at) values ('batch-company', 'Cliente egreso', current_timestamp)").run();
  const units = [
    { serial: "BATCH-01", productId: "im-c3000" },
    { serial: "BATCH-02", productId: "im-c2500" },
    { serial: "BATCH-03", productId: "im-c2500" },
  ];
  for (const unit of units) {
    expect((await movement({ id: unit.serial, ...unit, quantity: 1, direction: 1 }))?.status).toBe(200);
  }
  const call = (body: object) => handleBusiness(new Request("http://example.com/v1/printer-rentals?action=checkout", {
    method: "POST", body: JSON.stringify(body),
  }), env, actor);
  const checkout = {
    ...checkoutDocument, checkoutId: crypto.randomUUID(), serials: ["BATCH-01", "BATCH-02"],
    companyId: "batch-company", locationId: null, kind: "sale",
  };
  expect((await call(checkout))?.status).toBe(201);
  expect((await call(checkout))?.status).toBe(200);
  const rows = await env.DB.prepare(`select r.serial, r.document_key, e.location_id, e.model_id
    from printer_rentals r join equipment e on e.id = r.equipment_id where r.checkout_id = ? order by r.serial`)
    .bind(checkout.checkoutId).all();
  expect(rows.results).toEqual([
    { serial: "BATCH-01", document_key: checkout.documentKey, location_id: null, model_id: "im-c3000" },
    { serial: "BATCH-02", document_key: checkout.documentKey, location_id: null, model_id: "im-c2500" },
  ]);
  const rejectedId = crypto.randomUUID();
  const rejected = await call({ ...checkout, checkoutId: rejectedId, serials: ["BATCH-03", "BATCH-02"] });
  expect(rejected?.status).toBe(409);
  expect(await rejected?.json()).toMatchObject({ error: expect.stringContaining("BATCH-02") });
  expect(await env.DB.prepare("select id from printer_checkouts where id = ?").bind(rejectedId).first()).toBeNull();
  expect(await env.DB.prepare("select in_stock from catalog_inventory_units where serial = 'BATCH-03'").first("in_stock")).toBe(1);
  expect(await env.DB.prepare("select id from equipment where serial = 'BATCH-03'").first()).toBeNull();
});

it("imports printers from excel packing list with optional supplier metadata", async () => {
  const batchId = crypto.randomUUID();
  const imported = await handleBusiness(
    new Request("http://example.com/v1/catalog/inventory?action=import-printers", {
      method: "POST",
      body: JSON.stringify({
        id: batchId,
        items: [
          {
            productId: "im-c2500",
            serial: "XLS-IMP-001",
            initialMeter: 43625,
            year: 2019,
            madeIn: "THAILAND",
            features: { printer: true, fax: false, scanner: true, duplex: true, finisher: true, radf: true },
          },
          {
            productId: "im-c3000",
            serial: "xls-imp-002",
            initialMeter: 81674,
            year: 2022,
            madeIn: "JAPAN",
          },
        ],
      }),
    }),
    env,
    actor,
  );
  expect(imported?.status).toBe(200);
  expect(await imported?.json()).toEqual({ count: 2 });

  // Reintento idempotente
  const retry = await handleBusiness(
    new Request("http://example.com/v1/catalog/inventory?action=import-printers", {
      method: "POST",
      body: JSON.stringify({
        id: batchId,
        items: [{ productId: "im-c2500", serial: "XLS-IMP-001" }],
      }),
    }),
    env,
    actor,
  );
  expect(retry?.status).toBe(200);

  const check = await handleBusiness(
    new Request("http://example.com/v1/catalog/inventory?action=check-serials", {
      method: "POST",
      body: JSON.stringify({ serials: ["XLS-IMP-001", "XLS-NO-EXISTE"] }),
    }),
    env,
    actor,
  );
  expect(check?.status).toBe(200);
  expect(await check?.json()).toEqual({
    existing: [{ serial: "XLS-IMP-001", productId: "im-c2500", inStock: true, retiredAt: null }],
  });

  const saved = await env.DB.prepare(
    `select serial, product_id, in_stock, initial_meter, manufacture_year, made_in, features_json
     from catalog_inventory_units where serial = 'XLS-IMP-001'`,
  ).first<{
    serial: string;
    product_id: string;
    in_stock: number;
    initial_meter: number;
    manufacture_year: number;
    made_in: string;
    features_json: string;
  }>();
  expect(saved).toMatchObject({
    serial: "XLS-IMP-001",
    product_id: "im-c2500",
    in_stock: 1,
    initial_meter: 43625,
    manufacture_year: 2019,
    made_in: "THAILAND",
  });
  expect(JSON.parse(saved!.features_json)).toEqual({
    printer: true,
    fax: false,
    scanner: true,
    duplex: true,
    finisher: true,
    radf: true,
  });

  // Otro lote con serie ya existente debe responder 409
  const dup = await handleBusiness(
    new Request("http://example.com/v1/catalog/inventory?action=import-printers", {
      method: "POST",
      body: JSON.stringify({
        id: crypto.randomUUID(),
        items: [{ productId: "im-c2500", serial: "XLS-IMP-001" }],
      }),
    }),
    env,
    actor,
  );
  expect(dup?.status).toBe(409);
  expect(await dup?.json()).toMatchObject({ error: expect.stringContaining("XLS-IMP-001") });
});
