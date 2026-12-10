alter table catalog_products add column image_key text;

update catalog_products
set image_key = (
  select json_extract(m.image_keys_json, '$[0]')
  from equipment_models m
  where m.id = catalog_products.id
)
where image_key is null;
