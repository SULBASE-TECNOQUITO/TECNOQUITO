create table if not exists notifications (
  id text primary key,
  user_id text not null references "user" (id) on delete cascade,
  kind text not null default 'ticket_created',
  title text not null,
  body text not null default '',
  ticket_id text references tickets (id) on delete cascade,
  read_at text,
  created_at text not null
);

create index if not exists notifications_user_created_idx on notifications (user_id, created_at desc);
create index if not exists notifications_user_read_idx on notifications (user_id, read_at, created_at desc);
