# Database design and RLS policies (cheat sheet for the viva)

SQL files: `supabase/migrations/001_schema.sql` (tables, constraints, triggers) and `002_rls_policies.sql` (RLS).

## Tables (3 of the 3 allowed)

| Table | Purpose | Key constraints |
|---|---|---|
| `profiles` | The users table. One row per account, `id` = `auth.users.id`. No role column. | PK/FK to `auth.users` with `on delete cascade`; name 2–60 chars; phone format check |
| `courts` | Bookable courts. | Unique name; `is_active` flag to close a court |
| `bookings` | One player's reservation of one court for one slot. | FKs to `profiles` and `courts`; 60/90 min; starts on :00/:30; inside 07:00–23:00 PKT; 2–4 players; status `confirmed`/`cancelled`; **exclusion constraint against overlaps** |

### How double booking is prevented

```sql
constraint bookings_no_overlap
  exclude using gist (court_id with =, tstzrange(start_at, end_at, '[)') with &&)
  where (status = 'confirmed')
```

"No two confirmed rows may have the **same court** AND **overlapping time ranges**." The database checks this atomically, so even if two people click the same slot at the same millisecond, one insert fails with error `23P01` and the app says *"Someone just booked that slot."* The `[)` range means 10:00–11:00 and 11:00–12:00 don't clash (back-to-back games are fine). Cancelled bookings are ignored, so cancelling frees the slot. `btree_gist` is the extension that lets an integer (`court_id`) and a range be in one GiST index.

### Triggers and functions

| Name | What it does | Why |
|---|---|---|
| `handle_new_user()` | After a row is added to `auth.users`, creates the matching `profiles` row using the name sent at sign-up | Keeps users and profiles in sync automatically |
| `check_booking_rules()` | Before insert: court must be active; player may not already have 2 upcoming bookings | Fair use, which a CHECK constraint can't do (needs other rows) |
| `set_cancelled_at()` | Stamps `cancelled_at` when status changes to cancelled | Audit trail |
| `get_court_availability(from, to)` | Returns `court_id, start_at, end_at` of confirmed bookings in a range (max 15 days) | Players need to see taken slots, but RLS hides other people's bookings. This returns **only times**, never who booked, so privacy is kept. `security definer` lets it read past RLS; it is only executable by signed-in users |

### Column privileges (work together with RLS)

RLS decides **which rows**; `GRANT` decides **which columns**.
- `profiles`: users can only UPDATE `full_name` and `phone` (not `id`, not `created_at`).
- `bookings`: users can only UPDATE `status`. Court, time and owner can never be changed; cancel and rebook instead.
- `anon` (logged-out) has no access to any table.

## RLS policies – one per CRUD operation per table

`using (...)` = which **existing** rows the operation can see/touch.
`with check (...)` = what a **new or changed** row must look like.
`(select auth.uid())` = the logged-in user's id (wrapped in `select` so Postgres computes it once per query).

### profiles

| Op | Policy | Rule | Reason |
|---|---|---|---|
| SELECT | `profiles_select_own` | `id = auth.uid()` | Names and phones are private. No feature needs to show other players' details. |
| INSERT | `profiles_insert_own` | check `id = auth.uid()` | The trigger normally creates it; if the client ever inserts, it can only be its own profile. |
| UPDATE | `profiles_update_own` | using + check `id = auth.uid()` | Edit only yourself, and you can't change the row to belong to someone else. |
| DELETE | `profiles_delete_none` | `false` | Profile lives as long as the auth account. Deleting the auth user cascades. |

### courts

| Op | Policy | Rule | Reason |
|---|---|---|---|
| SELECT | `courts_select_signed_in` | `true` (authenticated) | Every player must see the courts to book. |
| INSERT | `courts_insert_none` | `false` | No admin role exists, so no player can add courts. Maintainer uses the dashboard. |
| UPDATE | `courts_update_none` | `false` | Same: players can't rename or close courts. |
| DELETE | `courts_delete_none` | `false` | Same, and the FK `on delete restrict` protects booking history too. |

### bookings

| Op | Policy | Rule | Reason |
|---|---|---|---|
| SELECT | `bookings_select_own` | `user_id = auth.uid()` | You only see your bookings. Availability comes from `get_court_availability()` without personal data. |
| INSERT | `bookings_insert_own_future` | check: `user_id = auth.uid()` AND `status = 'confirmed'` AND `start_at > now()` AND `start_at < now() + 14 days` | Can't book for someone else, can't book in the past, can't hoard slots far ahead, can't insert a pre-cancelled row. |
| UPDATE | `bookings_update_cancel_own_future` | using: own, still confirmed, not started. check: still own AND `status = 'cancelled'` | The only allowed update is cancelling your own upcoming booking. You can't "un-cancel" (which could bypass the 2-booking limit) or cancel someone else's. |
| DELETE | `bookings_delete_own_inactive` | own AND (`cancelled` OR `end_at <= now()`) | Clean up your history, but you can't delete an active future booking; cancel it first so the change is recorded. |

### Who bypasses RLS?

The SQL editor / dashboard (`postgres` role) and the `service_role` key. The service-role key is never used in the frontend or the edge function; the edge function uses the **player's own JWT**, so RLS applies to it too.

## Tested

`supabase/tests/rls_test.sql` was run on a local Postgres 16 with a stub of Supabase's auth schema. Verified:
- own profile visible (1 row), other user's hidden; editing `id` → permission denied
- inserting a court → RLS violation
- booking for another user, or in the past → RLS violation
- 45-min game, 22:30–00:00 game, 10:15 start → check constraint violations
- 3rd upcoming booking → "You already have 2 upcoming bookings"
- overlapping booking by another user → exclusion constraint `23P01`; back-to-back booking → OK
- other user can't see, cancel or delete your booking (0 rows)
- availability shows only times; range > 15 days returns nothing
- deleting an active booking → 0 rows; changing its time → permission denied
- cancel → OK and `cancelled_at` set; un-cancel → 0 rows; delete cancelled → OK
- signed-out (`anon`) → permission denied on tables and the availability function
- sign-up with no name and a 1-letter email still gets a valid profile ("Player")
