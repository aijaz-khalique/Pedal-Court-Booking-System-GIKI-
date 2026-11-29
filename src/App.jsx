import { useCallback, useEffect, useState } from "react";
import { isConfigured, getSession, onAuthChange, getMyProfile, signOut, getCourts, getMyBookings } from "./api.js";
import AuthPage from "./components/AuthPage.jsx";
import BookPage from "./components/BookPage.jsx";
import AssistantPage from "./components/AssistantPage.jsx";
import MyBookings from "./components/MyBookings.jsx";
import ProfilePage from "./components/ProfilePage.jsx";
import BookingModal from "./components/BookingModal.jsx";
import Toast from "./components/Toast.jsx";

const TABS = [
  { id: "book", label: "Book" },
  { id: "assistant", label: "Ask AI" },
  { id: "bookings", label: "My bookings" },
  { id: "profile", label: "Profile" },
];

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = still loading
  const [profile, setProfile] = useState(null);
  const [courts, setCourts] = useState([]);
  const [myBookings, setMyBookings] = useState([]);
  const [tab, setTab] = useState("book");
  const [pending, setPending] = useState(null); // slot waiting for confirmation
  const [toast, setToast] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const notify = useCallback((text, kind = "ok") => setToast({ text, kind, id: Date.now() }), []);

  // ---- session handling ----
  useEffect(() => {
    if (!isConfigured) return;
    getSession().then(setSession).catch(() => setSession(null));
    return onAuthChange((s) => setSession(s));
  }, []);

  const userId = session?.user?.id;

  const loadUserData = useCallback(async () => {
    if (!userId) return;
    try {
      const [p, c, b] = await Promise.all([getMyProfile(), getCourts(), getMyBookings()]);
      setProfile(p);
      setCourts(c);
      setMyBookings(b);
    } catch (e) {
      notify(e.message, "error");
    }
  }, [userId, notify]);

  useEffect(() => {
    if (userId) loadUserData();
    else {
      setProfile(null);
      setMyBookings([]);
      setTab("book");
    }
  }, [userId, loadUserData]);

  const afterBookingChange = useCallback(async () => {
    setRefreshKey((k) => k + 1);
    try {
      setMyBookings(await getMyBookings());
    } catch (e) {
      notify(e.message, "error");
    }
  }, [notify]);

  async function handleLogout() {
    try {
      await signOut();
      notify("Logged out.");
    } catch (e) {
      notify(e.message, "error");
    }
  }

  if (!isConfigured) {
    return (
      <div className="center-screen">
        <div className="card narrow">
          <h1>Setup needed</h1>
          <p>
            Create a <code>.env</code> file with <code>VITE_SUPABASE_URL</code> and{" "}
            <code>VITE_SUPABASE_ANON_KEY</code> (see <code>.env.example</code>), then restart the dev server. On
            Vercel / Netlify, add the same two variables in the project settings and redeploy.
          </p>
        </div>
      </div>
    );
  }

  if (session === undefined) return <div className="center-screen muted">Loading…</div>;

  if (!session) {
    return (
      <>
        <AuthPage notify={notify} />
        <Toast toast={toast} onDone={() => setToast(null)} />
      </>
    );
  }

  const now = Date.now();
  const upcoming = myBookings.filter((b) => b.status === "confirmed" && new Date(b.end_at).getTime() > now);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="ball" aria-hidden="true" />
          GIKI Padel
        </div>
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={tab === t.id ? "tab active" : "tab"}
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? "page" : undefined}
            >
              {t.label}
              {t.id === "bookings" && upcoming.length > 0 && <span className="badge">{upcoming.length}</span>}
            </button>
          ))}
        </nav>
        <div className="user">
          <span className="muted hide-sm">{profile?.full_name || session.user.email}</span>
          <button className="btn ghost small" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>

      <main className="content">
        {tab === "book" && (
          <BookPage courts={courts} refreshKey={refreshKey} upcomingCount={upcoming.length} onPick={setPending} notify={notify} />
        )}
        {tab === "assistant" && <AssistantPage onPick={setPending} refreshKey={refreshKey} />}
        {tab === "bookings" && <MyBookings bookings={myBookings} onChanged={afterBookingChange} notify={notify} />}
        {tab === "profile" && (
          <ProfilePage
            email={session.user.email}
            profile={profile}
            onSaved={setProfile}
            notify={notify}
            stats={{ total: myBookings.length, upcoming: upcoming.length }}
          />
        )}
      </main>

      {pending && (
        <BookingModal
          slot={pending}
          onClose={() => setPending(null)}
          onBooked={() => {
            setPending(null);
            notify("Booked! See you on court.");
            afterBookingChange();
            setTab("bookings");
          }}
          onFailed={() => setRefreshKey((k) => k + 1)}
        />
      )}
      <Toast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}
