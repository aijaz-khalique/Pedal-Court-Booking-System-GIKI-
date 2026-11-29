# GIKI Padel – Court Booking System

Code2Launch project (Microsoft Club GIKI). Players sign up, see free slots, book a padel court, manage their bookings, and can ask an AI assistant (Gemini) to find a slot from a plain-English request.

**Live demo:** `https://YOUR-APP.vercel.app` ← replace after deploying

| | |
|---|---|
| Frontend | React 18 + Vite, plain CSS |
| Backend | Supabase: Postgres, Auth (email + password), Row Level Security, Edge Functions |
| AI | Google Gemini via the `booking-assistant` edge function |
| Hosting | Vercel or Netlify |

## Features

- Email/password sign-up, login, logout, persistent session
- 14-day slot grid per court, 60 or 90-minute games, 07:00–23:00 Pakistan time
- Database-level protection against double booking (exclusion constraint)
- Max 2 upcoming bookings per player; cancel before start; remove old ones from history
- **Ask AI:** "Friday after 8pm, 4 of us" → only genuinely free matching slots → one-tap booking
- RLS on all 3 tables with a policy for every CRUD operation

## Project structure

```
├── docs/
│   ├── REQUIREMENTS.md      # user requirements, roles, user journey, screens
│   └── DATABASE.md          # tables, constraints, every RLS policy explained
├── supabase/
│   ├── migrations/
│   │   ├── 001_schema.sql        # tables, constraints, triggers, seed courts
│   │   └── 002_rls_policies.sql  # RLS + policies
│   ├── functions/booking-assistant/index.ts   # Gemini edge function
│   └── tests/               # local RLS test (optional)
├── src/
│   ├── api.js               # ⭐ API client: every backend call lives here
│   ├── time.js              # Pakistan-time helpers
│   ├── App.jsx              # session handling + navigation
│   └── components/          # AuthPage, BookPage, BookingModal, AssistantPage, MyBookings, ProfilePage, Toast
├── .env.example
├── netlify.toml / vercel.json
```

## Put this project on your own GitHub

1. Create a new **empty** repository on GitHub (don't add a README, .gitignore or license).
2. In Terminal, inside this folder, run (use your own repo URL):
   ```bash
   git init
   git add .
   git commit -m "Padel Court Booking System - Code2Launch"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPO.git
   git push -u origin main
   ```
3. Then follow **Setup** below. `.env` is in `.gitignore`, so your keys never get uploaded.

---

## Setup (about 20 minutes)

### 1. Create the Supabase project
1. Go to [supabase.com](https://supabase.com) → **New project**. Pick a region close to Pakistan (e.g. Mumbai / Singapore).
2. **SQL Editor → New query** → paste all of `supabase/migrations/001_schema.sql` → **Run**.
3. New query → paste `supabase/migrations/002_rls_policies.sql` → **Run**.
4. Check **Table Editor**: you should see `profiles`, `courts` (2 rows) and `bookings`, each with an "RLS enabled" badge.

### 2. Auth settings
- **Authentication → Sign In / Providers → Email**: keep enabled.
  For a quick demo you can turn **Confirm email** off; if you leave it on, users must click the email link first.
- **Authentication → URL Configuration**: set **Site URL** to your deployed URL (later), and add `http://localhost:5173` to **Redirect URLs**.

### 3. Run the frontend locally
```bash
npm install
cp .env.example .env      # then fill in the two values
npm run dev               # http://localhost:5173
```
Get the values from **Project Settings → API** (or the **Connect** button):
- `VITE_SUPABASE_URL` = Project URL
- `VITE_SUPABASE_ANON_KEY` = the `anon` / publishable key (safe in the browser because RLS protects the data)

> Never put the `service_role` key or the Gemini key in `.env` for the frontend. `.env` is in `.gitignore`.

### 4. Gemini key + edge function
1. Get a key at [Google AI Studio](https://aistudio.google.com/apikey).
2. Install/link the Supabase CLI (no global install needed):
   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF   # the xxxx in https://xxxx.supabase.co
   ```
3. Store the key as a **Supabase secret** (it never touches the frontend or the repo):
   ```bash
   npx supabase secrets set GEMINI_API_KEY=your_gemini_key
   # optional: choose a model, default is gemini-flash-latest
   npx supabase secrets set GEMINI_MODEL=gemini-flash-latest
   ```
   (Or in the dashboard: **Edge Functions → Secrets**.)
4. Deploy the function:
   ```bash
   npx supabase functions deploy booking-assistant
   ```
   If the **Ask AI** tab returns *401 Invalid JWT* (happens on projects using the new JWT signing keys), redeploy with
   `npx supabase functions deploy booking-assistant --no-verify-jwt`. It's still secure: the function checks the user with `auth.getUser()` itself and rejects anyone not logged in.

   *No CLI?* Dashboard → **Edge Functions → Deploy a new function → Via editor**, name it `booking-assistant`, paste `index.ts`, deploy.

### 5. Deploy the frontend
**Vercel:** push to GitHub → [vercel.com/new](https://vercel.com/new) → import the repo (Vite is auto-detected) → **Environment Variables**: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` → **Deploy**.

**Netlify:** [app.netlify.com](https://app.netlify.com) → **Add new site → Import from Git** → build command `npm run build`, publish dir `dist` (already in `netlify.toml`) → **Site configuration → Environment variables**: add the same two → **Deploy**.

Vite bakes `VITE_*` variables in at build time, so **redeploy after changing them**.

Finally set the deployed URL as the **Site URL** in Supabase (step 2) so confirmation emails link to the live app.

### 6. Smoke test (live)
1. Sign up → you land on **Book** (or confirm email first).
2. Book tomorrow 6 PM, 60 min → it shows in **My bookings**.
3. Open the site in a private window, sign up as a second user → 6 PM is red for them; try booking 6:30 PM on the same court with 90 min → it's blocked.
4. **Ask AI**: "tomorrow evening for 90 minutes" → suggestions skip the taken slot.
5. Cancel the first booking → the slot turns green again.

## Managing courts

Players can't change courts (no admin role, by design). Add or close a court in **Table Editor → courts** (set `is_active = false` to close it).

## Optional: run the RLS tests locally
With a plain Postgres 16:
```bash
psql -f supabase/tests/local_auth_stub.sql -f supabase/migrations/001_schema.sql \
     -f supabase/migrations/002_rls_policies.sql -f supabase/tests/rls_test.sql
```
Each `\echo` line says what result to expect.
