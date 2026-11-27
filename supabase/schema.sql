-- Run this in the Supabase SQL editor to create Dapple Music's tables.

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
  created_at bigint not null
);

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
