-- Chronicles prototype schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.universes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  theme text not null,
  world_minutes integer not null default 480,
  world_active_since timestamptz,
  global_state jsonb not null default '{"events":[]}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  universe_id uuid not null references public.universes(id) on delete cascade,
  name text not null,
  location text not null default 'Lokasi awal',
  online boolean not null default false,
  character jsonb not null default '{"hp":100,"gold":10,"inventory":[]}'::jsonb,
  story jsonb not null default '{"chapter":1,"scene":{},"history":[]}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists players_universe_idx on public.players(universe_id);
alter table public.universes enable row level security;
alter table public.players enable row level security;

-- Prototype policies: open access for testing only. Add authentication and strict
-- per-universe authorization before public production launch.
create policy "prototype universe read" on public.universes for select using (true);
create policy "prototype universe insert" on public.universes for insert with check (true);
create policy "prototype universe update" on public.universes for update using (true) with check (true);
create policy "prototype player read" on public.players for select using (true);
create policy "prototype player insert" on public.players for insert with check (true);
create policy "prototype player update" on public.players for update using (true) with check (true);

-- Enable Realtime for player and universe changes if you want database change feeds.
alter publication supabase_realtime add table public.players;
alter publication supabase_realtime add table public.universes;
