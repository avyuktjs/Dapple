-- Run this in the Supabase SQL editor to create Dapple Music's tables.
-- Safe to re-run: every statement is idempotent.

create table if not exists favorites (
  user_id    text not null,
  track_id   text not null,
  payload    jsonb not null,
  created_at bigint not null,
  primary key (user_id, track_id)
);

create table if not exists playlists (
  id         text primary key,
  user_id    text not null,
  name       text not null,
  created_at bigint not null,
  artwork    text
);
alter table playlists add column if not exists artwork text;

create table if not exists playlist_items (
  playlist_id text not null,
  track_id    text not null,
  payload     jsonb not null,
  position    bigint not null,
  primary key (playlist_id, track_id)
);

create table if not exists history (
  id        bigserial primary key,
  user_id   text not null,
  track_id  text not null,
  payload   jsonb not null,
  played_at bigint not null
);

create table if not exists settings (
  key   text primary key,
  value text not null
);

-- Helpful indexes
create index if not exists favorites_user_idx on favorites(user_id, created_at desc);
create index if not exists playlists_user_idx on playlists(user_id, created_at desc);
create index if not exists history_user_idx on history(user_id, played_at desc);

-- All access goes through Dapple's server using the service-role key.
-- Enabling RLS with no policies blocks the public anon key entirely, so these
-- tables can never be read or written directly from a browser.
alter table favorites enable row level security;
alter table playlists enable row level security;
alter table playlist_items enable row level security;
alter table history enable row level security;
alter table settings enable row level security;

-- Some Supabase projects no longer grant new tables to the API roles
-- automatically, so grant the server role explicitly.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all routines in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on routines to service_role;
