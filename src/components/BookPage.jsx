import { useEffect, useMemo, useState } from "react";
import { getAvailability } from "../api.js";
import { addDays, fmtDayChip, localToUtc, minutesLabel, slotStarts, todayLocal, MAX_DAYS_AHEAD } from "../time.js";

export default function BookPage({ courts, refreshKey, upcomingCount, onPick, notify }) {
  const today = todayLocal();
  const days = useMemo(() => Array.from({ length: MAX_DAYS_AHEAD }, (_, i) => addDays(today, i)), [today]);
  const [date, setDate] = useState(today);
  const [duration, setDuration] = useState(60);
  const [busy, setBusy] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  // Reload availability when the day changes, after a booking, and every minute
  useEffect(() => {
    let alive = true;
    setLoading(true);
    getAvailability(localToUtc(date, 0), localToUtc(addDays(date, 1), 0))
      .then((rows) => alive && setBusy(rows))
      .catch((e) => alive && notify(e.message, "error"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [date, refreshKey, tick, notify]);

  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  const busyRanges = useMemo(
    () => busy.map((b) => ({ court: b.court_id, s: new Date(b.start_at).getTime(), e: new Date(b.end_at).getTime() })),
    [busy],
  );

  const starts = slotStarts(duration);
  const now = Date.now();
  const atLimit = upcomingCount >= 2;

  function slotState(court, startMin) {
    if (!court.is_active) return "closed";
    const s = localToUtc(date, startMin).getTime();
    const e = s + duration * 60_000;
    if (s <= now) return "past";
    if (busyRanges.some((b) => b.court === court.id && b.s < e && b.e > s)) return "taken";
    return "free";
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h2>Book a court</h2>
          <p className="muted">Pick a day, choose how long you want to play, then tap a green slot.</p>
        </div>
        <div className="seg" role="group" aria-label="Game length">
          {[60, 90].map((d) => (
            <button key={d} className={duration === d ? "on" : ""} onClick={() => setDuration(d)} aria-pressed={duration === d}>
              {d} min
            </button>
          ))}
        </div>
      </div>

      {atLimit && (
        <p className="msg warn">You already have 2 upcoming bookings. Cancel one in “My bookings” to book another.</p>
      )}

      <div className="days" role="listbox" aria-label="Day">
        {days.map((d, i) => {
          const { wd, day } = fmtDayChip(d);
          return (
            <button key={d} role="option" aria-selected={date === d} className={date === d ? "day on" : "day"} onClick={() => setDate(d)}>
              <span className="wd">{i === 0 ? "Today" : i === 1 ? "Tmrw" : wd}</span>
              <span className="dn">{day}</span>
            </button>
          );
        })}
      </div>

      <div className="legend">
        <span><i className="dot free" /> Free</span>
        <span><i className="dot taken" /> Booked</span>
        <span><i className="dot past" /> Past</span>
      </div>

      {courts.length === 0 && <p className="muted">No courts found. Did you run the SQL seed?</p>}

      <div className={loading ? "courts loading" : "courts"}>
        {courts.map((court) => (
          <div key={court.id} className="card court">
            <div className="court-head">
              <h3>{court.name}</h3>
              {!court.is_active && <span className="pill">Closed</span>}
            </div>
            {court.description && <p className="muted small">{court.description}</p>}
            <div className="slots">
              {starts.map((m) => {
                const st = slotState(court, m);
                const disabled = st !== "free" || atLimit;
                return (
                  <button
                    key={m}
                    className={`slot ${st}`}
                    disabled={disabled}
                    title={st === "free" ? `${minutesLabel(m)} – ${minutesLabel(m + duration)}` : st}
                    onClick={() =>
                      onPick({
                        courtId: court.id,
                        courtName: court.name,
                        startAt: localToUtc(date, m).toISOString(),
                        endAt: localToUtc(date, m + duration).toISOString(),
                      })
                    }
                  >
                    {minutesLabel(m)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
