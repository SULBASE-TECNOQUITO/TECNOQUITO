alter table catalog_products add column rating real not null default 4.5
  check (rating >= 0 and rating <= 5);
alter table catalog_products add column sold_last_month integer not null default 25
  check (sold_last_month >= 0);

update catalog_products
set
  rating = round(4.4 + (abs(random()) % 4) * 0.1, 1),
  sold_last_month = 20 + abs(random()) % 31;
