-- Better Auth (D1 / SQLite). Columnas extra: role, phone, active.
create table "user" (
  "id" text primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" integer not null default 0,
  "image" text,
  "createdAt" text not null,
  "updatedAt" text not null,
  "role" text not null default 'client' check ("role" in ('client', 'technician', 'supervisor')),
  "phone" text,
  "active" integer not null default 1 check ("active" in (0, 1))
);

create table "session" (
  "id" text primary key,
  "expiresAt" text not null,
  "token" text not null unique,
  "createdAt" text not null,
  "updatedAt" text not null,
  "ipAddress" text,
  "userAgent" text,
  "userId" text not null references "user" ("id") on delete cascade
);

create table "account" (
  "id" text primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" text not null references "user" ("id") on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" text,
  "refreshTokenExpiresAt" text,
  "scope" text,
  "password" text,
  "createdAt" text not null,
  "updatedAt" text not null
);

create table "verification" (
  "id" text primary key,
  "identifier" text not null,
  "value" text not null,
  "expiresAt" text not null,
  "createdAt" text not null,
  "updatedAt" text not null
);

create index "session_userId_idx" on "session" ("userId");
create index "account_userId_idx" on "account" ("userId");
create index "verification_identifier_idx" on "verification" ("identifier");

create table companies (
  id text primary key,
  name text not null,
  ruc text,
  company_type text check (company_type is null or company_type in ('natural', 'juridica')),
  created_at text not null
);

create table company_users (
  company_id text not null references companies (id) on delete cascade,
  user_id text not null references "user" (id) on delete cascade,
  primary key (company_id, user_id)
);

create table geo_provinces (
  id text primary key,
  name text not null
);

create table geo_cantons (
  id text primary key,
  province_id text not null references geo_provinces (id),
  name text not null
);

create table locations (
  id text primary key,
  company_id text not null references companies (id) on delete cascade,
  label text not null,
  address text not null,
  province_id text not null references geo_provinces (id),
  canton_id text not null references geo_cantons (id),
  notes text,
  phone text,
  postal_code text,
  latitude real check (latitude is null or (latitude >= -90 and latitude <= 90)),
  longitude real check (longitude is null or (longitude >= -180 and longitude <= 180)),
  created_at text not null,
  check ((latitude is null) = (longitude is null))
);

create table equipment_models (
  id text primary key,
  brand text not null default 'Ricoh',
  family text not null,
  name text not null,
  ppm integer not null,
  formats_json text not null default '[]',
  android integer not null default 0,
  duplex_scanner integer not null default 0,
  finisher integer not null default 0,
  title text not null default '',
  bullets_json text not null default '[]',
  description text not null default '',
  image_keys_json text not null default '[]',
  datasheet_key text
);

create table equipment (
  id text primary key,
  company_id text not null references companies (id) on delete cascade,
  model_id text not null references equipment_models (id),
  serial text not null unique,
  status text not null default 'operational' check (status in ('operational', 'attention', 'down')),
  contract_preventive integer not null default 0,
  next_preventive_at text,
  created_at text not null
);

create table technicians (
  user_id text primary key references "user" (id) on delete cascade,
  specialty text not null default 'Ricoh',
  last_assigned_at text,
  active integer not null default 1,
  face_photo_key text not null default '',
  canton_ids_json text not null default '[]'
);

create table tickets (
  id text primary key,
  number text not null unique,
  type text not null check (type in ('corrective', 'preventive', 'supplies')),
  company_id text not null references companies (id),
  location_id text not null references locations (id),
  equipment_id text not null references equipment (id),
  visit_status text check (visit_status is null or visit_status in (
    'requested', 'scheduled', 'en_route', 'on_site', 'completed', 'cancelled'
  )),
  supply_status text check (supply_status is null or supply_status in (
    'requested', 'preparing', 'dispatched', 'delivered', 'cancelled'
  )),
  suggested_technician_id text references technicians (user_id),
  technician_id text references technicians (user_id),
  scheduled_at text,
  notes text,
  urgency text check (urgency is null or urgency in ('normal', 'urgent')),
  request_photos_json text not null default '[]',
  location_snapshot_json text,
  parts_bringing_json text not null default '[]',
  created_by text references "user" (id),
  created_at text not null,
  updated_at text not null,
  check (
    (type in ('corrective', 'preventive') and visit_status is not null and supply_status is null)
    or (type = 'supplies' and supply_status is not null and visit_status is null)
  )
);

create table ticket_events (
  id text primary key,
  ticket_id text not null references tickets (id) on delete cascade,
  status text not null,
  at text not null,
  actor_id text references "user" (id),
  note text
);

create table service_reports (
  ticket_id text primary key references tickets (id) on delete cascade,
  symptom text not null,
  work_done text not null,
  parts text not null,
  counter_copies integer not null,
  minutes integer not null,
  photos_json text not null default '[]',
  signature_path text not null,
  pdf_path text,
  created_at text not null
);

create table supply_products (
  id text primary key,
  sku text not null unique,
  name text not null,
  category text not null default 'general' check (category in ('toner', 'drum', 'kit', 'paper', 'parts', 'general')),
  description text not null default '',
  compatible_model_ids_json text not null default '[]',
  unit text not null default 'u',
  active integer not null default 1,
  image_key text,
  datasheet_key text,
  created_by text references "user" (id) on delete set null,
  created_at text not null,
  updated_at text not null
);

create table ticket_supply_lines (
  id text primary key,
  ticket_id text not null references tickets (id) on delete cascade,
  product_id text not null references supply_products (id),
  product_sku text not null default '',
  product_name text not null,
  quantity integer not null check (quantity > 0),
  created_at text not null
);

create table equipment_notes (
  id text primary key,
  equipment_id text not null references equipment (id) on delete cascade,
  ticket_id text references tickets (id) on delete set null,
  body text not null,
  author_id text references "user" (id),
  author_name text not null default '',
  author_role text not null check (author_role in ('supervisor', 'technician')),
  created_at text not null
);

create table file_assets (
  id text primary key,
  ticket_id text references tickets (id) on delete cascade,
  kind text not null check (kind in (
    'photo', 'signature', 'pdf', 'model_photo', 'product_datasheet',
    'model_datasheet', 'product_photo', 'tech_face'
  )),
  r2_key text not null unique,
  content_type text not null,
  byte_size integer,
  uploaded_by text references "user" (id),
  created_at text not null
);

create table announcements (
  id text primary key,
  template text not null default 'custom' check (template in ('new_printer', 'discount', 'maintenance', 'custom')),
  title text not null,
  body text not null,
  audience text not null default 'all' check (audience in ('all', 'natural', 'juridica')),
  recipient_count integer not null default 0,
  link_kind text not null default '' check (link_kind in ('', 'model', 'product')),
  link_id text not null default '',
  created_by text references "user" (id),
  created_at text not null
);

create table device_push_tokens (
  id text primary key,
  user_id text not null references "user" (id) on delete cascade,
  token text not null,
  platform text not null default 'unknown' check (platform in ('ios', 'android', 'web', 'unknown')),
  enabled integer not null default 1,
  updated_at text not null,
  created_at text not null,
  unique (user_id, token)
);

create table technician_locations (
  technician_id text primary key references technicians (user_id) on delete cascade,
  latitude real not null check (latitude >= -90 and latitude <= 90),
  longitude real not null check (longitude >= -180 and longitude <= 180),
  accuracy real,
  ticket_id text references tickets (id) on delete set null,
  updated_at text not null
);

create table route_plans (
  plan_date text primary key,
  status text not null check (status in ('draft', 'published')),
  published_at text,
  groups_json text not null default '[]',
  unassigned_json text not null default '[]'
);

create index tickets_company_idx on tickets (company_id);
create index tickets_technician_idx on tickets (technician_id);
create index ticket_events_ticket_idx on ticket_events (ticket_id);
create index device_push_tokens_user_idx on device_push_tokens (user_id);
