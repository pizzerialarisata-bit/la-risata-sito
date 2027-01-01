import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/booking/admin")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }, { title: "Area riservata | La Risata" }] }),
  component: BookingAdminPage,
});

type BookingStatus = "pending" | "confirmed" | "cancelled" | "arrived";
type Booking = { id: string; customer_name: string; phone: string; email: string; booking_date: string; booking_time: string; guests: number; notes: string | null; status: BookingStatus; table_numbers: string | null; created_at: string; archived_at: string | null };
async function api(action: string, extra: Record<string, unknown> = {}) {
  const response = await fetch("/api/booking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
  const data = await response.json() as { error?: string; ok?: boolean; emailStatus?: string; table?: number };
  if (!response.ok) throw new Error(data.error === "table_already_assigned" ? `Il tavolo T${data.table} è già assegnato a un'altra prenotazione in questo orario.` : data.error ?? "request_failed");
  return data;
}
const labels: Record<BookingStatus, string> = { pending: "IN ATTESA", confirmed: "CONFERMATA", cancelled: "ANNULLATA", arrived: "ARRIVATA" };

function BookingAdminPage() {
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [filter, setFilter] = useState<BookingStatus | "all" | "archived">("pending");
  const [selectedTables, setSelectedTables] = useState<Record<string, number[]>>({});
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(filter === "archived" ? "/api/booking?archived=1" : "/api/booking", { cache: "no-store" });
      if (response.status === 401) { setAuthenticated(false); setBookings([]); return; }
      if (!response.ok) throw new Error("Impossibile caricare le prenotazioni.");
      const data = await response.json() as { bookings: Booking[] };
      setBookings(data.bookings); setAuthenticated(true); setError("");
      if (window.parent !== window) {
        window.parent.postMessage({ type: "la-risata-staff-authenticated" }, window.location.origin);
      }
    } catch { setError("Servizio non disponibile. Riprova tra poco."); }
    finally { setLoading(false); }
  }, [filter]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial protected data fetch.
  useEffect(() => { void refresh(); }, [refresh]);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setLoading(true);
    try { await api("login", { password }); setPassword(""); await refresh(); }
    catch (err) { const code = err instanceof Error ? err.message : ""; setError(code === "admin_not_configured" ? "Area riservata non ancora configurata. Completa i segreti su Cloudflare." : code === "invalid_credentials" ? "Password non corretta." : "Accesso non riuscito. Riprova."); }
    finally { setLoading(false); }
  }
  async function update(id: string, action: "confirm" | "cancel" | "arrive" | "archive", tableNumbers?: number[]) {
    setBusyId(id); setError(""); setNotice("");
    try {
      const result = await api(action, { id, ...(tableNumbers ? { tableNumbers } : {}) });
      if (action === "confirm") setNotice(result.emailStatus === "sent" ? "Prenotazione confermata: email inviata al cliente." : result.emailStatus?.startsWith("failed:") ? `Prenotazione confermata, ma email NON inviata. Dettaglio tecnico: ${result.emailStatus.slice(8)}` : result.emailStatus === "failed" ? "Prenotazione confermata, ma l'invio email non è riuscito. Controlla i log Cloudflare." : result.emailStatus === "not_configured" ? "Prenotazione confermata, ma email non inviata: mancano RESEND_API_KEY o BOOKING_EMAIL_FROM su Cloudflare." : result.emailStatus === "missing_email" ? "Prenotazione confermata, ma il cliente non ha un indirizzo email." : "Prenotazione confermata. Stato email non riconosciuto: controlla i log Cloudflare.");
      else setNotice(action === "cancel" ? "Prenotazione annullata." : action === "archive" ? "Prenotazione archiviata e tavolo liberato." : "Cliente segnato come arrivato.");
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Non è stato possibile aggiornare la prenotazione."); }
    finally { setBusyId(""); }
  }
  async function logout() { try { await api("logout"); } finally { setAuthenticated(false); setBookings([]); } }
  const visible = filter === "all" || filter === "archived" ? bookings : bookings.filter((booking) => booking.status === filter);
  const pendingCount = bookings.filter((booking) => booking.status === "pending").length;
  function chosen(booking: Booking) { return selectedTables[booking.id] ?? (booking.table_numbers ? booking.table_numbers.split(",").map(Number).filter(Boolean) : []); }
  function toggleTable(id: string, number: number) { setSelectedTables((current) => { const selected = current[id] ?? []; return { ...current, [id]: selected.includes(number) ? selected.filter((n) => n !== number) : [...selected, number].sort((a,b) => a-b) }; }); }
  return <main className="booking-admin-page">
    {window.parent === window && <header className="booking-admin-top"><Link to="/sala">← GESTIONE SALA</Link><span>LA RISATA · AREA RISERVATA</span></header>}
    {!authenticated ? <section className="booking-login-wrap"><div className="booking-login-card"><span className="booking-kicker">ACCESSO STAFF</span><h1>GESTIONE<br /><em>PRENOTAZIONI.</em></h1><p>Accedi per visualizzare le richieste e assegnare i tavoli.</p><form onSubmit={login}><label>Password amministratore<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>{error && <p className="booking-error" role="alert">{error}</p>}<button className="booking-submit" type="submit" disabled={loading}>{loading ? "ATTENDI…" : "ACCEDI"}<span>↗</span></button></form></div></section> : <section className="booking-admin-content">
      <div className="booking-admin-heading"><div><span className="booking-kicker">LA RISATA · CONTROL ROOM</span><h1>LE PRENOTAZIONI<span className="booking-pending-count">{pendingCount} IN ATTESA</span></h1></div><button className="booking-logout" onClick={logout}>ESCI</button></div>
      <div className="booking-admin-filters"><button className={filter === "pending" ? "active" : ""} onClick={() => setFilter("pending")}>IN ATTESA</button><button className={filter === "confirmed" ? "active" : ""} onClick={() => setFilter("confirmed")}>CONFERMATE</button><button className={filter === "arrived" ? "active" : ""} onClick={() => setFilter("arrived")}>ARRIVATE</button><button className={filter === "archived" ? "active" : ""} onClick={() => setFilter("archived")}>ARCHIVIATE</button><button className={filter === "cancelled" ? "active" : ""} onClick={() => setFilter("cancelled")}>ANNULLATE</button><button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>TUTTE</button></div>
      {error && <p className="booking-error" role="alert">{error}</p>}{notice && <p className="booking-success" role="status">{notice}</p>}
      {loading ? <p className="booking-admin-empty">Caricamento…</p> : visible.length === 0 ? <p className="booking-admin-empty">Nessuna prenotazione in questa sezione.</p> : <div className="booking-admin-list">{visible.map((booking) => <article className="booking-admin-card" key={booking.id}>
        <div className="booking-admin-card-top"><strong>{booking.customer_name}</strong><span className={`booking-status ${booking.archived_at ? "status-archived" : `status-${booking.status}`}`}>{booking.archived_at ? "ARCHIVIATA" : labels[booking.status]}</span></div>
        <div className="booking-admin-facts"><span>📅 {new Date(`${booking.booking_date}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short", day: "2-digit", month: "long" })}</span><span>◷ {booking.booking_time === "19:30" ? "19:30–21:00 · Primo turno" : booking.booking_time === "21:00" ? "21:00–22:30 · Secondo turno" : booking.booking_time}</span><span>♟ {booking.guests} {booking.guests === 1 ? "persona" : "persone"}</span></div>
        <div className="booking-admin-contact"><a href={`tel:${booking.phone}`}>{booking.phone}</a><a href={`mailto:${booking.email}`}>{booking.email}</a></div>{booking.notes && <p className="booking-admin-notes">Note: {booking.notes}</p>}
        {(booking.status === "pending" || booking.status === "confirmed") && <div className="booking-table-assignment"><strong>{booking.status === "confirmed" ? "TAVOLI ASSEGNATI · MODIFICA" : "ASSEGNA IL TAVOLO PRIMA DI CONFERMARE"}</strong><p>Seleziona esattamente {Math.ceil(booking.guests / 2)} tavoli consecutivi (2 posti ciascuno).</p><div className="booking-table-options">{Array.from({ length: 15 }, (_, i) => i + 1).map((number) => <label key={number}><input type="checkbox" checked={chosen(booking).includes(number)} onChange={() => toggleTable(booking.id, number)} /><span>T{number}</span></label>)}</div><div className="booking-admin-actions"><button disabled={busyId === booking.id || chosen(booking).length !== Math.ceil(booking.guests / 2) || (() => { const ids = [...chosen(booking)].sort((a,b) => a-b); return ids.some((id, index) => index > 0 && id !== ids[index - 1] + 1); })()} onClick={() => void update(booking.id, "confirm", chosen(booking))}>{booking.status === "confirmed" ? "SALVA TAVOLI E CONFERMA" : "CONFERMA E ASSEGNA"}</button><button disabled={busyId === booking.id} onClick={() => void update(booking.id, "cancel")}>ANNULLA</button>{booking.status === "confirmed" && <button disabled={busyId === booking.id} onClick={() => void update(booking.id, "arrive")}>SEGNALA ARRIVO</button>}</div></div>}
        {booking.status === "arrived" && !booking.archived_at && <div className="booking-admin-completion"><p className="booking-admin-notes">Tavolo: {booking.table_numbers?.split(",").map((n) => `T${n}`).join(" + ") ?? "—"}</p><button className="booking-archive-action" disabled={busyId === booking.id} onClick={() => void update(booking.id, "archive")}>{busyId === booking.id ? "ARCHIVIAZIONE…" : "ARCHIVIA E LIBERA TAVOLO"}</button></div>}
        {booking.archived_at && <p className="booking-admin-notes booking-archived-date">ARCHIVIATA IL {new Date(booking.archived_at.replace(" ", "T") + "Z").toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })} · TAVOLO LIBERATO</p>}
      </article>)}</div>}
    </section>}
  </main>;
}
