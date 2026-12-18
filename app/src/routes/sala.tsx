import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/sala")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }, { title: "Gestione sala | La Risata" }] }),
  component: RoomPage,
});

type RoomStatus = "free" | "occupied" | "reserved" | "cleaning";
type RoomTable = { id: number; status: RoomStatus; guests: number; started_at: string | null; group_id: string | null };
type Booking = { id: string; customer_name: string; booking_date: string; booking_time: string; guests: number; notes: string | null; status: "pending" | "approved" | "rejected"; table_id: number | null };
const statusLabel: Record<RoomStatus, string> = { free: "LIBERO", occupied: "OCCUPATO", reserved: "PRENOTATO", cleaning: "DA RIORDINARE" };
const pad = (value: number) => String(value).padStart(2, "0");
const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const todayKey = () => dateKey(new Date());
const monthLabel = (date: Date) => date.toLocaleDateString("it-IT", { month: "long", year: "numeric" });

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
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [roomResponse, bookingResponse] = await Promise.all([
        fetch("/api/room", { cache: "no-store" }),
        fetch("/api/booking", { cache: "no-store" }),
      ]);
      if (roomResponse.status === 401 || bookingResponse.status === 401) { setAuthenticated(false); setTables([]); setBookings([]); return; }
      if (!roomResponse.ok || !bookingResponse.ok) throw new Error("room_unavailable");
      const roomData = await roomResponse.json() as { tables: RoomTable[] };
      const bookingData = await bookingResponse.json() as { bookings: Booking[] };
      setTables(roomData.tables); setBookings(bookingData.bookings); setAuthenticated(true); setError("");
    } catch { setError("Non riesco a caricare tavoli e prenotazioni. Verifica che il database sia configurato."); }
    finally { setLoading(false); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial protected data fetch.
  useEffect(() => { void refresh(); }, [refresh]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try { await bookingRequest("login", { password }); setPassword(""); await refresh(); }
    catch (err) { const code = err instanceof Error ? err.message : ""; setError(code === "admin_not_configured" ? "Area riservata non ancora configurata su Cloudflare." : code === "invalid_credentials" ? "Password non corretta." : "Accesso non riuscito."); }
    finally { setBusy(false); }
  }
  async function logout() {
    try { await bookingRequest("logout"); } finally { setAuthenticated(false); setTables([]); setBookings([]); }
  }
  async function updateTable(id: number, status: RoomStatus, guests: number) {
    setBusy(true); setError("");
    try { await roomRequest("update", { id, status, guests }); await refresh(); }
    catch { setError("Non è stato possibile aggiornare il tavolo."); }
    finally { setBusy(false); }
  }
  async function mergeSelected() {
    if (selected.length !== 2) return;
    setBusy(true); setError("");
    try { await roomRequest("merge", { ids: selected }); setSelected([]); await refresh(); }
    catch { setError("Impossibile unire i tavoli: controlla che siano entrambi liberi da altri abbinamenti."); }
    finally { setBusy(false); }
  }
  async function unmerge(id: number) {
    setBusy(true); setError("");
    try { await roomRequest("unmerge", { id }); await refresh(); }
    catch { setError("Non è stato possibile separare i tavoli."); }
    finally { setBusy(false); }
  }
  async function assignTable(bookingId: string, tableId: number | null) {
    setBusy(true); setError("");
    try { await bookingRequest("assign_table", { id: bookingId, tableId }); await refresh(); }
    catch (err) { setError(err instanceof Error && err.message === "table_already_assigned" ? "Questo tavolo è già assegnato a un'altra prenotazione nello stesso turno." : "Non è stato possibile assegnare il tavolo."); }
    finally { setBusy(false); }
  }

  const grouped = useMemo(() => tables.filter((table) => table.group_id), [tables]);
  const freeCount = tables.filter((table) => table.status === "free").length;
  const occupiedCount = tables.filter((table) => table.status === "occupied").length;
  const reservedCount = tables.filter((table) => table.status === "reserved").length;
  const pairs = Array.from({ length: 7 }, (_, index) => [index * 2 + 1, index * 2 + 2]);
  const tableById = (id: number) => tables.find((table) => table.id === id);
  const dayBookings = bookings.filter((booking) => booking.booking_date === selectedDate && booking.status !== "rejected").sort((a, b) => a.booking_time.localeCompare(b.booking_time));
  const bookingsByDay = useMemo(() => new Set(bookings.filter((booking) => booking.status !== "rejected").map((booking) => booking.booking_date)), [bookings]);
  const firstWeekday = (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const calendarCells = [...Array(firstWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const renderTable = (id: number) => {
    const table = tableById(id);
    if (!table) return <div className="room-table-card" key={id}>T{id}<small>IN ATTESA DATABASE</small></div>;
    const isSelected = selected.includes(id);
    const joined = Boolean(table.group_id);
    const assigned = dayBookings.filter((booking) => booking.table_id === id);
    return <button type="button" key={id} disabled={busy} onClick={() => setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : current.length < 2 ? [...current, id] : [id])} className={`room-table-card room-${table.status}${isSelected ? " room-selected" : ""}${joined ? " room-joined" : ""}`} aria-pressed={isSelected}>
      <span className="room-table-number">T{id}</span><strong>{statusLabel[table.status]}</strong><small>{table.guests ? `${table.guests} ${table.guests === 1 ? "persona" : "persone"}` : "2 POSTI"}</small>
      {assigned.map((booking) => <small key={booking.id} className="room-table-booking">${booking.booking_time} · ${booking.customer_name}</small>)}
      {table.started_at && <small>DALLE {new Date(`${table.started_at.replace(" ", "T")}Z`).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</small>}{joined && <small>TAVOLO UNITO</small>}
    </button>;
  };

  return <main className="room-admin-page">
    <header className="room-admin-top"><Link to="/">← SITO LA RISATA</Link><span>LA RISATA · AREA RISERVATA</span><Link to="/booking/admin">PRENOTAZIONI ↗</Link></header>
    {!authenticated ? <section className="room-login-wrap"><div className="room-login-card"><span className="room-kicker">ACCESSO STAFF</span><h1>GESTIONE<br/><em>SALA.</em></h1><p>Gestione esclusiva dei 15 tavoli di La Risata.</p><form onSubmit={login}><label>Password amministratore<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>{error && <p className="room-error" role="alert">{error}</p>}<button className="room-primary" type="submit" disabled={busy}>{busy ? "ATTENDI…" : "ACCEDI ↗"}</button></form></div></section> : <section className="room-content">
      <div className="room-heading"><div><span className="room-kicker">LA RISATA · CONTROL ROOM</span><h1>GESTIONE <em>SALA.</em></h1><p>15 tavoli · 30 posti · 7 coppie + 1 tavolo singolo</p></div><button className="room-logout" onClick={logout}>ESCI</button></div>
      <section className="room-calendar-panel">
        <div className="room-calendar-heading"><div><span className="room-kicker">CALENDARIO PRENOTAZIONI</span><h2>{monthLabel(month)}</h2></div><div className="room-calendar-nav"><button type="button" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Mese precedente">←</button><button type="button" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setSelectedDate(todayKey()); }}>OGGI</button><button type="button" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Mese successivo">→</button></div></div>
        <div className="room-calendar-grid">{["LUN","MAR","MER","GIO","VEN","SAB","DOM"].map((day) => <span className="room-calendar-weekday" key={day}>{day}</span>)}{calendarCells.map((day, index) => day === null ? <span className="room-calendar-blank" key={`blank-${index}`} /> : <button type="button" key={day} className={`room-calendar-day${selectedDate === dateKey(new Date(month.getFullYear(), month.getMonth(), day)) ? " active" : ""}${bookingsByDay.has(dateKey(new Date(month.getFullYear(), month.getMonth(), day))) ? " has-bookings" : ""}`} onClick={() => setSelectedDate(dateKey(new Date(month.getFullYear(), month.getMonth(), day)))}><span>{day}</span>{bookingsByDay.has(dateKey(new Date(month.getFullYear(), month.getMonth(), day))) && <i />}</button>)}</div>
        <p className="room-calendar-hint">I giorni con un punto hanno prenotazioni. Seleziona una data per visualizzarle.</p>
      </section>
      <div className="room-stats"><div><strong>{freeCount}</strong><span>LIBERI</span></div><div><strong>{occupiedCount}</strong><span>OCCUPATI</span></div><div><strong>{reservedCount}</strong><span>PRENOTATI</span></div><div><strong>{tables.length}</strong><span>TAVOLI TOTALI</span></div></div>
      <div className="room-legend"><span><i className="dot dot-free"/> LIBERO</span><span><i className="dot dot-occupied"/> OCCUPATO</span><span><i className="dot dot-reserved"/> PRENOTATO</span><span><i className="dot dot-cleaning"/> DA RIORDINARE</span></div>
      {error && <p className="room-error" role="alert">{error}</p>}
      <section className="room-day-bookings"><div className="room-day-bookings-heading"><span className="room-kicker">PRENOTAZIONI DEL GIORNO</span><strong>{new Date(`${selectedDate}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}</strong></div>
        {loading ? <p>Caricamento prenotazioni…</p> : dayBookings.length === 0 ? <p className="room-calendar-hint">Nessuna prenotazione per questa data.</p> : <div className="room-day-bookings-list">{dayBookings.map((booking) => <article className="room-day-booking" key={booking.id}><div className="room-day-booking-info"><strong>{booking.customer_name}</strong><span>{booking.booking_time} · {booking.guests} {booking.guests === 1 ? "persona" : "persone"} · {booking.status === "approved" ? "CONFERMATA" : "IN ATTESA"}</span>{booking.notes && <small>{booking.notes}</small>}</div><label>TAVOLO<select disabled={busy} value={booking.table_id ?? ""} onChange={(event) => void assignTable(booking.id, event.target.value ? Number(event.target.value) : null)}><option value="">Da assegnare</option>{tables.map((table) => <option value={table.id} key={table.id}>T{table.id}{table.group_id ? " · unito" : ""}</option>)}</select></label></article>)}</div>}
      </section>
      <div className="room-floor"><div className="room-entrance">INGRESSO / ACCOGLIENZA</div>{loading ? <p>Caricamento tavoli…</p> : <><div className="room-pairs">{pairs.map((pair, index) => <div className="room-pair" key={index}>{renderTable(pair[0])}{renderTable(pair[1])}</div>)}</div><div className="room-single">{renderTable(15)}</div></>}</div>
      <div className="room-controls"><div><span className="room-kicker">TAVOLI SELEZIONATI: {selected.length}/2</span><p>Seleziona due tavoli liberi per unirli, oppure seleziona un tavolo per gestirlo.</p><div className="room-control-buttons"><button type="button" disabled={busy || selected.length !== 2} onClick={() => void mergeSelected()}>UNISCI I DUE TAVOLI</button><button type="button" className="room-secondary" disabled={busy || selected.length !== 1 || !tableById(selected[0])?.group_id} onClick={() => void unmerge(selected[0])}>SEPARA COPPIA</button><button type="button" className="room-secondary" disabled={busy} onClick={() => setSelected([])}>ANNULLA SELEZIONE</button></div></div></div>
      {selected.length === 1 && tableById(selected[0]) && <TableEditor key={selected[0]} table={tableById(selected[0])!} busy={busy} onSave={updateTable}/>}
      {grouped.length > 0 && <p className="room-group-note">Tavoli attualmente uniti: {Array.from(new Set(grouped.map((table) => table.group_id))).map((group) => grouped.filter((table) => table.group_id === group).map((table) => `T${table.id}`).join(" + ")).join(" · ")}</p>}
    </section>}
  </main>;
}

function TableEditor({ table, busy, onSave }: { table: RoomTable; busy: boolean; onSave: (id: number, status: RoomStatus, guests: number) => Promise<void> }) {
  const [status, setStatus] = useState<RoomStatus>(table.status);
  const [guests, setGuests] = useState(String(table.guests));
  return <section className="room-editor"><span className="room-kicker">GESTIONE TAVOLO T{table.id}</span><div className="room-editor-fields"><label>STATO<select value={status} onChange={(event) => { const next = event.target.value as RoomStatus; setStatus(next); if (next === "free" || next === "cleaning") setGuests("0"); else if (guests === "0") setGuests("1"); }}><option value="free">Libero</option><option value="occupied">Occupato</option><option value="reserved">Prenotato</option><option value="cleaning">Da riordinare</option></select></label><label>PERSONE<select value={guests} onChange={(event) => setGuests(event.target.value)}><option value="0">0</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option></select></label></div><button className="room-primary" type="button" disabled={busy || (status === "free" && guests !== "0")} onClick={() => void onSave(table.id, status, Number(guests))}>SALVA STATO TAVOLO</button></section>;
}
