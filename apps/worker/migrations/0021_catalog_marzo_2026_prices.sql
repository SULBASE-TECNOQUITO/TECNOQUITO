-- Catálogo color Tecnoquito — Marzo 2026.
-- Upsert de las 37 multifunción Ricoh con precio oferta (sale_price) y precio normal (list_price).
-- Fuente: CATALOGO COLOR MARZO 2026.pdf

insert or ignore into geo_provinces (id, name) values ('pichincha', 'Pichincha');
insert or ignore into geo_cantons (id, province_id, name) values ('quito', 'pichincha', 'Quito');

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c306', 'MP-C306', 'Ricoh MP C306', 'impresoras', 'ricoh', 'MP_C', 30, 'a4',
  null, 670.00, 729.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A5–A4. Android. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c306', 'Ricoh', 'MP_C', 'Ricoh MP C306', 30, '["A5", "A4"]',
  1, 0, 0, 'Ricoh MP C306', 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A5–A4. Android. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c307', 'MP-C307', 'Ricoh MP C307', 'impresoras', 'ricoh', 'MP_C', 30, 'a4',
  null, 690.00, 749.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A5–A4. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c307', 'Ricoh', 'MP_C', 'Ricoh MP C307', 30, '["A5", "A4"]',
  1, 1, 0, 'Ricoh MP C307', 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A5–A4. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c406', 'MP-C406', 'Ricoh MP C406', 'impresoras', 'ricoh', 'MP_C', 40, 'a4',
  null, 729.00, 779.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 40 ppm. Formatos A5–A4. Android. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c406', 'Ricoh', 'MP_C', 'Ricoh MP C406', 40, '["A5", "A4"]',
  1, 0, 0, 'Ricoh MP C406', 'Multifunción color (copiadora, impresora y escáner). 40 ppm. Formatos A5–A4. Android. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c407', 'MP-C407', 'Ricoh MP C407', 'impresoras', 'ricoh', 'MP_C', 40, 'a4',
  null, 770.00, 829.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 40 ppm. Formatos A5–A4. Android. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c407', 'Ricoh', 'MP_C', 'Ricoh MP C407', 40, '["A5", "A4"]',
  1, 0, 0, 'Ricoh MP C407', 'Multifunción color (copiadora, impresora y escáner). 40 ppm. Formatos A5–A4. Android. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c401', 'MP-C401', 'Ricoh MP C401', 'impresoras', 'ricoh', 'MP_C', 40, 'oficio',
  null, 790.00, 859.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 40 ppm. Formatos A5–A4–Oficio. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c401', 'Ricoh', 'MP_C', 'Ricoh MP C401', 40, '["A5", "A4", "Oficio"]',
  0, 0, 0, 'Ricoh MP C401', 'Multifunción color (copiadora, impresora y escáner). 40 ppm. Formatos A5–A4–Oficio. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c3001', 'MP-C3001', 'Ricoh MP C3001', 'impresoras', 'ricoh', 'MP_C', 30, 'a3',
  null, 990.00, 1069.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A5–A4–A3. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c3001', 'Ricoh', 'MP_C', 'Ricoh MP C3001', 30, '["A5", "A4", "A3"]',
  0, 0, 0, 'Ricoh MP C3001', 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A5–A4–A3. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c3501', 'MP-C3501', 'Ricoh MP C3501', 'impresoras', 'ricoh', 'MP_C', 35, 'a3',
  null, 990.00, 1069.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 35 ppm. Formatos A5–A4–A3. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c3501', 'Ricoh', 'MP_C', 'Ricoh MP C3501', 35, '["A5", "A4", "A3"]',
  0, 0, 0, 'Ricoh MP C3501', 'Multifunción color (copiadora, impresora y escáner). 35 ppm. Formatos A5–A4–A3. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c4501', 'MP-C4501', 'Ricoh MP C4501', 'impresoras', 'ricoh', 'MP_C', 45, 'a3',
  null, 1190.00, 1279.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 45 ppm. Formatos A5–A4–A3. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c4501', 'Ricoh', 'MP_C', 'Ricoh MP C4501', 45, '["A5", "A4", "A3"]',
  0, 0, 0, 'Ricoh MP C4501', 'Multifunción color (copiadora, impresora y escáner). 45 ppm. Formatos A5–A4–A3. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c5501', 'MP-C5501', 'Ricoh MP C5501', 'impresoras', 'ricoh', 'MP_C', 55, 'a3',
  null, 1490.00, 1599.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 55 ppm. Formatos A5–A4–A3. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c5501', 'Ricoh', 'MP_C', 'Ricoh MP C5501', 55, '["A5", "A4", "A3"]',
  0, 0, 0, 'Ricoh MP C5501', 'Multifunción color (copiadora, impresora y escáner). 55 ppm. Formatos A5–A4–A3. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c2003', 'MP-C2003', 'Ricoh MP C2003', 'impresoras', 'ricoh', 'MP_C', 20, 'sra3',
  null, 990.00, 1069.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 20 ppm. Formatos A5–A4–A3–SRA3. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c2003', 'Ricoh', 'MP_C', 'Ricoh MP C2003', 20, '["A5", "A4", "A3", "SRA3"]',
  0, 0, 0, 'Ricoh MP C2003', 'Multifunción color (copiadora, impresora y escáner). 20 ppm. Formatos A5–A4–A3–SRA3. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c2503', 'MP-C2503', 'Ricoh MP C2503', 'impresoras', 'ricoh', 'MP_C', 25, 'sra3',
  null, 1090.00, 1179.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 25 ppm. Formatos A5–A4–A3–SRA3. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c2503', 'Ricoh', 'MP_C', 'Ricoh MP C2503', 25, '["A5", "A4", "A3", "SRA3"]',
  0, 0, 0, 'Ricoh MP C2503', 'Multifunción color (copiadora, impresora y escáner). 25 ppm. Formatos A5–A4–A3–SRA3. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c3003', 'MP-C3003', 'Ricoh MP C3003', 'impresoras', 'ricoh', 'MP_C', 30, 'sra3',
  null, 1140.00, 1229.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A5–A4–A3–SRA3. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c3003', 'Ricoh', 'MP_C', 'Ricoh MP C3003', 30, '["A5", "A4", "A3", "SRA3"]',
  0, 0, 0, 'Ricoh MP C3003', 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A5–A4–A3–SRA3. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c3503', 'MP-C3503', 'Ricoh MP C3503', 'impresoras', 'ricoh', 'MP_C', 35, 'sra3',
  null, 1190.00, 1279.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 35 ppm. Formatos A5–A4–A3–SRA3. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c3503', 'Ricoh', 'MP_C', 'Ricoh MP C3503', 35, '["A5", "A4", "A3", "SRA3"]',
  0, 0, 0, 'Ricoh MP C3503', 'Multifunción color (copiadora, impresora y escáner). 35 ppm. Formatos A5–A4–A3–SRA3. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c4503', 'MP-C4503', 'Ricoh MP C4503', 'impresoras', 'ricoh', 'MP_C', 45, 'sra3',
  null, 1290.00, 1389.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 45 ppm. Formatos A5–A4–A3–SRA3. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c4503', 'Ricoh', 'MP_C', 'Ricoh MP C4503', 45, '["A5", "A4", "A3", "SRA3"]',
  0, 1, 0, 'Ricoh MP C4503', 'Multifunción color (copiadora, impresora y escáner). 45 ppm. Formatos A5–A4–A3–SRA3. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c5503', 'MP-C5503', 'Ricoh MP C5503', 'impresoras', 'ricoh', 'MP_C', 55, 'sra3',
  null, 1390.00, 1499.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 55 ppm. Formatos A5–A4–A3–SRA3. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c5503', 'Ricoh', 'MP_C', 'Ricoh MP C5503', 55, '["A5", "A4", "A3", "SRA3"]',
  0, 1, 0, 'Ricoh MP C5503', 'Multifunción color (copiadora, impresora y escáner). 55 ppm. Formatos A5–A4–A3–SRA3. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c6003', 'MP-C6003', 'Ricoh MP C6003', 'impresoras', 'ricoh', 'MP_C', 60, 'sra3',
  null, 1490.00, 1599.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 60 ppm. Formatos A5–A4–A3–SRA3. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c6003', 'Ricoh', 'MP_C', 'Ricoh MP C6003', 60, '["A5", "A4", "A3", "SRA3"]',
  0, 1, 0, 'Ricoh MP C6003', 'Multifunción color (copiadora, impresora y escáner). 60 ppm. Formatos A5–A4–A3–SRA3. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c6503', 'MP-C6503', 'Ricoh MP C6503', 'impresoras', 'ricoh', 'MP_C', 65, 'sra3',
  null, 2490.00, 2689.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 65 ppm. Formatos A5–A4–A3–SRA3. Doble escáner. Finisher. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c6503', 'Ricoh', 'MP_C', 'Ricoh MP C6503', 65, '["A5", "A4", "A3", "SRA3"]',
  0, 1, 1, 'Ricoh MP C6503', 'Multifunción color (copiadora, impresora y escáner). 65 ppm. Formatos A5–A4–A3–SRA3. Doble escáner. Finisher. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c2004', 'MP-C2004', 'Ricoh MP C2004', 'impresoras', 'ricoh', 'MP_C', 20, 'sra3',
  null, 1040.00, 1129.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 20 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c2004', 'Ricoh', 'MP_C', 'Ricoh MP C2004', 20, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 0, 0, 'Ricoh MP C2004', 'Multifunción color (copiadora, impresora y escáner). 20 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c2004ex', 'MP-C2004EX', 'Ricoh MP C2004EX', 'impresoras', 'ricoh', 'MP_C', 20, 'sra3',
  null, 1190.00, 1279.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 20 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c2004ex', 'Ricoh', 'MP_C', 'Ricoh MP C2004EX', 20, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 0, 0, 'Ricoh MP C2004EX', 'Multifunción color (copiadora, impresora y escáner). 20 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c2504', 'MP-C2504', 'Ricoh MP C2504', 'impresoras', 'ricoh', 'MP_C', 25, 'sra3',
  null, 1090.00, 1179.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 25 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c2504', 'Ricoh', 'MP_C', 'Ricoh MP C2504', 25, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 0, 0, 'Ricoh MP C2504', 'Multifunción color (copiadora, impresora y escáner). 25 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c2504ex', 'MP-C2504EX', 'Ricoh MP C2504EX', 'impresoras', 'ricoh', 'MP_C', 25, 'sra3',
  null, 1190.00, 1279.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 25 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c2504ex', 'Ricoh', 'MP_C', 'Ricoh MP C2504EX', 25, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 0, 0, 'Ricoh MP C2504EX', 'Multifunción color (copiadora, impresora y escáner). 25 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c3004', 'MP-C3004', 'Ricoh MP C3004', 'impresoras', 'ricoh', 'MP_C', 30, 'sra3',
  null, 1290.00, 1389.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c3004', 'Ricoh', 'MP_C', 'Ricoh MP C3004', 30, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 1, 0, 'Ricoh MP C3004', 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c3004ex', 'MP-C3004EX', 'Ricoh MP C3004EX', 'impresoras', 'ricoh', 'MP_C', 30, 'sra3',
  null, 1390.00, 1499.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c3004ex', 'Ricoh', 'MP_C', 'Ricoh MP C3004EX', 30, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 1, 0, 'Ricoh MP C3004EX', 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c3504', 'MP-C3504', 'Ricoh MP C3504', 'impresoras', 'ricoh', 'MP_C', 35, 'sra3',
  null, 1390.00, 1499.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 35 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c3504', 'Ricoh', 'MP_C', 'Ricoh MP C3504', 35, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 1, 0, 'Ricoh MP C3504', 'Multifunción color (copiadora, impresora y escáner). 35 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c3504ex', 'MP-C3504EX', 'Ricoh MP C3504EX', 'impresoras', 'ricoh', 'MP_C', 35, 'sra3',
  null, 1490.00, 1599.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 35 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c3504ex', 'Ricoh', 'MP_C', 'Ricoh MP C3504EX', 35, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 1, 0, 'Ricoh MP C3504EX', 'Multifunción color (copiadora, impresora y escáner). 35 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c4504', 'MP-C4504', 'Ricoh MP C4504', 'impresoras', 'ricoh', 'MP_C', 45, 'sra3',
  null, 1490.00, 1599.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 45 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c4504', 'Ricoh', 'MP_C', 'Ricoh MP C4504', 45, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 1, 0, 'Ricoh MP C4504', 'Multifunción color (copiadora, impresora y escáner). 45 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c4504ex', 'MP-C4504EX', 'Ricoh MP C4504EX', 'impresoras', 'ricoh', 'MP_C', 45, 'sra3',
  null, 1590.00, 1699.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 45 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c4504ex', 'Ricoh', 'MP_C', 'Ricoh MP C4504EX', 45, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 1, 0, 'Ricoh MP C4504EX', 'Multifunción color (copiadora, impresora y escáner). 45 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c6004', 'MP-C6004', 'Ricoh MP C6004', 'impresoras', 'ricoh', 'MP_C', 60, 'sra3',
  null, 1590.00, 1699.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 60 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c6004', 'Ricoh', 'MP_C', 'Ricoh MP C6004', 60, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 1, 0, 'Ricoh MP C6004', 'Multifunción color (copiadora, impresora y escáner). 60 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'mp-c6004ex', 'MP-C6004EX', 'Ricoh MP C6004EX', 'impresoras', 'ricoh', 'MP_C', 60, 'sra3',
  null, 1690.00, 1799.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 60 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'mp-c6004ex', 'Ricoh', 'MP_C', 'Ricoh MP C6004EX', 60, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 1, 0, 'Ricoh MP C6004EX', 'Multifunción color (copiadora, impresora y escáner). 60 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'im-c300', 'IM-C300', 'Ricoh IM C300', 'impresoras', 'ricoh', 'IM_C', 30, 'a4',
  null, 789.00, 859.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A5–A4. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'im-c300', 'Ricoh', 'IM_C', 'Ricoh IM C300', 30, '["A5", "A4"]',
  1, 1, 0, 'Ricoh IM C300', 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A5–A4. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'im-c400', 'IM-C400', 'Ricoh IM C400', 'impresoras', 'ricoh', 'IM_C', 45, 'a4',
  null, 839.00, 899.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 45 ppm. Formatos A5–A4. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'im-c400', 'Ricoh', 'IM_C', 'Ricoh IM C400', 45, '["A5", "A4"]',
  1, 1, 0, 'Ricoh IM C400', 'Multifunción color (copiadora, impresora y escáner). 45 ppm. Formatos A5–A4. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'im-c2000', 'IM-C2000', 'Ricoh IM C2000', 'impresoras', 'ricoh', 'IM_C', 20, 'sra3',
  null, 1190.00, 1270.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 20 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'im-c2000', 'Ricoh', 'IM_C', 'Ricoh IM C2000', 20, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 0, 0, 'Ricoh IM C2000', 'Multifunción color (copiadora, impresora y escáner). 20 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'im-c2500', 'IM-C2500', 'Ricoh IM C2500', 'impresoras', 'ricoh', 'IM_C', 25, 'sra3',
  null, 1290.00, 1370.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 25 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'im-c2500', 'Ricoh', 'IM_C', 'Ricoh IM C2500', 25, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 0, 0, 'Ricoh IM C2500', 'Multifunción color (copiadora, impresora y escáner). 25 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'im-c3000', 'IM-C3000', 'Ricoh IM C3000', 'impresoras', 'ricoh', 'IM_C', 30, 'sra3',
  null, 1490.00, 1590.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'im-c3000', 'Ricoh', 'IM_C', 'Ricoh IM C3000', 30, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 1, 0, 'Ricoh IM C3000', 'Multifunción color (copiadora, impresora y escáner). 30 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'im-c3500', 'IM-C3500', 'Ricoh IM C3500', 'impresoras', 'ricoh', 'IM_C', 35, 'sra3',
  null, 1590.00, 1690.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 35 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'im-c3500', 'Ricoh', 'IM_C', 'Ricoh IM C3500', 35, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 1, 0, 'Ricoh IM C3500', 'Multifunción color (copiadora, impresora y escáner). 35 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'im-c4500', 'IM-C4500', 'Ricoh IM C4500', 'impresoras', 'ricoh', 'IM_C', 45, 'sra3',
  null, 1690.00, 1790.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 45 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'im-c4500', 'Ricoh', 'IM_C', 'Ricoh IM C4500', 45, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 1, 0, 'Ricoh IM C4500', 'Multifunción color (copiadora, impresora y escáner). 45 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

insert into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, list_price, stock_qty, in_stock, description,
  rating, sold_last_month, created_at, updated_at
) values (
  'im-c6000', 'IM-C6000', 'Ricoh IM C6000', 'impresoras', 'ricoh', 'IM_C', 60, 'sra3',
  null, 1790.00, 1890.00, null, 0, 'Multifunción color (copiadora, impresora y escáner). 60 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.',
  4.5, 25, datetime('now'), datetime('now')
)
on conflict(id) do update set
  sku = excluded.sku,
  name = excluded.name,
  category_id = excluded.category_id,
  brand_id = excluded.brand_id,
  series_id = excluded.series_id,
  ppm = excluded.ppm,
  max_format_id = excluded.max_format_id,
  sale_price = excluded.sale_price,
  list_price = excluded.list_price,
  description = excluded.description,
  updated_at = datetime('now');

insert into equipment_models (
  id, brand, family, name, ppm, formats_json, android, duplex_scanner, finisher, title, description
) values (
  'im-c6000', 'Ricoh', 'IM_C', 'Ricoh IM C6000', 60, '["A6", "A5", "A4", "A3", "SRA3"]',
  1, 1, 0, 'Ricoh IM C6000', 'Multifunción color (copiadora, impresora y escáner). 60 ppm. Formatos A6–A5–A4–A3–SRA3. Android. Doble escáner. Catálogo Marzo 2026.'
)
on conflict(id) do update set
  brand = excluded.brand,
  family = excluded.family,
  name = excluded.name,
  ppm = excluded.ppm,
  formats_json = excluded.formats_json,
  android = excluded.android,
  duplex_scanner = excluded.duplex_scanner,
  finisher = excluded.finisher,
  title = excluded.title,
  description = excluded.description;

-- 37 productos upsert
