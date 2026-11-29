import { useState } from "react";
import { signIn, signUp } from "../api.js";

export default function AuthPage({ notify }) {
  const [mode, setMode] = useState("login"); // "login" | "signup"
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  async function submit(e) {
    e.preventDefault();
    setError("");
    setInfo("");
    if (mode === "signup" && fullName.trim().length < 2) return setError("Please enter your name.");
    if (password.length < 6) return setError("Password must be at least 6 characters.");
    setBusy(true);
    try {
      if (mode === "signup") {
        const res = await signUp({ email, password, fullName });
        if (res.needsConfirmation) {
          setInfo("Account created! Check your email and click the confirmation link, then log in.");
          setMode("login");
        } else notify("Welcome to GIKI Padel!");
      } else {
        await signIn({ email, password });
        notify("Welcome back!");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <section className="auth-hero">
        <div className="brand big">
          <span className="ball" aria-hidden="true" />
          GIKI Padel
        </div>
        <h1>Book the court in seconds.</h1>
        <p>See free slots, reserve 60 or 90 minutes, and manage your games. Not sure when? Just ask the AI.</p>
        <ul className="hero-points">
          <li>Open 7:00 AM – 11:00 PM</li>
          <li>Book up to 14 days ahead</li>
          <li>Up to 2 upcoming games per player</li>
        </ul>
      </section>

      <form className="card auth-card" onSubmit={submit} noValidate>
        <div className="seg" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "on" : ""} onClick={() => { setMode("login"); setError(""); }}>
            Log in
          </button>
          <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "on" : ""} onClick={() => { setMode("signup"); setError(""); }}>
            Sign up
          </button>
        </div>

        {mode === "signup" && (
          <label>
            Full name
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={60} autoComplete="name" required />
          </label>
        )}
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            minLength={6}
            required
          />
        </label>

        {error && <p className="msg error">{error}</p>}
        {info && <p className="msg ok">{info}</p>}

        <button className="btn primary full" disabled={busy}>
          {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
        </button>
      </form>
    </div>
  );
}
