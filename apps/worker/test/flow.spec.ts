import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { expoMessages } from "../src/push";
import { applyMigrations } from "./apply-migrations";

const origin = "http://example.com";

function headers(extra?: HeadersInit): Headers {
  return new Headers({ origin, "content-type": "application/json", ...Object.fromEntries(new Headers(extra).entries()) });
}

beforeAll(applyMigrations);

async function supervisorCookie(): Promise<string> {
  const setup = await exports.default.fetch(
    new Request(`${origin}/v1/setup`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ email: "oficina@example.com", name: "Oficina", password: "ClaveSegura1!" }),
    }),
  );
  expect([201, 409]).toContain(setup.status);
  const signed = await exports.default.fetch(
    new Request(`${origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ email: "oficina@example.com", password: "ClaveSegura1!" }),
    }),
  );
  expect(signed.status).toBe(200);
  return signed.headers.get("set-cookie") ?? "";
}

describe("flujo de negocio", () => {
  it("siembra el catálogo y publica una ruta", async () => {
    const cookie = await supervisorCookie();
    const models = await exports.default.fetch(new Request(`${origin}/v1/models`, { headers: headers({ cookie }) }));
    expect(models.status).toBe(200);
    const listed = (await models.json()) as { models: unknown[] };
    expect(listed.models.length).toBeGreaterThan(10);

    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(`insert into companies (id, name, created_at) values ('c1', 'Acme', ?)`).bind(now),
      env.DB.prepare(
        `insert into locations (id, company_id, label, address, province_id, canton_id, latitude, longitude, created_at)
         values ('l1', 'c1', 'Norte', 'Av 1', 'pichincha', 'quito', -0.18, -78.48, ?)`,
      ).bind(now),
      env.DB.prepare(
        `insert into equipment (id, company_id, location_id, model_id, serial, created_at) values ('e1', 'c1', 'l1', 'im-c300', 'SN9', ?)`,
      ).bind(now),
    ]);

    const created = await exports.default.fetch(
      new Request(`${origin}/v1/tickets`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ companyId: "c1", locationId: "l1", equipmentId: "e1", type: "corrective" }),
      }),
    );
    expect(created.status).toBe(201);
    const ticket = (await created.json()) as { id: string };

    const moved = await exports.default.fetch(
      new Request(`${origin}/v1/tickets/${ticket.id}/transition`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ to: "scheduled" }),
      }),
    );
    expect(moved.status).toBe(200);

    const skipped = await exports.default.fetch(
      new Request(`${origin}/v1/tickets/${ticket.id}/transition`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ to: "completed" }),
      }),
    );
    expect(skipped.status).toBe(409);

    await env.DB.prepare(`update tickets set visit_status = 'requested' where id = ?`).bind(ticket.id).run();
    const clustered = await exports.default.fetch(
      new Request(`${origin}/v1/routes/cluster`, { method: "POST", headers: headers({ cookie }) }),
    );
    expect(clustered.status).toBe(200);
    const groups = (await clustered.json()) as { groups: unknown[] };
    const published = await exports.default.fetch(
      new Request(`${origin}/v1/routes/publish`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ date: "2026-12-08", groups: groups.groups }),
      }),
    );
    expect(published.status).toBe(200);
  });

  it("sube y lee un objeto privado", async () => {
    const cookie = await supervisorCookie();
    const presigned = await exports.default.fetch(
      new Request(`${origin}/v1/media/presign`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ key: "models/im-c300/photo.jpg", contentType: "image/jpeg" }),
      }),
    );
    expect(presigned.status).toBe(200);
    const upload = (await presigned.json()) as { uploadUrl: string };
    const put = await exports.default.fetch(
      new Request(upload.uploadUrl, { method: "PUT", body: new Uint8Array([1, 2, 3]) }),
    );
    expect(put.status).toBe(201);
    const read = await exports.default.fetch(
      new Request(`${origin}/v1/media/object?key=${encodeURIComponent("models/im-c300/photo.jpg")}`, {
        headers: headers({ cookie }),
      }),
    );
    expect(read.status).toBe(200);
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("guarda el reset en la cola de correo y el token de push", async () => {
    const cookie = await supervisorCookie();
    const reset = await exports.default.fetch(
      new Request(`${origin}/api/auth/request-password-reset`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ email: "oficina@example.com", redirectTo: `${origin}/reset` }),
      }),
    );
    expect(reset.status).toBe(200);
    const mail = await env.DB.prepare(`select subject from outbox`).all<{ subject: string }>();
    expect(mail.results.some((row) => row.subject.includes("contraseña"))).toBe(true);

    const saved = await exports.default.fetch(
      new Request(`${origin}/v1/push/tokens`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ token: "ExponentPushToken[abc]", platform: "android" }),
      }),
    );
    expect(saved.status).toBe(201);
    expect(expoMessages(["ExponentPushToken[abc]"], "Hola", "Cuerpo")).toEqual([
      { to: "ExponentPushToken[abc]", title: "Hola", body: "Cuerpo", sound: "default" },
    ]);
  });

  it("permite leer y actualizar el perfil propio", async () => {
    const cookie = await supervisorCookie();
    const me = await exports.default.fetch(new Request(`${origin}/v1/me`, { headers: headers({ cookie }) }));
    expect(me.status).toBe(200);
    const profile = (await me.json()) as { id: string; name: string; phone: string | null; notificationsEnabled: boolean };
    expect(profile.name).toBeTruthy();

    const updated = await exports.default.fetch(
      new Request(`${origin}/v1/me`, {
        method: "PUT",
        headers: headers({ cookie }),
        body: JSON.stringify({ name: "Oficina Actualizada", phone: "0999999999" }),
      }),
    );
    expect(updated.status).toBe(200);
    const next = (await updated.json()) as { name: string; phone: string };
    expect(next.name).toBe("Oficina Actualizada");
    expect(next.phone).toBe("0999999999");

    const weakPassword = await exports.default.fetch(
      new Request(`${origin}/v1/me/password`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ currentPassword: "ClaveSegura1!", newPassword: "clave-nueva1" }),
      }),
    );
    expect(weakPassword.status).toBe(400);

    const password = await exports.default.fetch(
      new Request(`${origin}/v1/me/password`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ currentPassword: "ClaveSegura1!", newPassword: "ClaveNueva1!" }),
      }),
    );
    expect(password.status).toBe(200);

    const back = await exports.default.fetch(
      new Request(`${origin}/v1/me/password`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ currentPassword: "ClaveNueva1!", newPassword: "ClaveSegura1!" }),
      }),
    );
    expect(back.status).toBe(200);

    const notify = await exports.default.fetch(
      new Request(`${origin}/v1/me/notifications`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ enabled: true, token: "pref:office-test", platform: "web" }),
      }),
    );
    expect(notify.status).toBe(200);
    const notifyBody = (await notify.json()) as { notificationsEnabled: boolean };
    expect(notifyBody.notificationsEnabled).toBe(true);

    const off = await exports.default.fetch(
      new Request(`${origin}/v1/me/notifications`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ enabled: false }),
      }),
    );
    expect(off.status).toBe(200);
  });

  it("el supervisor gestiona categorías y productos del catálogo", async () => {
    const cookie = await supervisorCookie();
    const categories = await exports.default.fetch(
      new Request(`${origin}/v1/catalog/categories`, { headers: headers({ cookie }) }),
    );
    expect(categories.status).toBe(200);
    const listed = (await categories.json()) as { items: { id: string; protected: number }[] };
    expect(listed.items.some((row) => row.id === "impresoras" && row.protected === 1)).toBe(true);
    expect(listed.items.some((row) => row.id === "toners" && row.protected === 1)).toBe(true);

    const custom = await exports.default.fetch(
      new Request(`${origin}/v1/catalog/categories`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ name: "Repuestos" }),
      }),
    );
    expect(custom.status).toBe(201);

    const blocked = await exports.default.fetch(
      new Request(`${origin}/v1/catalog/categories/impresoras`, {
        method: "DELETE",
        headers: headers({ cookie }),
      }),
    );
    expect(blocked.status).toBe(409);

    const ricoh = await exports.default.fetch(
      new Request(`${origin}/v1/catalog/brands/ricoh`, {
        method: "DELETE",
        headers: headers({ cookie }),
      }),
    );
    expect(ricoh.status).toBe(409);

    const created = await exports.default.fetch(
      new Request(`${origin}/v1/catalog/products`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({
          sku: "IM-C9999",
          name: "Ricoh IM C9999",
          categoryId: "impresoras",
          brandId: "ricoh",
          seriesId: "IM_C",
          ppm: 30,
          maxFormatId: "a3",
          unitCost: 900,
          salePrice: 1200,
          stockQty: 2,
          inStock: true,
        }),
      }),
    );
    expect(created.status).toBe(201);
    const body = (await created.json()) as { id: string; sku: string; name: string };
    expect(body.sku).toBe("IM-C9999");
    expect(body.name).toBe("Ricoh IM C9999");
    const stock = () => env.DB.prepare("select stock_qty, in_stock from catalog_products where id = ?")
      .bind(body.id).first();
    expect(await stock()).toMatchObject({ stock_qty: null, in_stock: 0 });

    const receipt = await exports.default.fetch(
      new Request(`${origin}/v1/catalog/inventory`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({
          id: "catalog-edit-stock-receipt",
          productId: body.id,
          serial: "EDIT-STOCK-001",
          quantity: 1,
          direction: 1,
        }),
      }),
    );
    expect(receipt.status).toBe(200);

    const updated = await exports.default.fetch(
      new Request(`${origin}/v1/catalog/products/${body.id}`, {
        method: "PUT",
        headers: headers({ cookie }),
        body: JSON.stringify({
          sku: "IM-C9999",
          name: "Ricoh IM C9999 Edit",
          categoryId: "impresoras",
          brandId: "ricoh",
          seriesId: "IM_C",
          ppm: 35,
          maxFormatId: "a3",
          salePrice: 1300,
          stockQty: null,
          inStock: false,
        }),
      }),
    );
    expect(updated.status).toBe(200);

    const products = await exports.default.fetch(
      new Request(`${origin}/v1/catalog/products`, { headers: headers({ cookie }) }),
    );
    expect(products.status).toBe(200);
    const rows = (await products.json()) as {
      products: { sku: string; name: string; sale_price: number; stock_qty: number | null; in_stock: number }[];
    };
    const row = rows.products.find((item) => item.sku === "IM-C9999");
    expect(row).toMatchObject({ name: "Ricoh IM C9999 Edit", sale_price: 1300, stock_qty: 1, in_stock: 1 });
    expect(await env.DB.prepare("select serial from catalog_inventory_movements where id = ?")
      .bind("catalog-edit-stock-receipt").first()).toMatchObject({ serial: "EDIT-STOCK-001" });
  });

  it("lista y detalla empresas con contacto y avatar en R2", async () => {
    const cookie = await supervisorCookie();
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(
        `insert into "user" (id, name, email, emailVerified, createdAt, updatedAt, role, phone)
         values ('cli-co', 'Ana Cliente', 'ana-co@example.com', 1, ?, ?, 'client', '0991112233')`,
      ).bind(now, now),
      env.DB.prepare(
        `insert into companies (id, name, ruc, company_type, created_at) values ('co1', 'Empresa Co', '1799999999001', 'juridica', ?)`,
      ).bind(now),
      env.DB.prepare(`insert into company_users (company_id, user_id) values ('co1', 'cli-co')`),
      env.DB.prepare(`insert or ignore into geo_provinces (id, name) values ('guayas', 'Guayas')`),
      env.DB.prepare(
        `insert or ignore into geo_cantons (id, province_id, name) values ('guayaquil', 'guayas', 'Guayaquil')`,
      ),
      env.DB.prepare(
        `insert into locations (id, company_id, label, address, province_id, canton_id, phone, created_at)
         values ('loc-co', 'co1', 'Matriz', 'Av 9 de Octubre', 'guayas', 'guayaquil', '042222222', ?)`,
      ).bind(now),
      env.DB.prepare(
        `insert into equipment (id, company_id, location_id, model_id, serial, status, created_at)
         values ('eq-co', 'co1', 'loc-co', 'im-c300', 'SN-CO-1', 'operational', ?)`,
      ).bind(now),
    ]);

    const listed = await exports.default.fetch(new Request(`${origin}/v1/companies`, { headers: headers({ cookie }) }));
    expect(listed.status).toBe(200);
    const companies = (await listed.json()) as {
      items: { id: string; contact_name?: string; contact_image?: string | null }[];
    };
    const row = companies.items.find((item) => item.id === "co1");
    expect(row?.contact_name).toBe("Ana Cliente");
    expect(row?.contact_image ?? null).toBeNull();

    const detail = await exports.default.fetch(
      new Request(`${origin}/v1/companies/co1`, { headers: headers({ cookie }) }),
    );
    expect(detail.status).toBe(200);
    const body = (await detail.json()) as {
      company: { name: string; contact_user_id: string };
      locations: { label: string; province_name: string }[];
      equipment: { serial: string; model_name: string }[];
    };
    expect(body.company.name).toBe("Empresa Co");
    expect(body.company.contact_user_id).toBe("cli-co");
    expect(body.locations[0]?.label).toBe("Matriz");
    expect(body.locations[0]?.province_name).toBe("Guayas");
    expect(body.equipment[0]?.serial).toBe("SN-CO-1");

    const key = "contacts/cli-co/photo-test.jpg";
    const presigned = await exports.default.fetch(
      new Request(`${origin}/v1/media/presign`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({ key, contentType: "image/jpeg" }),
      }),
    );
    expect(presigned.status).toBe(200);
    const upload = (await presigned.json()) as { uploadUrl: string };
    const put = await exports.default.fetch(
      new Request(upload.uploadUrl, { method: "PUT", body: new Uint8Array([9, 8, 7]) }),
    );
    expect(put.status).toBe(201);

    const avatar = await exports.default.fetch(
      new Request(`${origin}/v1/companies/co1/avatar`, {
        method: "PUT",
        headers: headers({ cookie }),
        body: JSON.stringify({ imageKey: key }),
      }),
    );
    expect(avatar.status).toBe(200);

    const again = await exports.default.fetch(new Request(`${origin}/v1/companies/co1`, { headers: headers({ cookie }) }));
    const refreshed = (await again.json()) as { company: { contact_image: string } };
    expect(refreshed.company.contact_image).toBe(key);

    const media = await exports.default.fetch(
      new Request(`${origin}/v1/media/object?key=${encodeURIComponent(key)}`),
    );
    expect(media.status).toBe(200);

    const registered = await exports.default.fetch(
      new Request(`${origin}/v1/companies`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({
          name: "Nueva Natural",
          companyType: "natural",
          ruc: "1710034065",
          phone: "0987654321",
          email: "nueva-natural@example.com",
          contactName: "Nueva Natural",
        }),
      }),
    );
    expect(registered.status).toBe(201);
    const created = (await registered.json()) as { id: string; inviteOk: boolean };
    expect(created.id).toBeTruthy();
    expect(created.inviteOk).toBe(true);

    const sede = await exports.default.fetch(
      new Request(`${origin}/v1/companies/${created.id}/locations`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({
          label: "Sucursal",
          address: "Calle 1",
          provinceId: "pichincha",
          cantonId: "quito",
          phone: "022222222",
        }),
      }),
    );
    expect(sede.status).toBe(201);
    const location = (await sede.json()) as { id: string };

    const sedeBody = { label: "Sucursal", address: "Calle 1", provinceId: "pichincha", cantonId: "quito" };
    const tooLong = [
      { accessContact: "a".repeat(81) },
      { accessContactTitle: "a".repeat(61) },
      { notes: "a".repeat(501) },
    ];
    for (const extra of tooLong) {
      for (const [method, path] of [["POST", `/v1/companies/${created.id}/locations`], ["PUT", `/v1/locations/${location.id}`]]) {
        const rejected = await exports.default.fetch(
          new Request(`${origin}${path}`, { method, headers: headers({ cookie }), body: JSON.stringify({ ...sedeBody, ...extra }) }),
        );
        expect(rejected.status).toBe(400);
      }
    }
    const atLimit = await exports.default.fetch(
      new Request(`${origin}/v1/locations/${location.id}`, {
        method: "PUT", headers: headers({ cookie }),
        body: JSON.stringify({ ...sedeBody, accessContact: "a".repeat(80), accessContactTitle: "a".repeat(60), notes: "a".repeat(500) }),
      }),
    );
    expect(atLimit.status).toBe(200);

    const equipo = await exports.default.fetch(
      new Request(`${origin}/v1/companies/${created.id}/equipment`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({
          locationId: location.id,
          modelId: "im-c300",
          serial: "SN-NEW-1",
          status: "operational",
        }),
      }),
    );
    expect(equipo.status).toBe(201);

    const profile = await exports.default.fetch(
      new Request(`${origin}/v1/companies/${created.id}`, { headers: headers({ cookie }) }),
    );
    const profileBody = (await profile.json()) as {
      equipment: { location_id: string; serial: string }[];
    };
    expect(profileBody.equipment.some((row) => row.serial === "SN-NEW-1" && row.location_id === location.id)).toBe(
      true,
    );

    const toner = await exports.default.fetch(
      new Request(`${origin}/v1/catalog/products`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({
          sku: "TN-REJECT",
          name: "Toner prueba",
          categoryId: "toners",
          brandId: "ricoh",
          salePrice: 10,
          inStock: false,
        }),
      }),
    );
    expect(toner.status).toBe(201);
    const tonerBody = (await toner.json()) as { id: string };

    const rejected = await exports.default.fetch(
      new Request(`${origin}/v1/companies/${created.id}/equipment`, {
        method: "POST",
        headers: headers({ cookie }),
        body: JSON.stringify({
          locationId: location.id,
          modelId: tonerBody.id,
          serial: "SN-TONER-1",
          status: "operational",
        }),
      }),
    );
    expect(rejected.status).toBe(400);
    const rejectedBody = (await rejected.json()) as { error: string };
    expect(rejectedBody.error).toMatch(/impresoras/i);

    const models = await exports.default.fetch(new Request(`${origin}/v1/models`, { headers: headers({ cookie }) }));
    const printerModels = (await models.json()) as { models: { id: string }[] };
    expect(printerModels.models.some((row) => row.id === tonerBody.id)).toBe(false);
    expect(printerModels.models.some((row) => row.id === "im-c300")).toBe(true);
  });
});
