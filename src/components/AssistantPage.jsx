import { useEffect, useState } from "react";
import { askAssistant } from "../api.js";

const EXAMPLES = [
  "Tomorrow evening for 90 minutes",
  "Any morning this weekend, 4 players",
  "Friday after 8pm on Court 2",
  "kal shaam 6 baje ke baad",
];

export default function AssistantPage({ onPick, refreshKey }) {
  const [message, setMessage] = useState("");
  const [lastAsked, setLastAsked] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  async function ask(text) {
    const q = (text ?? message).trim();
    if (q.length < 3) return;
    setMessage(q);
    setBusy(true);
    setError("");
    try {
      setResult(await askAssistant(q));
      setLastAsked(q);
    } catch (e) {
      setError(e.message);
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  // If a booking fails/succeeds elsewhere, refresh suggestions so they stay accurate
  useEffect(() => {
    if (lastAsked && refreshKey) ask(lastAsked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  return (
    <section className="assistant">
      <div className="page-head">
        <div>
          <h2>Ask AI for a slot</h2>
          <p className="muted">
            Say when you’d like to play in your own words. Gemini understands the request, and we only show slots that are
            really free.
          </p>
        </div>
      </div>

      <form
        className="card ask"
        onSubmit={(e) => {
          e.preventDefault();
          ask();
        }}
      >
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={300}
          rows={3}
          placeholder="e.g. I want to play tomorrow after 6pm for 90 minutes with 3 friends"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask();
            }
          }}
        />
        <div className="row between">
          <div className="chips">
            {EXAMPLES.map((ex) => (
              <button type="button" key={ex} className="chip" onClick={() => ask(ex)} disabled={busy}>
                {ex}
              </button>
            ))}
          </div>
          <button className="btn primary" disabled={busy || message.trim().length < 3}>
            {busy ? "Thinking…" : "Find slots"}
          </button>
        </div>
      </form>

      {error && <p className="msg error">{error}</p>}

      {result && (
        <div className="card answer">
          <p className="reply">{result.reply}</p>
          {result.suggestions?.length > 0 && (
            <ul className="suggestions">
              {result.suggestions.map((s) => (
                <li key={`${s.court_id}-${s.start_at}`}>
                  <span>{s.label}</span>
                  <button
                    className="btn primary small"
                    onClick={() =>
                      onPick({
                        courtId: s.court_id,
                        courtName: s.court_name,
                        startAt: s.start_at,
                        endAt: s.end_at,
                        players: s.players,
                      })
                    }
                  >
                    Book
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
