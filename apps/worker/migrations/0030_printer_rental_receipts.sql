-- Un acta por evento (renovación o devolución), no una sola fila por alquiler.
create table printer_rental_receipts (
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

insert into printer_rental_receipts (
  event_id, rental_id, serial, counter_bn, counter_color, observations, photos_json, actor_id, created_at
)
select event_id, rental_id, serial, counter_bn, counter_color, observations, photos_json, actor_id, created_at
from printer_return_receipts;

drop table printer_return_receipts;

create index printer_rental_receipts_serial on printer_rental_receipts (serial, created_at desc);
create index printer_rental_receipts_rental on printer_rental_receipts (rental_id);