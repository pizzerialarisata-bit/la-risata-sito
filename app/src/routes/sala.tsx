import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/sala")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }, { title: "Gestione sala | La Risata" }] }),
  component: RoomPage,
});

type RoomStatus = "free" | "occupied" | "reserved" | "cleaning";
type RoomTable = { id: number; status: RoomStatus; guests: number; started_at: string | null; group_id: string | null; customer_name?: string | null };
const statusLabel: Record<RoomStatus, string> = { free: "LIBERO", occupied: "OCCUPATO", reserved: "PRENOTATO", cleaning: "DA RIORDINARE" };
const slots = [{ value: "19:30", label: "19:30–21:00 · PRIMO TURNO" }, { value: "21:00", label: "21:00–22:30 · SECONDO TURNO" }];
function todayLocal() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return parts.find((p) => p.type === "year")!.value + "-" + parts.find((p) => p.type === "month")!.value + "-" + parts.find((p) => p.type === "day")!.value;
}
async function bookingRequest(action: string, extra: Record<string, unknown> = {}) {
  const response = await fetch("/api/booking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
  const data = await response.json() as { error?: string };
  if (!response.ok) throw new Error(data.error ?? "request_failed");
}
async function roomRequest(action: string, extra: Record<string, unknown> = {}) {
  const response = await fetch("/api/room", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
  const data = await response.json() as { error?: string };
  if (!response.ok) throw new Error(data.error ?? "request_failed");
}

function RoomPage() {
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [tables, setTables] = useState<RoomTable[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [date, setDate] = useState(todayLocal);
  const [time, setTime] = useState("19:30");
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const isMonday = new Date(date + "T12:00:00Z").getUTCDay() === 1;

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/room?date=" + encodeURIComponent(date) + "&time=" + encodeURIComponent(time), { cache: "no-store" });
      if (response.status === 401) { setAuthenticated(false); setTables([]); return; }
      if (!response.ok) throw new Error("room_unavailable");
      const data = await response.json() as { tables: RoomTable[]; isOpen: boolean; isMonday?: boolean };
      setTables(data.tables); setIsOpen(data.isOpen); setAuthenticated(true); setError("");
    } catch { setError("Non riesco a caricare i tavoli. Verifica il servizio e riprova."); }
    finally { setLoading(false); }
  }, [date, time]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    if (!authenticated) return;
    const timer = window.setInterval(() => { void refresh(); }, 8000);
    return () => window.clearInterval(timer);
  }, [authenticated, refresh]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try { await bookingRequest("login", { password }); setPassword(""); await refresh(); }
    catch (err) { const code = err instanceof Error ? err.message : ""; setError(code === "admin_not_configured" ? "Area riservata non ancora configurata su Cloudflare." : code === "invalid_credentials" ? "Password non corretta." : "Accesso non riuscito."); }
    finally { setBusy(false); }
  }
  async function logout() {
    try { await bookingRequest("logout"); } finally { setAuthenticated(false); setTables([]); }
  }
  async function updateTable(id: number, status: RoomStatus, guests: number) {
    setBusy(true); setError("");
    try { await roomRequest("update", { id, status, guests, bookingDate: date, bookingTime: time }); await refresh(); }
    catch (err) {
      const code = err instanceof Error ? err.message : "";
      setError(code === "table_has_active_booking" ? "Il tavolo è collegato a una prenotazione attiva: archivia prima la prenotazione conclusa." : "Non è stato possibile aggiornare il tavolo.");
    }
    finally { setBusy(false); }
  }
  async function freeTable(id: number) {
    setBusy(true); setError("");
    try {
      await roomRequest("release", { ids: [id], bookingDate: date, bookingTime: time });
      setSelected([]);
      await refresh();
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      setError(code === "table_has_active_booking" ? "Il tavolo è collegato a una prenotazione attiva: archivia prima la prenotazione conclusa." : "Non è stato possibile liberare il tavolo. Riprova.");
    } finally { setBusy(false); }
  }
  async function toggleService() {
    setBusy(true); setError("");
    try { await roomRequest("service", { bookingDate: date, bookingTime: time, isOpen: !isOpen }); await refresh(); }
    catch { setError("Non è stato possibile modificare l'apertura del servizio."); }
    finally { setBusy(false); }
  }
  async function mergeSelected() {
    if (selected.length < 2) return;
    setBusy(true); setError("");
    try { await roomRequest("merge", { ids: selected }); setSelected([]); await refresh(); }
    catch { setError("Impossibile unire i tavoli: verifica che non siano già abbinati ad altri gruppi."); }
    finally { setBusy(false); }
  }
  async function releaseSelected() {
    if (selected.length === 0) return;
    setBusy(true); setError("");
    try { await roomRequest("release", { ids: selected, bookingDate: date, bookingTime: time }); setSelected([]); await refresh(); }
    catch (err) {
      const code = err instanceof Error ? err.message : "";
      setError(code === "table_has_active_booking" ? "Uno dei tavoli è collegato a una prenotazione attiva: archivia prima la prenotazione conclusa." : "Non è stato possibile liberare i tavoli selezionati.");
    }
    finally { setBusy(false); }
  }
  async function unmerge(id: number) {
    setBusy(true); setError("");
    try { await roomRequest("unmerge", { id }); await refresh(); }
    catch { setError("Non è stato possibile separare i tavoli."); }
    finally { setBusy(false); }
  }
  const grouped = useMemo(() => tables.filter((table) => table.group_id), [tables]);
  const freeCount = tables.filter((table) => table.status === "free").length;
  const occupiedCount = tables.filter((table) => table.status === "occupied").length;
  const reservedCount = tables.filter((table) => table.status === "reserved").length;
  const pairs = Array.from({ length: 7 }, (_, index) => [index * 2 + 1, index * 2 + 2]);
  const tableById = (id: number) => tables.find((table) => table.id === id);
  const renderTable = (id: number) => {
    const table = tableById(id);
    if (!table) return <div className="room-table-card" key={id}>T{id}<small>IN ATTESA DATABASE</small></div>;
    const isSelected = selected.includes(id);
    const joined = Boolean(table.group_id);
    return <button type="button" key={id} disabled={busy} onClick={() => setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])} className={`room-table-card room-${table.status}${isSelected ? " room-selected" : ""}${joined ? " room-joined" : ""}`} aria-pressed={isSelected}>
      <span className="room-table-number">T{id}</span><strong>{table.customer_name ? table.customer_name.toLocaleUpperCase("it-IT") : statusLabel[table.status]}</strong><small>{table.guests ? table.guests + (table.guests === 1 ? " PERSONA" : " PERSONE") : "2 POSTI"}</small>{table.started_at && <small>DALLE {new Date(table.started_at.replace(" ", "T") + "Z").toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</small>}{joined && <small>TAVOLO UNITO</small>}
    </button>;
  };

  return <main className="room-admin-page">
    <header className="room-admin-top"><Link to="/">← SITO LA RISATA</Link><span>LA RISATA · AREA RISERVATA</span><Link to="/booking/admin" onClick={(event) => {
      if (window.parent !== window) {
        event.preventDefault();
        window.parent.postMessage({ type: "la-risata-staff-tab", section: "booking" }, window.location.origin);
      }
    }}>PRENOTAZIONI ↗</Link></header>
    {!authenticated ? <section className="room-login-wrap"><div className="room-login-card"><span className="room-kicker">ACCESSO STAFF</span><h1>GESTIONE<br/><em>SALA.</em></h1><p>Un solo accesso condiviso per tutti i telefoni dello staff.</p><form onSubmit={login}><label>Password amministratore<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>{error && <p className="room-error" role="alert">{error}</p>}<button className="room-primary" type="submit" disabled={busy}>{busy ? "ATTENDI…" : "ACCEDI ↗"}</button></form></div></section> : <section className="room-content">
      <div className="room-heading"><div><span className="room-kicker">LA RISATA · CONTROL ROOM</span><h1>GESTIONE <em>SALA.</em></h1><p>15 tavoli · gestione condivisa in tempo reale</p></div><button className="room-logout" onClick={logout}>ESCI</button></div>
      <div className="room-session-controls"><label>DATA<input type="date" value={date} onChange={(event) => { setLoading(true); setDate(event.target.value); setSelected([]); }} /></label><label>TURNO<select value={time} onChange={(event) => { setLoading(true); setTime(event.target.value); setSelected([]); }}>{slots.map((slot) => <option key={slot.value} value={slot.value}>{slot.label}</option>)}</select></label>{isMonday ? <div className="room-service-toggle"><span>SERVIZIO DEL LUNEDÌ · {isOpen ? "APERTO" : "CHIUSO"}</span><button type="button" disabled={busy} onClick={() => void toggleService()}>{isOpen ? "CHIUDI ENTRAMBI I TURNI" : "APRI ENTRAMBI I TURNI"}</button></div> : <div className="room-service-always"><span>SERVIZIO</span><strong>SEMPRE APERTO</strong></div>}</div>
      <div className="room-stats"><div><strong>{freeCount}</strong><span>LIBERI</span></div><div><strong>{occupiedCount}</strong><span>OCCUPATI</span></div><div><strong>{reservedCount}</strong><span>PRENOTATI</span></div><div><strong>{tables.length}</strong><span>TAVOLI TOTALI</span></div></div>
      <div className="room-legend"><span><i className="dot dot-free"/> LIBERO</span><span><i className="dot dot-occupied"/> OCCUPATO</span><span><i className="dot dot-reserved"/> PRENOTATO</span><span><i className="dot dot-cleaning"/> DA RIORDINARE</span></div>
      {error && <p className="room-error" role="alert">{error}</p>}
      <div className="room-floor"><div className="room-entrance">INGRESSO / ACCOGLIENZA</div>{loading ? <p>Caricamento tavoli…</p> : <><div className="room-pairs">{pairs.map((pair, index) => <div className="room-pair" key={index}>{renderTable(pair[0])}{renderTable(pair[1])}</div>)}</div><div className="room-single">{renderTable(15)}</div></>}</div>
      <div className="room-controls"><div><span className="room-kicker">TAVOLI SELEZIONATI: {selected.length}/15</span><p>Seleziona 2 o più tavoli per unirli in un unico gruppo, oppure liberali tutti insieme.</p><div className="room-control-buttons"><button type="button" disabled={busy || selected.length === 0} onClick={() => void releaseSelected()}>LIBERA TAVOLI SELEZIONATI</button><button type="button" disabled={busy || selected.length < 2} onClick={() => void mergeSelected()}>UNISCI I TAVOLI SELEZIONATI</button><button type="button" className="room-secondary" disabled={busy || selected.length !== 1 || !tableById(selected[0])?.group_id} onClick={() => void unmerge(selected[0])}>SEPARA TAVOLI</button><button type="button" className="room-secondary" disabled={busy} onClick={() => setSelected([])}>ANNULLA SELEZIONE</button></div></div></div>
      {selected.length === 1 && tableById(selected[0]) && <TableEditor key={date + time + selected[0]} table={tableById(selected[0])!} busy={busy} onSave={updateTable} onFree={freeTable}/>}
      {grouped.length > 0 && <p className="room-group-note">Tavoli attualmente uniti: {Array.from(new Set(grouped.map((table) => table.group_id))).map((group) => grouped.filter((table) => table.group_id === group).map((table) => "T" + table.id).join(" + ")).join(" · ")}</p>}
    </section>}
  </main>;
}

function TableEditor({ table, busy, onSave, onFree }: { table: RoomTable; busy: boolean; onSave: (id: number, status: RoomStatus, guests: number) => Promise<void>; onFree: (id: number) => Promise<void> }) {
  const [status, setStatus] = useState<RoomStatus>(table.status);
  const [guests, setGuests] = useState(String(table.guests));
  return <section className="room-editor"><span className="room-kicker">GESTIONE TAVOLO T{table.id}{table.customer_name ? " · " + table.customer_name : ""}</span><div className="room-editor-fields"><label>STATO<select value={status} onChange={(event) => { const next = event.target.value as RoomStatus; setStatus(next); if (next === "free" || next === "cleaning") setGuests("0"); else if (guests === "0") setGuests("1"); }}><option value="free">Libero</option><option value="occupied">Occupato</option><option value="reserved">Prenotato</option><option value="cleaning">Da riordinare</option></select></label><label>PERSONE<select value={guests} onChange={(event) => setGuests(event.target.value)}><option value="0">0</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option></select></label></div><div className="room-control-buttons"><button className="room-primary" type="button" disabled={busy || (status === "free" && guests !== "0")} onClick={() => void onSave(table.id, status, Number(guests))}>SALVA STATO</button><button className="room-secondary" type="button" disabled={busy} onClick={() => void onFree(table.id)}>LIBERA TAVOLO</button></div></section>;
}
