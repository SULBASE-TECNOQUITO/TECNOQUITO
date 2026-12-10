alter table catalog_products add column list_price real check (list_price is null or list_price >= 0);

update catalog_products
set sale_price = 700 + abs(random()) % 701
where category_id = 'impresoras';

update catalog_products
set list_price = sale_price + 80 + abs(random()) % 221
where category_id = 'impresoras';
