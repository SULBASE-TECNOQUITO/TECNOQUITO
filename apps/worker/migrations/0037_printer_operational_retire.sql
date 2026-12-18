-- Baja operativa: la serie permanece, no vuelve a stock vendible.
alter table catalog_inventory_units add column retired_at text;

create table printer_operational_retirements (
  id text primary key,
  serial text not null,
  rental_id text references printer_rentals(id),
  actor_id text not null,
  reason_code text not null check (reason_code in ('danio_fisico', 'obsolescencia', 'perdida_robo', 'costo_reparable', 'otro')),
  observations text not null default '',
  photos_json text not null default '[]',
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create index printer_operational_retirements_serial on printer_operational_retirements(serial, created_at desc);