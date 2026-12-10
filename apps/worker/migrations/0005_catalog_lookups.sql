create table catalog_brands (
  id text primary key,
  name text not null unique,
  protected integer not null default 0 check (protected in (0, 1)),
  created_at text not null
);

create table catalog_series (
  id text primary key,
  name text not null unique,
  protected integer not null default 0 check (protected in (0, 1)),
  created_at text not null
);

create table catalog_formats (
  id text primary key,
  name text not null unique,
  protected integer not null default 0 check (protected in (0, 1)),
  sort_order integer not null default 100,
  created_at text not null
);

insert into catalog_brands (id, name, protected, created_at) values
  ('ricoh', 'Ricoh', 1, '2026-12-07T00:00:00.000Z'),
  ('hp', 'HP', 0, '2026-12-07T00:00:00.000Z'),
  ('canon', 'Canon', 0, '2026-12-07T00:00:00.000Z'),
  ('brother', 'Brother', 0, '2026-12-07T00:00:00.000Z'),
  ('epson', 'Epson', 0, '2026-12-07T00:00:00.000Z');

insert into catalog_series (id, name, protected, created_at) values
  ('MP_C', 'MP C', 1, '2026-12-07T00:00:00.000Z'),
  ('IM_C', 'IM C', 1, '2026-12-07T00:00:00.000Z');

insert into catalog_formats (id, name, protected, sort_order, created_at) values
  ('sra3', 'SRA3', 1, 10, '2026-12-07T00:00:00.000Z'),
  ('a3', 'A3', 1, 20, '2026-12-07T00:00:00.000Z'),
  ('tabloid', 'Tabloid', 1, 30, '2026-12-07T00:00:00.000Z'),
  ('ledger', 'Ledger', 1, 40, '2026-12-07T00:00:00.000Z'),
  ('b4', 'B4', 1, 50, '2026-12-07T00:00:00.000Z'),
  ('oficio', 'Oficio', 1, 60, '2026-12-07T00:00:00.000Z'),
  ('legal', 'Legal', 1, 70, '2026-12-07T00:00:00.000Z'),
  ('a4', 'A4', 1, 80, '2026-12-07T00:00:00.000Z'),
  ('carta', 'Carta', 1, 90, '2026-12-07T00:00:00.000Z'),
  ('letter', 'Letter', 1, 100, '2026-12-07T00:00:00.000Z'),
  ('b5', 'B5', 1, 110, '2026-12-07T00:00:00.000Z'),
  ('a5', 'A5', 1, 120, '2026-12-07T00:00:00.000Z'),
  ('a6', 'A6', 1, 130, '2026-12-07T00:00:00.000Z'),
  ('a2', 'A2', 1, 15, '2026-12-07T00:00:00.000Z'),
  ('a1', 'A1', 1, 12, '2026-12-07T00:00:00.000Z'),
  ('a0', 'A0', 1, 5, '2026-12-07T00:00:00.000Z');

create table catalog_products_new (
  id text primary key,
  sku text not null unique,
  name text not null,
  category_id text not null references catalog_categories (id),
  brand_id text not null references catalog_brands (id),
  series_id text references catalog_series (id),
  ppm integer check (ppm is null or (ppm >= 1 and ppm <= 200)),
  max_format_id text references catalog_formats (id),
  unit_cost real check (unit_cost is null or unit_cost >= 0),
  sale_price real not null check (sale_price >= 0),
  stock_qty integer check (stock_qty is null or stock_qty >= 0),
  in_stock integer not null default 1 check (in_stock in (0, 1)),
  description text not null default '',
  created_at text not null,
  updated_at text not null,
  check (
    (in_stock = 1 and stock_qty is not null)
    or (in_stock = 0 and stock_qty is null)
  ),
  check (
    (category_id = 'impresoras' and series_id is not null)
    or (category_id != 'impresoras' and series_id is null)
  )
);

insert into catalog_products_new (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, stock_qty, in_stock, description, created_at, updated_at
)
select
  p.id,
  p.sku,
  p.name,
  p.category_id,
  lower(replace(p.brand, ' ', '-')),
  p.series,
  p.ppm,
  case lower(p.max_format)
    when 'sra3' then 'sra3'
    when 'a3' then 'a3'
    when 'a4' then 'a4'
    when 'a5' then 'a5'
    when 'a6' then 'a6'
    when 'oficio' then 'oficio'
    when 'carta' then 'carta'
    else null
  end,
  p.unit_cost,
  p.sale_price,
  case when p.in_stock = 1 then p.stock_qty else null end,
  p.in_stock,
  p.description,
  p.created_at,
  p.updated_at
from catalog_products p;

drop table catalog_products;
alter table catalog_products_new rename to catalog_products;

create index catalog_products_category_idx on catalog_products (category_id);
create index catalog_products_name_idx on catalog_products (name);
create index catalog_products_brand_idx on catalog_products (brand_id);

insert or ignore into catalog_products (
  id, sku, name, category_id, brand_id, series_id, ppm, max_format_id,
  unit_cost, sale_price, stock_qty, in_stock, description, created_at, updated_at
)
select
  m.id,
  upper(m.id),
  m.name,
  'impresoras',
  'ricoh',
  m.family,
  m.ppm,
  case
    when m.formats_json like '%SRA3%' then 'sra3'
    when m.formats_json like '%A3%' then 'a3'
    when m.formats_json like '%Oficio%' then 'oficio'
    when m.formats_json like '%A4%' then 'a4'
    when m.formats_json like '%A5%' then 'a5'
    when m.formats_json like '%A6%' then 'a6'
    else 'a4'
  end,
  null,
  0,
  null,
  0,
  coalesce(m.description, ''),
  '2026-12-07T00:00:00.000Z',
  '2026-12-07T00:00:00.000Z'
from equipment_models m;
