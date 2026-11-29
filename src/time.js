// Time helpers. The court is in Pakistan, so every date/time the player
// sees is Asia/Karachi (UTC+5, no daylight saving), wherever they are.
export const TZ = "Asia/Karachi";
const OFFSET_MIN = 5 * 60;
export const OPEN_MIN = 7 * 60;   // 07:00
export const CLOSE_MIN = 23 * 60; // 23:00
export const MAX_DAYS_AHEAD = 14;

export function todayLocal() {
  return new Date(Date.now() + OFFSET_MIN * 60_000).toISOString().slice(0, 10);
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** "2026-11-30" + 600 minutes -> Date for 10:00 Pakistan time */
export function localToUtc(dateStr, minutes) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, minutes) - OFFSET_MIN * 60_000);
}

export function minutesLabel(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function fmtTime(iso) {
  return new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function fmtDate(iso) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
}

export function fmtDayChip(dateStr) {
  const d = localToUtc(dateStr, 12 * 60);
  const wd = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short" }).format(d);
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short" }).format(d);
  return { wd, day };
}

/** All possible start times (minutes after midnight) for a given duration. */
export function slotStarts(duration) {
  const out = [];
  for (let t = OPEN_MIN; t + duration <= CLOSE_MIN; t += 30) out.push(t);
  return out;
}
