-- Cargo del contacto de acceso en sede (firmante por defecto en cierre).
alter table locations add column access_contact_title text;

update locations
set access_contact_title = coalesce(nullif(trim(access_contact_title), ''), 'Contacto de sede')
where access_contact is not null and trim(access_contact) != '';
