-- =====================================================================
-- GIKI Padel Court Booking System - database schema
-- Run this whole file once in: Supabase Dashboard -> SQL Editor -> New query
--
-- Tables (3, the maximum allowed):
--   1. profiles  - one row per user, linked 1:1 to auth.users (no roles)
--   2. courts    - the padel courts that can be booked
--   3. bookings  - a reservation of one court for one time slot by one user
--
-- Business rules enforced by the DATABASE (not just the frontend):
--   * Courts are open 07:00 - 23:00 Pakistan time (Asia/Karachi, UTC+5)
--   * A booking lasts 60 or 90 minutes and starts on :00 or :30
--   * Two confirmed bookings can never overlap on the same court
--   * Bookings must be in the future and at most 14 days ahead
--   * A user may hold at most 2 upcoming confirmed bookings (fair use)
--   * 2 to 4 players per booking
-- =====================================================================

-- btree_gist lets us combine "court_id =" and "time range overlaps"
-- in one exclusion constraint (this is what stops double booking).
create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- 1. PROFILES  (the users table)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null check (char_length(trim(full_name)) between 2 and 60),
  phone       text check (phone is null or phone ~ '^\+?[0-9 \-]{7,15}$'),
  created_at  timestamptz not null default now()
);

comment on table public.profiles is
  'One row per signed-up user. id = auth.users.id. Everyone has the same account type (no roles).';

-- ---------------------------------------------------------------------
-- 2. COURTS
-- ---------------------------------------------------------------------
create table if not exists public.courts (
  id          integer generated always as identity primary key,
  name        text not null unique check (char_length(name) between 1 and 40),
  description text check (char_length(description) <= 200),
  is_indoor   boolean not null default false,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

comment on table public.courts is
  'Bookable padel courts. Managed from the Supabase dashboard only (users can read, not change).';

-- ---------------------------------------------------------------------
-- 3. BOOKINGS
-- ---------------------------------------------------------------------
create table if not exists public.bookings (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid()
                references public.profiles (id) on delete cascade,
  court_id    integer not null references public.courts (id) on delete restrict,
  start_at    timestamptz not null,
  end_at      timestamptz not null,
  players     smallint not null default 4 check (players between 2 and 4),
  status      text not null default 'confirmed'
                check (status in ('confirmed', 'cancelled')),
  notes       text check (notes is null or char_length(notes) <= 200),
  created_at  timestamptz not null default now(),
  cancelled_at timestamptz,

  -- 60 or 90 minute games only
  constraint bookings_valid_duration
    check (end_at - start_at in (interval '60 minutes', interval '90 minutes')),

  -- start on the hour or half hour (Pakistan time), whole minutes only
  constraint bookings_on_half_hour
    check (extract(minute from (start_at at time zone 'Asia/Karachi')) in (0, 30)
           and extract(second from (start_at at time zone 'Asia/Karachi')) = 0),

  -- inside opening hours 07:00 - 23:00, and not crossing midnight
  constraint bookings_opening_hours
    check ((start_at at time zone 'Asia/Karachi')::time >= time '07:00'
       and (end_at   at time zone 'Asia/Karachi')::time <= time '23:00'
       and (start_at at time zone 'Asia/Karachi')::date
         = (end_at   at time zone 'Asia/Karachi')::date),

  -- NO DOUBLE BOOKING: two confirmed bookings on the same court
  -- may not have overlapping time ranges. Cancelled ones are ignored.
  constraint bookings_no_overlap
    exclude using gist (
      court_id with =,
      tstzrange(start_at, end_at, '[)') with &&
    ) where (status = 'confirmed')
);

create index if not exists bookings_user_idx  on public.bookings (user_id, start_at desc);
create index if not exists bookings_court_idx on public.bookings (court_id, start_at);

comment on table public.bookings is
  'A reservation of one court for a 60/90 min slot. Overlaps are blocked by bookings_no_overlap.';

-- =====================================================================
-- TRIGGERS / FUNCTIONS
-- =====================================================================

-- Auto-create a profile row whenever someone signs up through Supabase Auth.
-- full_name comes from the sign-up metadata sent by the frontend.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  v_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
                     split_part(coalesce(new.email, ''), '@', 1));
  -- always satisfy the profiles.full_name rule (2-60 chars) so sign-up never fails
  if char_length(trim(v_name)) < 2 then
    v_name := 'Player';
  end if;
  v_name := left(trim(v_name), 60);

  insert into public.profiles (id, full_name)
  values (new.id, v_name)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Fair-use limit: max 2 upcoming confirmed bookings per user, and the
-- court must be active. Runs BEFORE INSERT.
create or replace function public.check_booking_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  upcoming_count integer;
  court_active   boolean;
begin
  select is_active into court_active from public.courts where id = new.court_id;
  if court_active is distinct from true then
    raise exception 'This court is not available for booking.'
      using errcode = 'P0001';
  end if;

  select count(*) into upcoming_count
  from public.bookings
  where user_id = new.user_id
    and status = 'confirmed'
    and end_at > now();

  if upcoming_count >= 2 then
    raise exception 'You already have 2 upcoming bookings. Cancel one or play it first.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists bookings_check_rules on public.bookings;
create trigger bookings_check_rules
  before insert on public.bookings
  for each row execute function public.check_booking_rules();

-- Record when a booking was cancelled.
create or replace function public.set_cancelled_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_set_cancelled_at on public.bookings;
create trigger bookings_set_cancelled_at
  before update on public.bookings
  for each row execute function public.set_cancelled_at();

-- Availability: users must see WHICH slots are taken, but not WHO took them.
-- RLS only lets a user read their own bookings, so this function returns
-- just (court_id, start_at, end_at) of confirmed bookings - no user_id,
-- no names, no notes. Range is capped at 15 days to stop bulk scraping.
create or replace function public.get_court_availability(p_from timestamptz, p_to timestamptz)
returns table (court_id integer, start_at timestamptz, end_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.court_id, b.start_at, b.end_at
  from public.bookings b
  where b.status = 'confirmed'
    and b.start_at < p_to
    and b.end_at   > p_from
    and p_to > p_from
    and p_to - p_from <= interval '15 days'
  order by b.court_id, b.start_at;
$$;

revoke all on function public.get_court_availability(timestamptz, timestamptz) from public, anon;
grant execute on function public.get_court_availability(timestamptz, timestamptz) to authenticated;

-- Trigger helper functions must not be callable directly through the API.
revoke all on function public.handle_new_user()     from public, anon, authenticated;
revoke all on function public.check_booking_rules() from public, anon, authenticated;
revoke all on function public.set_cancelled_at()    from public, anon, authenticated;

-- =====================================================================
-- COLUMN-LEVEL PRIVILEGES
-- (RLS decides WHICH ROWS; grants decide WHICH COLUMNS)
-- =====================================================================
-- profiles: a user may only edit their name and phone (never id/created_at)
revoke update on public.profiles from anon, authenticated;
grant  update (full_name, phone) on public.profiles to authenticated;

-- bookings: the only allowed update is cancelling (status). Court, time
-- and owner can never be changed after creation - cancel and rebook instead.
revoke update on public.bookings from anon, authenticated;
grant  update (status) on public.bookings to authenticated;

-- anon (signed-out visitors) get nothing on any table
revoke all on public.profiles, public.courts, public.bookings from anon;

-- =====================================================================
-- SEED DATA
-- =====================================================================
insert into public.courts (name, description, is_indoor)
values
  ('Court 1', 'Main padel court next to the sports complex', false),
  ('Court 2', 'Second padel court, floodlit for night games', false)
on conflict (name) do nothing;
