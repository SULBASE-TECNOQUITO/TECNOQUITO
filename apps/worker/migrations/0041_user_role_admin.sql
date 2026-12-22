-- Permite el rol 'admin' (operación diaria de /office) junto a 'supervisor' (Superadmin).
-- Se usa pragma foreign_keys = off para no disparar ON DELETE CASCADE al recrear "user".
pragma foreign_keys = off;

create table "user_next" (
  "id" text primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" integer not null default 0,
  "image" text,
  "createdAt" text not null,
  "updatedAt" text not null,
  "role" text not null default 'client' check ("role" in ('client', 'technician', 'admin', 'supervisor')),
  "phone" text,
  "active" integer not null default 1 check ("active" in (0, 1)),
  signature_key text,
  terms_accepted_at text,
  terms_version text,
  location_consent_at text
);

insert into "user_next" (
  "id", "name", "email", "emailVerified", "image", "createdAt", "updatedAt",
  "role", "phone", "active", signature_key, terms_accepted_at, terms_version, location_consent_at
)
select
  "id", "name", "email", "emailVerified", "image", "createdAt", "updatedAt",
  "role", "phone", "active", signature_key, terms_accepted_at, terms_version, location_consent_at
from "user";

drop table "user";
alter table "user_next" rename to "user";

pragma foreign_keys = on;
