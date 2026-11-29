// =====================================================================
// API.js - the ONLY file that talks to the backend (Supabase).
// Every screen imports functions from here instead of calling Supabase
// directly, so all backend operations live in one place.
//
// Config comes from .env (see .env.example):
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
// =====================================================================

import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase = isConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,     // keep the user logged in across reloads
        autoRefreshToken: true,   // refresh the JWT before it expires
        detectSessionInUrl: true, // handle the email-confirmation redirect
      },
    })
  : null;

// ---------- error helper ----------
// Turns database / auth errors into messages a player understands.
export function friendlyError(error) {
  if (!error) return "";
  const msg = error.message || String(error);
  const code = error.code;

  if (code === "23P01" || msg.includes("bookings_no_overlap"))
    return "Someone just booked that slot. Please pick another time.";
  if (msg.includes("bookings_opening_hours")) return "Courts are open 7:00 AM to 11:00 PM only.";
  if (msg.includes("bookings_valid_duration")) return "A game must be 60 or 90 minutes.";
  if (msg.includes("bookings_on_half_hour")) return "Games start on the hour or half hour.";
  if (code === "42501" || msg.includes("row-level security"))
    return "You can't do that. Bookings must be your own, in the future and within 14 days.";
  if (msg.includes("Invalid login credentials")) return "Wrong email or password.";
  if (msg.includes("Email not confirmed")) return "Please confirm your email first (check your inbox).";
  if (msg.includes("User already registered")) return "An account with this email already exists. Log in instead.";
  if (msg.toLowerCase().includes("password should be")) return "Password must be at least 6 characters.";
  if (msg.includes("Failed to fetch")) return "Network problem. Check your internet connection.";
  return msg; // e.g. "You already have 2 upcoming bookings..." from our trigger
}

function unwrap({ data, error }) {
  if (error) throw new Error(friendlyError(error));
  return data;
}

// =====================================================================
// AUTH
// =====================================================================

/** Create an account. full_name is stored in the profile by a DB trigger. */
export async function signUp({ email, password, fullName }) {
  const data = unwrap(
    await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim() },
        emailRedirectTo: window.location.origin,
      },
    }),
  );
  // If email confirmation is ON in Supabase, there is no session yet.
  return { user: data.user, session: data.session, needsConfirmation: !data.session };
}

/** Log in with email + password. */
export async function signIn({ email, password }) {
  return unwrap(await supabase.auth.signInWithPassword({ email: email.trim(), password }));
}

/** Log out and clear the stored session. */
export async function signOut() {
  unwrap(await supabase.auth.signOut());
}

/** Current session (or null) - used when the app first loads. */
export async function getSession() {
  const data = unwrap(await supabase.auth.getSession());
  return data.session;
}

/** Subscribe to login / logout / token refresh. Returns an unsubscribe function. */
export function onAuthChange(callback) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => callback(session));
  return () => data.subscription.unsubscribe();
}

// =====================================================================
// PROFILES
// =====================================================================

/** The logged-in user's profile (RLS only returns your own row). */
export async function getMyProfile() {
  return unwrap(await supabase.from("profiles").select("id, full_name, phone, created_at").maybeSingle());
}

/** Update your name / phone. */
export async function updateMyProfile(userId, { fullName, phone }) {
  return unwrap(
    await supabase
      .from("profiles")
      .update({ full_name: fullName.trim(), phone: phone?.trim() || null })
      .eq("id", userId)
      .select("id, full_name, phone, created_at")
      .single(),
  );
}

// =====================================================================
// COURTS
// =====================================================================

/** All courts (active and inactive). */
export async function getCourts() {
  return unwrap(
    await supabase.from("courts").select("id, name, description, is_indoor, is_active").order("id"),
  );
}

// =====================================================================
// AVAILABILITY
// =====================================================================

/**
 * Taken time ranges for every court between two moments.
 * Returns [{ court_id, start_at, end_at }] - never who booked them.
 */
export async function getAvailability(from, to) {
  return unwrap(
    await supabase.rpc("get_court_availability", {
      p_from: new Date(from).toISOString(),
      p_to: new Date(to).toISOString(),
    }),
  );
}

// =====================================================================
// BOOKINGS
// =====================================================================

const BOOKING_FIELDS =
  "id, court_id, start_at, end_at, players, status, notes, created_at, cancelled_at, courts(name)";

/** Your bookings, newest first. */
export async function getMyBookings() {
  return unwrap(await supabase.from("bookings").select(BOOKING_FIELDS).order("start_at", { ascending: false }));
}

/** Book a court. user_id is filled in by the database (default auth.uid()). */
export async function createBooking({ courtId, startAt, endAt, players, notes }) {
  return unwrap(
    await supabase
      .from("bookings")
      .insert({
        court_id: courtId,
        start_at: new Date(startAt).toISOString(),
        end_at: new Date(endAt).toISOString(),
        players,
        notes: notes?.trim() || null,
      })
      .select(BOOKING_FIELDS)
      .single(),
  );
}

/** Cancel one of your upcoming bookings (frees the slot). */
export async function cancelBooking(bookingId) {
  const data = unwrap(
    await supabase.from("bookings").update({ status: "cancelled" }).eq("id", bookingId).select("id"),
  );
  if (!data?.length) throw new Error("This booking can't be cancelled (it may have already started).");
  return data[0];
}

/** Remove a cancelled or finished booking from your history. */
export async function deleteBooking(bookingId) {
  const data = unwrap(await supabase.from("bookings").delete().eq("id", bookingId).select("id"));
  if (!data?.length) throw new Error("Only cancelled or finished bookings can be removed.");
  return data[0];
}

// =====================================================================
// AI ASSISTANT (Supabase Edge Function -> Gemini)
// =====================================================================

/**
 * Send a plain-English request ("tomorrow evening, 90 min") to the
 * booking-assistant edge function. The Gemini key lives in Supabase
 * secrets, never here. Returns { reply, understood, suggestions[] }.
 */
export async function askAssistant(message) {
  const { data, error } = await supabase.functions.invoke("booking-assistant", {
    body: { message },
  });
  if (error) {
    // Try to read the error message the function sent back
    let detail = error.message;
    try {
      const body = await error.context?.json?.();
      if (body?.error) detail = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(detail || "The assistant is unavailable right now.");
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
