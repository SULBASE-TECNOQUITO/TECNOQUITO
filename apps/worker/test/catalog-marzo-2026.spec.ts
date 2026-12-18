import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { applyMigrations } from "./apply-migrations";

beforeAll(applyMigrations);

describe("catálogo Marzo 2026", () => {
  it("siembra las 37 multifunción Ricoh con precios del PDF", async () => {
    const count = await env.DB.prepare(
      `select count(*) as n from catalog_products where category_id = 'impresoras'`,
    ).first<{ n: number }>();
    expect(count?.n).toBe(37);

    const samples = await env.DB.prepare(
      `select id, sale_price, list_price, ppm, series_id
       from catalog_products
       where id in ('mp-c306', 'mp-c6503', 'im-c300', 'im-c6000')
       order by id`,
    ).all<{
      id: string;
      sale_price: number;
      list_price: number;
      ppm: number;
      series_id: string;
    }>();

    const byId = Object.fromEntries((samples.results ?? []).map((row) => [row.id, row]));
    expect(byId["im-c300"]).toMatchObject({
      sale_price: 789,
      list_price: 859,
      ppm: 30,
      series_id: "IM_C",
    });
    expect(byId["im-c6000"]).toMatchObject({
      sale_price: 1790,
      list_price: 1890,
      ppm: 60,
      series_id: "IM_C",
    });
    expect(byId["mp-c306"]).toMatchObject({
      sale_price: 670,
      list_price: 729,
      ppm: 30,
      series_id: "MP_C",
    });
    expect(byId["mp-c6503"]).toMatchObject({
      sale_price: 2490,
      list_price: 2689,
      ppm: 65,
      series_id: "MP_C",
    });
  });

  it("espeja descripción y flags en equipment_models", async () => {
    const row = await env.DB.prepare(
      `select description, android, duplex_scanner, finisher
       from equipment_models where id = 'mp-c307'`,
    ).first<{
      description: string;
      android: number;
      duplex_scanner: number;
      finisher: number;
    }>();
    expect(row?.android).toBe(1);
    expect(row?.duplex_scanner).toBe(1);
    expect(row?.finisher).toBe(0);
    expect(row?.description).toContain("Catálogo Marzo 2026");
    expect(row?.description).toContain("Doble escáner");
  });
});
