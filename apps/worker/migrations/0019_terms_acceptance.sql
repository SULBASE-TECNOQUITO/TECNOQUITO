-- Registro de aceptación de términos/privacidad y consentimiento de ubicación (técnicos).
alter table "user" add column terms_accepted_at text;
alter table "user" add column terms_version text;
alter table "user" add column location_consent_at text;

-- Texto editable de Términos y Condiciones (administrado desde el perfil de oficina).
create table if not exists legal_terms (
  id integer primary key check (id = 1),
  version text not null,
  content text not null,
  updated_at text not null
);
