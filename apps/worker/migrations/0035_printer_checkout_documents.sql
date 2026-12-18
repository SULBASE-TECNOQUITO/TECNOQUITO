-- Keep the customer independently of the optional installation location.

drop trigger printer_rental_checkout;

drop trigger printer_rental_blocks_receipt;

drop trigger printer_rental_blocks_manual_equipment;

drop trigger printer_rental_renew;

drop trigger printer_rental_return;

drop trigger printer_rental_sale_without_end;

drop trigger printer_rental_sale_no_renew;

alter table printer_rental_receipts rename to printer_rental_receipts_previous;

alter table printer_rental_events rename to printer_rental_events_previous;

alter table printer_rentals rename to printer_rentals_previous;

CREATE TABLE printer_rentals (
  id text primary key,
  serial text not null references catalog_inventory_units(serial),
  location_id text references locations(id),
  company_id text not null references companies(id),
  document_number text,
  document_key text,
  starts_on text not null,
  ends_on text check (ends_on is null or ends_on >= starts_on),
  assigned_by text not null,
  assigned_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  linked_by text,
  linked_at text,
  equipment_id text unique references equipment(id),
  returned_at text, kind text not null default 'rent' check (kind in ('rent', 'sale')),
  check ((linked_by is null) = (linked_at is null))
);

insert into printer_rentals (id, serial, location_id, starts_on, ends_on, assigned_by, assigned_at, linked_by, linked_at, equipment_id, returned_at, kind, company_id)
  select r.id, r.serial, r.location_id, r.starts_on, r.ends_on, r.assigned_by, r.assigned_at, r.linked_by, r.linked_at, r.equipment_id, r.returned_at, r.kind, l.company_id
  from printer_rentals_previous r join locations l on l.id = r.location_id;

CREATE TABLE printer_rental_events (
  id text primary key,
  rental_id text not null references printer_rentals(id),
  action text not null check (action in ('renew', 'return')),
  actor_id text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  previous_ends_on text,
  ends_on text
);

insert into printer_rental_events (id, rental_id, action, actor_id, created_at, previous_ends_on, ends_on) select id, rental_id, action, actor_id, created_at, previous_ends_on, ends_on from printer_rental_events_previous;

CREATE TABLE printer_rental_receipts (
  event_id text primary key references printer_rental_events (id),
  rental_id text not null references printer_rentals (id),
  serial text not null,
  counter_bn integer,
  counter_color integer,
  observations text not null default '',
  photos_json text not null default '[]',
  actor_id text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

insert into printer_rental_receipts (event_id, rental_id, serial, counter_bn, counter_color, observations, photos_json, actor_id, created_at) select event_id, rental_id, serial, counter_bn, counter_color, observations, photos_json, actor_id, created_at from printer_rental_receipts_previous;

drop table printer_rental_receipts_previous;

drop table printer_rental_events_previous;

drop table printer_rentals_previous;

CREATE UNIQUE INDEX printer_rentals_active_serial on printer_rentals(serial) where returned_at is null;

CREATE INDEX printer_rental_events_rental on printer_rental_events(rental_id);

CREATE INDEX printer_rental_receipts_serial on printer_rental_receipts (serial, created_at desc);

CREATE INDEX printer_rental_receipts_rental on printer_rental_receipts (rental_id);

CREATE TRIGGER printer_rental_checkout after insert on printer_rentals
begin
  insert into catalog_inventory_movements (id, product_id, actor_id, direction, quantity, serial)
    select 'alquiler:' || new.id, product_id, new.assigned_by, -1, 1, serial
    from catalog_inventory_units where serial = new.serial;
end;

CREATE TRIGGER printer_rental_blocks_receipt before insert on catalog_inventory_movements
when new.direction = 1 and exists (
  select 1 from printer_rentals where serial = new.serial and returned_at is null
)
begin
  select raise(abort, 'inventory_serial_conflict');
end;

CREATE TRIGGER printer_rental_blocks_manual_equipment before insert on equipment
when exists (
  select 1 from printer_rentals where serial = upper(trim(new.serial)) and returned_at is null and id <> new.id
)
begin
  select raise(abort, 'printer_rental_assigned');
end;

CREATE TRIGGER printer_rental_renew after insert on printer_rental_events
when new.action = 'renew'
begin
  update printer_rentals set ends_on = new.ends_on where id = new.rental_id;
end;

CREATE TRIGGER printer_rental_return after insert on printer_rental_events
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

CREATE TRIGGER printer_rental_sale_without_end before insert on printer_rentals
when new.kind = 'sale' and new.ends_on is not null
begin
  select raise(abort, 'printer_sale_without_end');
end;

CREATE TRIGGER printer_rental_sale_no_renew before insert on printer_rental_events
when new.action = 'renew' and exists (
  select 1 from printer_rentals where id = new.rental_id and kind = 'sale'
)
begin
  select raise(abort, 'printer_sale_no_renew');
end;
