import { equipmentModels } from "./catalog-data";

export async function seedCatalog(db: D1Database): Promise<number> {
  const row = await db.prepare(`select count(*) as n from equipment_models`).first<{ n: number }>();
  if ((row?.n ?? 0) > 0) return 0;
  await db.prepare(`insert or ignore into geo_provinces (id, name) values ('pichincha', 'Pichincha')`).run();
  await db
    .prepare(`insert or ignore into geo_cantons (id, province_id, name) values ('quito', 'pichincha', 'Quito')`)
    .run();
  for (const model of equipmentModels) {
    await db
      .prepare(
        `insert into equipment_models (id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        model.id,
        model.brand,
        model.family,
        model.name,
        model.ppm,
        JSON.stringify(model.formats),
        model.android ? 1 : 0,
        model.duplexScanner ? 1 : 0,
        model.finisher ? 1 : 0,
        model.name,
      )
      .run();
  }
  return equipmentModels.length;
}
