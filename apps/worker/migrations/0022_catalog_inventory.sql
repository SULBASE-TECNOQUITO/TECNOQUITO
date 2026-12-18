create table catalog_barcodes (
  code text primary key,
  product_id text not null references catalog_products(id)
);

create table catalog_inventory_units (
  serial text primary key,
  product_id text not null references catalog_products(id),
  in_stock integer not null check (in_stock in (0, 1))
);

create table catalog_inventory_movements (
  id text primary key,
  product_id text not null references catalog_products(id),
  actor_id text not null,
  direction integer not null check (direction in (-1, 1)),
  quantity integer not null check (quantity > 0),
  serial text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  check (serial is null or quantity = 1)
);

create index catalog_inventory_movements_recent on catalog_inventory_movements(created_at desc);

create trigger catalog_inventory_apply after insert on catalog_inventory_movements
begin
  select raise(abort, 'inventory_serial_required')
  where ((select category_id from catalog_products where id = new.product_id) = 'impresoras')
    is not (new.serial is not null);

  select raise(abort, 'inventory_serial_conflict')
  where new.serial is not null and exists (
    select 1 from catalog_inventory_units
    where serial = new.serial and (product_id != new.product_id or in_stock = (new.direction = 1))
  );

  select raise(abort, 'inventory_serial_missing')
  where new.serial is not null and new.direction = -1 and not exists (
    select 1 from catalog_inventory_units where serial = new.serial
  );

  select raise(abort, 'inventory_insufficient_stock')
  where (select coalesce(stock_qty, 0) from catalog_products where id = new.product_id)
    + new.direction * new.quantity < 0;

  insert into catalog_inventory_units (serial, product_id, in_stock)
  select new.serial, new.product_id, new.direction = 1
  where new.serial is not null
  on conflict(serial) do update set in_stock = excluded.in_stock;

  update catalog_products set
    stock_qty = nullif(coalesce(stock_qty, 0) + new.direction * new.quantity, 0),
    in_stock = coalesce(stock_qty, 0) + new.direction * new.quantity > 0,
    updated_at = new.created_at
  where id = new.product_id;
end;
