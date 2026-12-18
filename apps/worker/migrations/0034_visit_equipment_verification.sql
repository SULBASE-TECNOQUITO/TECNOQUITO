alter table tickets add column equipment_verification_required integer not null default 0;
alter table tickets add column equipment_verified_at text;
alter table tickets add column original_equipment_id text references equipment(id);
