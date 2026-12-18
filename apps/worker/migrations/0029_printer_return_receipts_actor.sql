-- SQLite no permite quitar FK; recreamos la tabla sin FK en actor_id (igual que printer_rental_events).
create table printer_return_receipts_next (
  rental_id text primary key references printer_rentals (id),
  event_id text not null unique references printer_rental_events (id),
  serial text not null,
  counter_bn integer,
  counter_color integer,
  observations text not null default '',
  photos_json text not null default '[]',
  actor_id text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
insert into printer_return_receipts_next select * from printer_return_receipts;
drop table printer_return_receipts;
alter table printer_return_receipts_next rename to printer_return_receipts;
create index printer_return_receipts_serial on printer_return_receipts (serial, created_at desc);