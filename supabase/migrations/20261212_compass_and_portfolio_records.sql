-- Applied 12 Dec 2026 to the shared Supabase project "Meshari Applications" (ref owrcahkigdriklkgvqha)
-- as tracked migration "compass_and_portfolio_records". Kept here for reference; don't run it again.

-- Daily Compass: to-dos, Mind, plans, wish list, day plans (kind 'items') and morning check-ins (kind 'checkins', id = date)
create table if not exists public.compass_records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('items','checkins')),
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);

-- Portfolio (read and written by Daily Compass and the Portfolio app):
-- holdings = positions, pf = fund values and USD->KWD rate, snaps = one total per day (id = date)
create table if not exists public.portfolio_records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('holdings','pf','snaps')),
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);

alter table public.compass_records enable row level security;
alter table public.portfolio_records enable row level security;

revoke all on public.compass_records, public.portfolio_records from anon, authenticated;
grant select, insert, update, delete on public.compass_records, public.portfolio_records to authenticated;
grant all on public.compass_records, public.portfolio_records to service_role;

create policy "compass owner only" on public.compass_records for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "trusted device only" on public.compass_records as restrictive for all to authenticated
  using ((select public.meshari_session_active())) with check ((select public.meshari_session_active()));

create policy "portfolio owner only" on public.portfolio_records for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "trusted device only" on public.portfolio_records as restrictive for all to authenticated
  using ((select public.meshari_session_active())) with check ((select public.meshari_session_active()));

-- Live updates between devices (Realtime applies the same policies)
alter publication supabase_realtime add table public.compass_records, public.portfolio_records;
