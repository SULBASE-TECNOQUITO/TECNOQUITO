create table outbox (
  id text primary key,
  to_email text not null,
  subject text not null,
  body text not null,
  created_at text not null
);
