create table printer_checkouts (
  id text primary key,
  company_id text not null references companies(id),
  location_id text references locations(id),
  kind text not null check (kind in ('rent', 'sale')),
  starts_on text not null,
  ends_on text,
  document_number text not null,
  document_key text not null,
  actor_id text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

alter table printer_rentals add column checkout_id text references printer_checkouts(id);
create index printer_rentals_checkout on printer_rentals(checkout_id);
