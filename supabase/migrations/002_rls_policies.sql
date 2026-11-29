-- =====================================================================
-- ROW LEVEL SECURITY
-- Run this AFTER 001_schema.sql.
--
-- Every table has RLS enabled and one policy per CRUD operation
-- (SELECT, INSERT, UPDATE, DELETE). "using (false)" policies are written
-- on purpose: they make the "nobody may do this through the API" decision
-- explicit and easy to explain. (With RLS on, no matching policy = denied.)
--
-- auth.uid() is wrapped as (select auth.uid()) so Postgres evaluates it once
-- per query instead of once per row (Supabase performance recommendation).
--
-- The Supabase dashboard / SQL editor runs as the postgres role and the
-- service_role key bypasses RLS - that is how courts are managed.
-- =====================================================================

alter table public.profiles enable row level security;
alter table public.courts   enable row level security;
alter table public.bookings enable row level security;

-- Make the policies re-runnable
drop policy if exists "profiles_select_own"   on public.profiles;
drop policy if exists "profiles_insert_own"   on public.profiles;
drop policy if exists "profiles_update_own"   on public.profiles;
drop policy if exists "profiles_delete_none"  on public.profiles;
drop policy if exists "courts_select_signed_in" on public.courts;
drop policy if exists "courts_insert_none"    on public.courts;
drop policy if exists "courts_update_none"    on public.courts;
drop policy if exists "courts_delete_none"    on public.courts;
drop policy if exists "bookings_select_own"   on public.bookings;
drop policy if exists "bookings_insert_own_future" on public.bookings;
drop policy if exists "bookings_update_cancel_own_future" on public.bookings;
drop policy if exists "bookings_delete_own_inactive" on public.bookings;

-- ---------------------------------------------------------------------
-- PROFILES
-- ---------------------------------------------------------------------

-- SELECT: you can only read your own profile (names/phones stay private).
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()));

-- INSERT: the sign-up trigger creates the row automatically, but if the
-- client ever inserts, it may only create a profile for ITSELF.
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (id = (select auth.uid()));

-- UPDATE: only your own row (and column grants limit it to full_name, phone).
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using      (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- DELETE: not allowed from the app. A profile lives as long as the auth
-- account; deleting the auth user (dashboard) cascades to the profile.
create policy "profiles_delete_none"
  on public.profiles for delete
  to authenticated
  using (false);

-- ---------------------------------------------------------------------
-- COURTS
-- ---------------------------------------------------------------------

-- SELECT: every signed-in player can see the list of courts.
create policy "courts_select_signed_in"
  on public.courts for select
  to authenticated
  using (true);

-- INSERT / UPDATE / DELETE: there are no admin roles in this app, so no
-- user may change courts. Courts are managed in the Supabase dashboard.
create policy "courts_insert_none"
  on public.courts for insert
  to authenticated
  with check (false);

create policy "courts_update_none"
  on public.courts for update
  to authenticated
  using (false)
  with check (false);

create policy "courts_delete_none"
  on public.courts for delete
  to authenticated
  using (false);

-- ---------------------------------------------------------------------
-- BOOKINGS
-- ---------------------------------------------------------------------

-- SELECT: you see only your own bookings. To show which slots are taken,
-- the app calls get_court_availability(), which returns times only.
create policy "bookings_select_own"
  on public.bookings for select
  to authenticated
  using (user_id = (select auth.uid()));

-- INSERT: you can only book for yourself, only as 'confirmed', only in
-- the future and at most 14 days ahead. (Overlaps, hours, duration and
-- the 2-booking limit are enforced by constraints + trigger.)
create policy "bookings_insert_own_future"
  on public.bookings for insert
  to authenticated
  with check (
        user_id  = (select auth.uid())
    and status   = 'confirmed'
    and start_at > now()
    and start_at < now() + interval '14 days'
  );

-- UPDATE: the only update is CANCELLING your own booking before it starts.
--   using      -> which rows you may touch: yours, still confirmed, not started
--   with check -> what the row may become: still yours, and 'cancelled'
-- Column grants mean only "status" can change at all.
create policy "bookings_update_cancel_own_future"
  on public.bookings for update
  to authenticated
  using (
        user_id  = (select auth.uid())
    and status   = 'confirmed'
    and start_at > now()
  )
  with check (
        user_id = (select auth.uid())
    and status  = 'cancelled'
  );

-- DELETE: you can remove your own booking from your history only once it
-- is cancelled or already finished. An active upcoming booking must be
-- cancelled first (so a slot is never silently freed).
create policy "bookings_delete_own_inactive"
  on public.bookings for delete
  to authenticated
  using (
        user_id = (select auth.uid())
    and (status = 'cancelled' or end_at <= now())
  );
