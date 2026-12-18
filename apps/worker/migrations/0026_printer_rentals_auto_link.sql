-- El cliente ya no confirma la vinculación: las asignaciones pendientes pasan a Mis equipos.
insert into equipment (id, company_id, location_id, model_id, serial, created_at)
  select r.id, l.company_id, l.id, u.product_id, u.serial, r.assigned_at
  from printer_rentals r
  join locations l on l.id = r.location_id
  join catalog_inventory_units u on u.serial = r.serial
  where r.returned_at is null and r.equipment_id is null
    and not exists (select 1 from equipment e where upper(trim(e.serial)) = r.serial);

update printer_rentals set equipment_id = id, linked_by = assigned_by, linked_at = assigned_at
  where returned_at is null and equipment_id is null and exists (select 1 from equipment where equipment.id = printer_rentals.id);
