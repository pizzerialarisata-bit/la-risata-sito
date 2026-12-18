import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/booking/admin")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }, { title: "Area riservata | La Risata" }] }),
  component: BookingAdminPage,
});

type Booking = { id: string; customer_name: string; phone: string; email: string | null; booking_date: string; booking_time: string; guests: number; notes: string | null; status: "pending" | "approved" | "rejected"; created_at: string };

async function api(action: string, extra: Record<string, unknown> = {}) {
  const response = await fetch("/api/booking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
  const data = await response.json() as { error?: string; ok?: boolean };
  if (!response.ok) throw new Error(data.error ?? "request_failed");
  return data;
}

function BookingAdminPage() {
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [filter, setFilter] = useState("pending");
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/booking", { cache: "no-store" });
      if (response.status === 401) { setAuthenticated(false); setBookings([]); return; }
      if (!response.ok) throw new Error("Impossibile caricare le prenotazioni.");
      const data = await response.json() as { bookings: Booking[] };
      setBookings(data.bookings); setAuthenticated(true); setError("");
    } catch { setError("Servizio non disponibile. Riprova tra poco."); }
    finally { setLoading(false); }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch the initial server-side booking list on mount.
  useEffect(() => { void refresh(); }, [refresh]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setLoading(true);
    try { await api("login", { password }); setPassword(""); await refresh(); }
    catch (err) { const code = err instanceof Error ? err.message : ""; setError(code === "admin_not_configured" ? "Area riservata non ancora configurata. Completa la configurazione dei segreti su Cloudflare." : code === "invalid_credentials" ? "Password non corretta." : "Accesso non riuscito. Riprova."); }
    finally { setLoading(false); }
  }

  async function update(id: string, action: "approve" | "reject") {
    setBusyId(id); setError("");
    try { await api(action, { id }); await refresh(); }
    catch { setError("Non Ã¨ stato possibile aggiornare la prenotazione."); }
    finally { setBusyId(""); }
  }

  async function logout() {
    try { await api("logout"); } finally { setAuthenticated(false); setBookings([]); }
  }

  const visible = filter === "all" ? bookings : bookings.filter((booking) => booking.status === filter);
  const pendingCount = bookings.filter((booking) => booking.status === "pending").length;

  return (
    <main className="booking-admin-page">
      <header className="booking-admin-top"><Link to="/booking">â PRENOTAZIONI</Link><span>LA RISATA Â· AREA RISERVATA</span></header>
      {!authenticated ? <section className="booking-login-wrap"><div className="booking-login-card"><span className="booking-kicker">ACCESSO STAFF</span><h1>GESTIONE<br /><em>PRENOTAZIONI.</em></h1><p>Accedi per visualizzare e gestire le richieste dei clienti.</p><form onSubmit={login}><label>Password amministratore<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>{error && <p className="booking-error" role="alert">{error}</p>}<button className="booking-submit" type="submit" disabled={loading}>{loading ? "ATTENDIâ¦" : "ACCEDI"}<span>â</span></button></form></div></section> : <section className="booking-admin-content"><div className="booking-admin-heading"><div><span className="booking-kicker">LA RISATA Â· CONTROL ROOM</span><h1>LE PRENOTAZIONI<span className="booking-pending-count">{pendingCount} IN ATTESA</span></h1></div><button className="booking-logout" onClick={logout}>ESCI</button></div><div className="booking-admin-filters"><button className={filter === "pending" ? "active" : ""} onClick={() => setFilter("pending")}>IN ATTESA</button><button className={filter === "approved" ? "active" : ""} onClick={() => setFilter("approved")}>APPROVATE</button><button className={filter === "rejected" ? "active" : ""} onClick={() => setFilter("rejected")}>RIFIUTATE</button><button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>TUTTE</button></div>{error && <p className="booking-error" role="alert">{error}</p>}{loading ? <p className="booking-admin-empty">Caricamentoâ¦</p> : visible.length === 0 ? <p className="booking-admin-empty">Nessuna prenotazione in questa sezione.</p> : <div className="booking-admin-list">{visible.map((booking) => <article className="booking-admin-card" key={booking.id}><div className="booking-admin-card-top"><strong>{booking.customer_name}</strong><span className={`booking-status status-${booking.status}`}>{booking.status === "pending" ? "IN ATTESA" : booking.status === "approved" ? "APPROVATA" : "RIFIUTATA"}</span></div><div className="booking-admin-facts"><span>ð {new Date(`${booking.booking_date}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short", day: "2-digit", month: "long" })}</span><span>â· {booking.booking_time === "19:30" ? "19:30â21:00 Â· Primo turno" : booking.booking_time === "21:00" ? "21:00â22:30 Â· Secondo turno" : booking.booking_time}</span><span>â {booking.guests} {booking.guests === 1 ? "persona" : "persone"}</span></div><div className="booking-admin-contact"><a href={`tel:${booking.phone}`}>{booking.phone}</a>{booking.email && <a href={`mailto:${booking.email}`}>{booking.email}</a>}</div>{booking.notes && <p className="booking-admin-notes">Note: {booking.notes}</p>}{booking.status === "pending" && <div className="booking-admin-actions"><button disabled={busyId === booking.id} onClick={() => update(booking.id, "approve")}>APPROVA</button><button disabled={busyId === booking.id} onClick={() => update(booking.id, "reject")}>RIFIUTA</button></div>}</article>)}</div>}</section>}
    </main>
  );
}
