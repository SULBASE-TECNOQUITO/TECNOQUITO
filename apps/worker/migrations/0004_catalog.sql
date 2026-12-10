create table catalog_categories (
  id text primary key,
  name text not null unique,
  protected integer not null default 0 check (protected in (0, 1)),
  created_at text not null
);

insert into catalog_categories (id, name, protected, created_at) values
  ('impresoras', 'Impresoras', 1, '2026-12-07T00:00:00.000Z'),
  ('toners', 'Tóners', 1, '2026-12-07T00:00:00.000Z');

create table catalog_products (
  id text primary key,
  sku text not null unique,
  name text not null,
  category_id text not null references catalog_categories (id),
  brand text not null default 'Ricoh',
  series text check (series is null or series in ('MP_C', 'IM_C')),
  ppm integer check (ppm is null or (ppm >= 1 and ppm <= 200)),
  max_format text,
  unit_cost real check (unit_cost is null or unit_cost >= 0),
  sale_price real not null check (sale_price >= 0),
  stock_qty integer not null default 0 check (stock_qty >= 0),
  in_stock integer not null default 1 check (in_stock in (0, 1)),
  description text not null default '',
  created_at text not null,
  updated_at text not null,
  check (
    (category_id = 'impresoras' and series is not null)
    or (category_id != 'impresoras' and series is null)
  )
);

create index catalog_products_category_idx on catalog_products (category_id);
create index catalog_products_name_idx on catalog_products (name);
