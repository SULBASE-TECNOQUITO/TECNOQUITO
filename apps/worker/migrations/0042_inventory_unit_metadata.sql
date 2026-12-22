-- Ficha opcional de ingreso desde Excel/packing list (referencia del proveedor).
-- El contador inicial (initial_meter) es el total acumulado al llegar; los contadores
-- reales B/N y Color se siguen registrando por separado en los informes técnicos.
alter table catalog_inventory_units add column initial_meter integer;
alter table catalog_inventory_units add column manufacture_year integer;
alter table catalog_inventory_units add column made_in text;
alter table catalog_inventory_units add column features_json text;
