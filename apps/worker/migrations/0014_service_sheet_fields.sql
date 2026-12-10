-- Campos de la ficha técnica de campo (Informe Técnico de Servicio).
alter table visit_reports add column checklist_json text not null default '{}';
alter table visit_reports add column toner_levels_json text not null default '{}';
alter table visit_reports add column toner_type text not null default '';
alter table visit_reports add column worn_parts text not null default '';
alter table visit_reports add column observations text not null default '';
alter table visit_reports add column result text not null default '';
alter table visit_reports add column arrived_at text;
alter table visit_reports add column left_at text;
