create table printer_rentals (
  id text primary key,
  serial text not null unique references catalog_inventory_units(serial),
  location_id text not null references locations(id),
  starts_on text not null,
  ends_on text check (ends_on is null or ends_on >= starts_on),
  assigned_by text not null,
  assigned_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  linked_by text,
  linked_at text,
  equipment_id text unique references equipment(id),
  check ((linked_by is null) = (linked_at is null))
);

create index catalog_inventory_movements_serial_date
  on catalog_inventory_movements(serial, direction, created_at);

create trigger printer_rental_checkout after insert on printer_rentals
begin
  insert into catalog_inventory_movements (id, product_id, actor_id, direction, quantity, serial)
    select 'alquiler:' || new.id, product_id, new.assigned_by, -1, 1, serial
    from catalog_inventory_units where serial = new.serial;
end;

create trigger printer_rental_blocks_receipt before insert on catalog_inventory_movements
when new.direction = 1 and exists (select 1 from printer_rentals where serial = new.serial)
begin
  select raise(abort, 'inventory_serial_conflict');
end;

create trigger printer_rental_blocks_manual_equipment before insert on equipment
when exists (select 1 from printer_rentals where serial = upper(trim(new.serial)) and id <> new.id)
begin
  select raise(abort, 'printer_rental_assigned');
end;
