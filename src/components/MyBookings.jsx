import { useState } from "react";
import { cancelBooking, deleteBooking } from "../api.js";
import { fmtDate, fmtTime } from "../time.js";

export default function MyBookings({ bookings, onChanged, notify }) {
  const [busyId, setBusyId] = useState(null);
  const now = Date.now();

  const upcoming = bookings
    .filter((b) => b.status === "confirmed" && new Date(b.end_at).getTime() > now)
    .sort((a, b) => new Date(a.start_at) - new Date(b.start_at));
  const history = bookings.filter((b) => !upcoming.includes(b));

  async function run(id, fn, okText) {
    setBusyId(id);
    try {
      await fn(id);
      notify(okText);
      await onChanged();
    } catch (e) {
      notify(e.message, "error");
    } finally {
      setBusyId(null);
    }
  }

  function Item({ b }) {
    const started = new Date(b.start_at).getTime() <= now;
    const finished = new Date(b.end_at).getTime() <= now;
    const status = b.status === "cancelled" ? "Cancelled" : finished ? "Played" : started ? "In progress" : "Confirmed";
    return (
      <li className="card booking">
        <div>
          <div className="b-title">
            {b.courts?.name || `Court ${b.court_id}`} <span className={`pill ${status.toLowerCase().replace(" ", "-")}`}>{status}</span>
          </div>
          <div className="muted">
            {fmtDate(b.start_at)} · {fmtTime(b.start_at)} – {fmtTime(b.end_at)} · {b.players} players
          </div>
          {b.notes && <div className="small muted">“{b.notes}”</div>}
        </div>
        <div>
          {b.status === "confirmed" && !started && (
            <button
              className="btn danger small"
              disabled={busyId === b.id}
              onClick={() => {
                if (window.confirm("Cancel this booking? The slot will be freed for others.")) run(b.id, cancelBooking, "Booking cancelled.");
              }}
            >
              {busyId === b.id ? "…" : "Cancel"}
            </button>
          )}
          {(b.status === "cancelled" || finished) && (
            <button className="btn ghost small" disabled={busyId === b.id} onClick={() => run(b.id, deleteBooking, "Removed from history.")}>
              {busyId === b.id ? "…" : "Remove"}
            </button>
          )}
        </div>
      </li>
    );
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h2>My bookings</h2>
          <p className="muted">You can hold up to 2 upcoming games. Cancel before the start time to free the slot.</p>
        </div>
      </div>

      <h3 className="section-title">Upcoming</h3>
      {upcoming.length === 0 ? (
        <p className="muted empty">No upcoming games. Head to “Book” or “Ask AI” to reserve one.</p>
      ) : (
        <ul className="list">{upcoming.map((b) => <Item key={b.id} b={b} />)}</ul>
      )}

      <h3 className="section-title">History</h3>
      {history.length === 0 ? (
        <p className="muted empty">Nothing here yet.</p>
      ) : (
        <ul className="list">{history.map((b) => <Item key={b.id} b={b} />)}</ul>
      )}
    </section>
  );
}
