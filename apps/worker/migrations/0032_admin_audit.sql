create table if not exists admin_audit (
  id text primary key not null,
  actor_user_id text not null,
  action text not null,
  target_user_id text,
  meta_json text,
  created_at text not null
);

create index if not exists admin_audit_actor_created_idx on admin_audit (actor_user_id, created_at);
create index if not exists admin_audit_target_action_idx on admin_audit (target_user_id, action, created_at);