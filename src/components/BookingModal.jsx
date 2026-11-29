import { useEffect, useState } from "react";
import { createBooking } from "../api.js";
import { fmtDate, fmtTime } from "../time.js";

export default function BookingModal({ slot, onClose, onBooked, onFailed }) {
  const [players, setPlayers] = useState(slot.players || 4);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const minutes = Math.round((new Date(slot.endAt) - new Date(slot.startAt)) / 60000);

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      await createBooking({ courtId: slot.courtId, startAt: slot.startAt, endAt: slot.endAt, players, notes });
      onBooked();
    } catch (e) {
      setError(e.message);
      onFailed?.();
      setBusy(false);
    }
  }

  return (
    <div className="overlay" onClick={() => !busy && onClose()}>
      <div className="card modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" onClick={(e) => e.stopPropagation()}>
        <h3 id="modal-title">Confirm booking</h3>
        <dl className="summary">
          <dt>Court</dt>
          <dd>{slot.courtName}</dd>
          <dt>Date</dt>
          <dd>{fmtDate(slot.startAt)}</dd>
          <dt>Time</dt>
          <dd>
            {fmtTime(slot.startAt)} – {fmtTime(slot.endAt)} ({minutes} min)
          </dd>
        </dl>

        <label>
          Players
          <div className="seg">
            {[2, 3, 4].map((n) => (
              <button type="button" key={n} className={players === n ? "on" : ""} onClick={() => setPlayers(n)} aria-pressed={players === n}>
                {n}
              </button>
            ))}
          </div>
        </label>
        <label>
          Note (optional)
          <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} placeholder="e.g. need 2 rackets" />
        </label>

        {error && <p className="msg error">{error}</p>}

        <div className="row end">
          <button className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={confirm} disabled={busy}>
            {busy ? "Booking…" : "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}
