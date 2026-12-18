create table printer_return_receipts (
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

create index printer_return_receipts_serial on printer_return_receipts (serial, created_at desc);