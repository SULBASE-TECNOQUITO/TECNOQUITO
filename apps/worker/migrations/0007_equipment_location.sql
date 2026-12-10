-- Cada equipo pertenece a una sede de la misma empresa.
alter table equipment add column location_id text references locations (id);

update equipment
set location_id = (
  select l.id
  from locations l
  where l.company_id = equipment.company_id
  order by l.created_at
  limit 1
)
where location_id is null;
