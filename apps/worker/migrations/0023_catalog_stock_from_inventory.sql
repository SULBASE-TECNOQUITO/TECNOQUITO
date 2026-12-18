-- Rebuild the catalog balance from registered inventory, starting at zero.
with inventory_balances as (
  select product_id, count(*) as quantity
  from catalog_inventory_units
  where in_stock = 1
  group by product_id
  union all
  select product_id, sum(direction * quantity) as quantity
  from catalog_inventory_movements
  where serial is null
  group by product_id
), product_balances as (
  select p.id, max(0, coalesce(sum(b.quantity), 0)) as quantity
  from catalog_products p
  left join inventory_balances b on b.product_id = p.id
  group by p.id
)
update catalog_products
set (stock_qty, in_stock) = (
  select nullif(quantity, 0), quantity > 0
  from product_balances
  where id = catalog_products.id
);
