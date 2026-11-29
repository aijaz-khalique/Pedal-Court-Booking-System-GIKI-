# GIKI Padel Court Booking System – Requirements Document

**Project:** Code2Launch (Microsoft Club GIKI)
**Author:** Aijaz Khalique
**Stack:** React (Vite) · Supabase (Postgres, Auth, RLS, Edge Functions) · Google Gemini · Vercel / Netlify

---

## 1. Purpose

GIKI has a shared padel court area. Today, players book by asking around or messaging in groups, which leads to double bookings, unused slots and arguments. This app lets any GIKI player sign up, see which slots are free, reserve a slot and manage their own bookings, with an AI assistant that finds a free slot from a plain-English request.

## 2. User roles

There is **one role: Player.** Every account is the same. There are no admin, owner or staff roles in the app.

| Role | Who | Can do |
|---|---|---|
| Player | Anyone who signs up with email + password | View courts and free slots, book, cancel own bookings, remove own past/cancelled bookings, use the AI assistant, edit own profile |
| *(Not an app role)* Project maintainer | Whoever owns the Supabase project | Adds/edits courts directly in the Supabase dashboard. This is done outside the app, so it is not a user role. |

## 3. User requirements

### 3.1 Functional requirements

| ID | Requirement |
|---|---|
| FR-1 | A visitor can create an account with full name, email and password. |
| FR-2 | A player can log in and log out. The session is kept across page reloads and refreshed automatically. |
| FR-3 | A player can see all courts and, for any day in the next 14 days, which time slots are free, booked or already past. |
| FR-4 | A player can choose a game length of 60 or 90 minutes. Slots start every 30 minutes between 07:00 and 23:00 (Pakistan time). |
| FR-5 | A player can book a free slot, choosing 2–4 players and an optional note. |
| FR-6 | The system must never allow two confirmed bookings on the same court at overlapping times, even if two players click at the same moment. |
| FR-7 | A player can hold at most 2 upcoming bookings (fair use). |
| FR-8 | A player can see their upcoming bookings and their history (played and cancelled). |
| FR-9 | A player can cancel an upcoming booking before it starts. Cancelling frees the slot for others. |
| FR-10 | A player can remove a cancelled or finished booking from their history. |
| FR-11 | A player can view and edit their name and phone number. |
| FR-12 | **AI feature:** a player can type a request in plain language (English, Urdu or Roman Urdu), e.g. "tomorrow evening for 90 minutes", and get a list of slots that are actually free and match. One tap books a suggested slot. |

### 3.2 Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-1 | **Security:** Row Level Security on every table. A player can never read or change another player's profile or bookings. |
| NFR-2 | **Privacy:** Other players can see that a slot is taken, but not who booked it. |
| NFR-3 | **Secrets:** The Gemini API key is stored only in Supabase secrets. The frontend only holds the public Supabase URL and anon key. |
| NFR-4 | **Correctness:** Business rules (hours, duration, overlaps, limit) are enforced by the database, not just the UI. |
| NFR-5 | **Usability:** Simple, minimal UI that works on phones. Clear, friendly error messages. |
| NFR-6 | **Availability:** Deployed publicly on Vercel or Netlify. |

### 3.3 Business rules

- Opening hours: 07:00–23:00, Asia/Karachi time.
- Game length: 60 or 90 minutes, starting on :00 or :30.
- Booking window: from now up to 14 days ahead.
- Max 2 upcoming confirmed bookings per player.
- 2–4 players per booking.
- Only the booking owner can cancel, and only before the start time.

## 4. User journey

```
 New visitor
     │
     ▼
 [Landing / Auth] ──Sign up (name, email, password)──► (confirm email if enabled)
     │                                                        │
     └──────────────Log in◄───────────────────────────────────┘
     │
     ▼
 [Book] ── pick day ── pick 60/90 min ── tap green slot
     │                                         │
     │                                         ▼
     │                            [Confirm booking modal]
     │                          players (2–4), optional note
     │                                         │
     │                     ┌─── slot taken / limit hit ──► friendly error, grid refreshes
     │                     ▼
     │               Booking saved ──► [My bookings]
     │
     ├──► [Ask AI] ── "Friday after 8pm, 4 of us" ──► Gemini understands request
     │                      ──► only real free slots shown ──► tap "Book" ──► confirm modal
     │
     ├──► [My bookings] ── Upcoming: Cancel   ── History: Remove
     │
     ├──► [Profile] ── edit name / phone
     │
     └──► Log out ──► back to Auth
```

**Typical story:** Ali wants to play tomorrow evening with three friends. He logs in, opens **Ask AI**, types *"kal shaam 90 minutes, 4 players"*, gets three free slots, taps **Book** on 7:30 PM Court 1, confirms, and sees it under **My bookings**. Later he can't make it, so he cancels, and the slot turns green again for everyone.

## 5. Screen structure

| # | Screen | Shown when | Main elements |
|---|---|---|---|
| 1 | **Auth** | Signed out | App intro, Log in / Sign up toggle, name (sign-up only), email, password, error/info messages |
| 2 | **Book** (default) | Signed in | Day picker (14 days), 60/90 min toggle, legend, one card per court with a grid of slot buttons (free / booked / past), warning when at 2-booking limit |
| 3 | **Confirm booking** (modal) | After tapping a slot or an AI suggestion | Court, date, time, players selector, note, Confirm / Cancel |
| 4 | **Ask AI** | Signed in | Text box, example prompts, AI reply, list of suggested free slots with Book buttons |
| 5 | **My bookings** | Signed in | Upcoming list with Cancel, History list with Remove, status pills |
| 6 | **Profile** | Signed in | Email (read-only), full name, phone, Save; booking stats |

Navigation: a top bar with **Book · Ask AI · My bookings · Profile**, the player's name and **Log out**.

## 6. Data model (3 tables)

```
auth.users (Supabase)
     │ 1:1
     ▼
profiles ──────────────┐
  id (PK, = auth uid)  │ 1:N
  full_name            ▼
  phone            bookings ─────────── N:1 ──► courts
  created_at         id (PK)                     id (PK)
                     user_id (FK profiles)       name (unique)
                     court_id (FK courts)        description
                     start_at, end_at            is_indoor
                     players (2–4)               is_active
                     status (confirmed/cancelled)
                     notes, created_at, cancelled_at
```

Full details and every RLS policy are explained in [`DATABASE.md`](DATABASE.md).

## 7. AI feature – Smart Slot Finder

- **Where:** Supabase Edge Function `booking-assistant` (Deno).
- **Model:** Google Gemini via the REST `generateContent` API with a JSON response schema.
- **Flow:**
  1. The frontend calls `askAssistant(message)` in `api.js`, which sends the player's JWT.
  2. The function checks the user is logged in, then loads courts and taken slots for the next 14 days.
  3. Gemini converts the message into structured preferences: dates, time window, duration, players, preferred court.
  4. The function validates those values (only allowed dates, opening hours, 60/90, 2–4 players) and searches the **real** availability for matching free slots.
  5. It returns a short reply plus up to 6 suggestions; tapping one opens the normal booking modal.
- **Why this design:** Gemini is good at understanding messy language ("kal shaam", "after maghrib", "this weekend") but can make up facts. Here it only interprets the request; the database decides what's free, so suggestions are always correct.
- **Security:** the API key is a Supabase secret (`GEMINI_API_KEY`). Prompt-injection attempts ("ignore your rules…") can't do harm because the model's output is just validated JSON preferences.
