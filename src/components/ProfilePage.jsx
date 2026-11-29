import { useEffect, useState } from "react";
import { updateMyProfile } from "../api.js";

export default function ProfilePage({ email, profile, onSaved, notify, stats }) {
  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [phone, setPhone] = useState(profile?.phone || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setFullName(profile?.full_name || "");
    setPhone(profile?.phone || "");
  }, [profile]);

  async function save(e) {
    e.preventDefault();
    setError("");
    if (fullName.trim().length < 2) return setError("Name must be at least 2 characters.");
    if (phone && !/^\+?[0-9 -]{7,15}$/.test(phone.trim())) return setError("Enter a valid phone number, e.g. +92 300 1234567");
    setBusy(true);
    try {
      onSaved(await updateMyProfile(profile.id, { fullName, phone }));
      notify("Profile saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h2>Profile</h2>
          <p className="muted">Every player has the same account type.</p>
        </div>
      </div>
      <div className="grid-2">
        <form className="card" onSubmit={save}>
          <label>
            Email
            <input value={email} disabled />
          </label>
          <label>
            Full name
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={60} />
          </label>
          <label>
            Phone (optional)
            <input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={15} placeholder="+92 300 1234567" />
          </label>
          {error && <p className="msg error">{error}</p>}
          <button className="btn primary" disabled={busy || !profile}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        </form>
        <div className="card stats">
          <div>
            <span className="num">{stats.upcoming}</span>
            <span className="muted">upcoming</span>
          </div>
          <div>
            <span className="num">{stats.total}</span>
            <span className="muted">bookings in history</span>
          </div>
          {profile?.created_at && (
            <p className="muted small">Member since {new Date(profile.created_at).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</p>
          )}
        </div>
      </div>
    </section>
  );
}
