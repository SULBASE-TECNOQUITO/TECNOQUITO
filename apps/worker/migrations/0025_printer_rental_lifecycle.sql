alter table equipment add column archived_serial text;

drop trigger printer_rental_checkout;
drop trigger printer_rental_blocks_receipt;
drop trigger printer_rental_blocks_manual_equipment;

alter table printer_rentals rename to printer_rentals_previous;
create table printer_rentals (
  id text primary key,
  serial text not null references catalog_inventory_units(serial),
  location_id text not null references locations(id),
  starts_on text not null,
  ends_on text check (ends_on is null or ends_on >= starts_on),
  assigned_by text not null,
  assigned_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  linked_by text,
  linked_at text,
  equipment_id text unique references equipment(id),
  returned_at text,
  check ((linked_by is null) = (linked_at is null))
);
insert into printer_rentals (
  id, serial, location_id, starts_on, ends_on, assigned_by, assigned_at, linked_by, linked_at, equipment_id
) select id, serial, location_id, starts_on, ends_on, assigned_by, assigned_at, linked_by, linked_at, equipment_id
  from printer_rentals_previous;
drop table printer_rentals_previous;
create unique index printer_rentals_active_serial on printer_rentals(serial) where returned_at is null;

create table printer_rental_events (
  id text primary key,
  rental_id text not null references printer_rentals(id),
  action text not null check (action in ('renew', 'return')),
  actor_id text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  previous_ends_on text,
  ends_on text
);
create index printer_rental_events_rental on printer_rental_events(rental_id);

create trigger printer_rental_checkout after insert on printer_rentals
begin
  insert into catalog_inventory_movements (id, product_id, actor_id, direction, quantity, serial)
    select 'alquiler:' || new.id, product_id, new.assigned_by, -1, 1, serial
    from catalog_inventory_units where serial = new.serial;
end;

create trigger printer_rental_blocks_receipt before insert on catalog_inventory_movements
when new.direction = 1 and exists (
  select 1 from printer_rentals where serial = new.serial and returned_at is null
)
begin
  select raise(abort, 'inventory_serial_conflict');
end;

create trigger printer_rental_blocks_manual_equipment before insert on equipment
when exists (
  select 1 from printer_rentals where serial = upper(trim(new.serial)) and returned_at is null and id <> new.id
)
begin
  select raise(abort, 'printer_rental_assigned');
end;

create trigger printer_rental_renew after insert on printer_rental_events
when new.action = 'renew'
begin
  update printer_rentals set ends_on = new.ends_on where id = new.rental_id;
end;

create trigger printer_rental_return after insert on printer_rental_events
when new.action = 'return'
begin
  update printer_rentals set returned_at = new.created_at where id = new.rental_id;
  -- Preserve the equipment and its tickets while releasing the unique active serial.
  update equipment set archived_serial = serial, serial = 'returned:' || id
    where id = (select equipment_id from printer_rentals where id = new.rental_id);
  insert into catalog_inventory_movements (id, product_id, actor_id, direction, quantity, serial, created_at)
    select 'devolucion:' || r.id, u.product_id, new.actor_id, 1, 1, u.serial, new.created_at
    from printer_rentals r join catalog_inventory_units u on u.serial = r.serial where r.id = new.rental_id;
end;
