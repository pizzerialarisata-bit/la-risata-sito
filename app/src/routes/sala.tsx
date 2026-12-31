import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/sala")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }, { title: "Gestione sala | La Risata" }] }),
  component: RoomPage,
});

type RoomStatus = "free" | "occupied" | "reserved" | "cleaning";
type RoomTable = { id: number; status: RoomStatus; guests: number; started_at: string | null; group_id: string | null; customer_name?: string | null };
type TableOrderItem = { name: string; quantity: number; unit_cents: number; options?: string[] };
type TableOrder = { id: string; status: string; table_number: string; table_numbers?: number[]; covers: number; created_at: string; accepted_at?: string | null; status_history?: Array<{ status: string; at: string }>; order: { items?: TableOrderItem[]; notes?: string } };
function displayTime(value?: string | null) { if (!value) return "—"; const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : value.replace(" ", "T") + "Z"; const date = new Date(normalized); return Number.isNaN(date.getTime()) ? "—" : date.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" }); }
const orderStatusLabel: Record<string, string> = { new: "NUOVO", accepted: "ACCETTATO", preparing: "IN PREPARAZIONE", ready: "PRONTO", completed: "COMPLETATO", rejected: "RIFIUTATO" };
const nextOrderStatus: Record<string, string> = { new: "accepted", accepted: "preparing", preparing: "ready", ready: "completed" };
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
async function ordersRequest(method: "GET" | "PATCH", body?: Record<string, unknown>) {
  const response = await fetch("/api/orders", {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json() as { error?: string; orders?: TableOrder[]; ok?: boolean };
  if (!response.ok) throw new Error(data.error ?? "orders_unavailable");
  return data;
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
  const [view, setView] = useState<"room" | "orders" | "booking" | "posters">("room");
  const [standaloneOrders, setStandaloneOrders] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") === "orders") {
      const timer = window.setTimeout(() => {
        setStandaloneOrders(true);
        setView("orders");
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, []);
  const [orders, setOrders] = useState<TableOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState("");
  const [ordersNotice, setOrdersNotice] = useState("");
  const [ordersFilter, setOrdersFilter] = useState<"open" | "new" | "preparing" | "ready" | "all">("open");
  const [orderBusyId, setOrderBusyId] = useState("");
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

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    try {
      const result = await ordersRequest("GET");
      setOrders(result.orders ?? []);
      setOrdersError("");
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      if (code === "unauthorized") setAuthenticated(false);
      setOrdersError("Non riesco a caricare gli ordini. Riprova.");
    } finally {
      setOrdersLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!authenticated || view !== "orders") return;
    const timer = window.setTimeout(() => { void loadOrders(); }, 0);
    const interval = window.setInterval(() => { void loadOrders(); }, 5000);
    return () => { window.clearTimeout(timer); window.clearInterval(interval); };
  }, [authenticated, view, loadOrders]);

  async function updateOrderStatus(id: string, status: string) {
    setOrderBusyId(id); setOrdersError(""); setOrdersNotice("");
    try {
      await ordersRequest("PATCH", { id, status });
      setOrdersNotice(status === "accepted" ? "Ordine accettato." : status === "preparing" ? "Ordine in preparazione." : status === "ready" ? "Ordine pronto." : status === "completed" ? "Ordine completato." : "Ordine rifiutato.");
      await loadOrders();
    } catch {
      setOrdersError("Non è stato possibile aggiornare l'ordine.");
    } finally {
      setOrderBusyId("");
    }
  }
  async function updateOrderTables(order: TableOrder, tableId: number) {
    const current = order.table_numbers?.length ? order.table_numbers : [Number(order.table_number)];
    const next = current.includes(tableId) ? current.filter((id) => id !== tableId) : [...current, tableId];
    if (!next.includes(Number(order.table_number))) next.push(Number(order.table_number));
    setOrderBusyId(order.id); setOrdersError("");
    try { await ordersRequest("PATCH", { id: order.id, table_numbers: next.sort((x, y) => x - y) }); await loadOrders(); }
    catch { setOrdersError("Non è stato possibile aggiornare i tavoli dell'ordine."); }
    finally { setOrderBusyId(""); }
  }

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
  const newOrdersCount = orders.filter((order) => order.status === "new").length;
  const visibleOrders = orders.filter((order) => {
    if (ordersFilter === "open") return !["completed", "rejected"].includes(order.status);
    if (ordersFilter === "all") return true;
    return order.status === ordersFilter;
  });
  const renderTable = (id: number) => {
    const table = tableById(id);
    if (!table) return <div className="room-table-card" key={id}>T{id}<small>IN ATTESA DATABASE</small></div>;
    const isSelected = selected.includes(id);
    const joined = Boolean(table.group_id);
    return <button type="button" key={id} disabled={busy} onClick={() => setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])} className={`room-table-card room-${table.status}${isSelected ? " room-selected" : ""}${joined ? " room-joined" : ""}`} aria-pressed={isSelected}>
      <span className="room-table-number">T{id}</span><strong>{table.customer_name ? table.customer_name.toLocaleUpperCase("it-IT") : statusLabel[table.status]}</strong><small>{table.guests ? table.guests + (table.guests === 1 ? " PERSONA" : " PERSONE") : "2 POSTI"}</small>{table.started_at && <small>DALLE {displayTime(table.started_at)}</small>}{joined && <small>TAVOLO UNITO</small>}
    </button>;
  };

  return <main className="room-admin-page">
    <header className="room-admin-top"><Link to="/">← SITO LA RISATA</Link><span>LA RISATA · AREA RISERVATA</span></header>
    {!authenticated ? <section className="room-login-wrap"><div className="room-login-card"><span className="room-kicker">ACCESSO STAFF</span><h1>GESTIONE<br/><em>SALA.</em></h1><p>Un solo accesso condiviso per tutti i telefoni dello staff.</p><form onSubmit={login}><label>Password amministratore<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>{error && <p className="room-error" role="alert">{error}</p>}<button className="room-primary" type="submit" disabled={busy}>{busy ? "ATTENDI…" : "ACCEDI ↗"}</button></form></div></section> : <section className="room-content">
      <div className="room-heading"><div><span className="room-kicker">LA RISATA · CONTROL ROOM</span><h1>GESTIONE <em>SALA.</em></h1><p>15 tavoli · gestione condivisa in tempo reale</p></div><button className="room-logout" onClick={logout}>ESCI</button></div>
      {!standaloneOrders && <nav className="room-panel-tabs" aria-label="Sezioni gestione">
        <button type="button" className={view === "room" ? "active" : ""} onClick={() => setView("room")}>SALA</button>
        <button type="button" className={view === "orders" ? "active" : ""} onClick={() => setView("orders")}>ORDINI{newOrdersCount > 0 ? " · " + newOrdersCount : ""}</button>
        <button type="button" className={view === "booking" ? "active" : ""} onClick={() => setView("booking")}>PRENOTAZIONI</button><button type="button" className={view === "posters" ? "active" : ""} onClick={() => setView("posters")}>LOCANDINE</button>
      </nav>}
      {view === "booking" ? <section className="room-integrated-panel"><iframe title="Gestione prenotazioni La Risata" src="/booking/admin" loading="eager" /></section> : view === "posters" ? <section className="room-integrated-panel"><iframe title="Gestione locandine La Risata" src="/posters" loading="eager" /></section> : view === "room" ? <>
      <div className="room-session-controls"><label>DATA<input type="date" value={date} onChange={(event) => { setLoading(true); setDate(event.target.value); setSelected([]); }} /></label><label>TURNO<select value={time} onChange={(event) => { setLoading(true); setTime(event.target.value); setSelected([]); }}>{slots.map((slot) => <option key={slot.value} value={slot.value}>{slot.label}</option>)}</select></label>{isMonday ? <div className="room-service-toggle"><span>SERVIZIO DEL LUNEDÌ · {isOpen ? "APERTO" : "CHIUSO"}</span><button type="button" disabled={busy} onClick={() => void toggleService()}>{isOpen ? "CHIUDI ENTRAMBI I TURNI" : "APRI ENTRAMBI I TURNI"}</button></div> : <div className="room-service-always"><span>SERVIZIO</span><strong>SEMPRE APERTO</strong></div>}</div>
      <div className="room-stats"><div><strong>{freeCount}</strong><span>LIBERI</span></div><div><strong>{occupiedCount}</strong><span>OCCUPATI</span></div><div><strong>{reservedCount}</strong><span>PRENOTATI</span></div><div><strong>{tables.length}</strong><span>TAVOLI TOTALI</span></div></div>
      <div className="room-legend"><span><i className="dot dot-free"/> LIBERO</span><span><i className="dot dot-occupied"/> OCCUPATO</span><span><i className="dot dot-reserved"/> PRENOTATO</span><span><i className="dot dot-cleaning"/> DA RIORDINARE</span></div>
      {error && <p className="room-error" role="alert">{error}</p>}
      <div className="room-floor"><div className="room-entrance">INGRESSO / ACCOGLIENZA</div>{loading ? <p>Caricamento tavoli…</p> : <><div className="room-pairs">{pairs.map((pair, index) => <div className="room-pair" key={index}>{renderTable(pair[0])}{renderTable(pair[1])}</div>)}</div><div className="room-single">{renderTable(15)}</div></>}</div>
      </> : <section className="room-orders-panel">
        <div className="room-orders-heading"><div><span className="room-kicker">ORDINI DAL MENÙ DIGITALE</span><h2>ORDINI RICEVUTI</h2><p>Aggiornamento automatico ogni 5 secondi.</p></div><button type="button" className="room-secondary-action" onClick={() => void loadOrders()} disabled={ordersLoading}>{ordersLoading ? "AGGIORNO…" : "AGGIORNA"}</button></div>
        <div className="room-order-filters">
          <button type="button" className={ordersFilter === "open" ? "active" : ""} onClick={() => setOrdersFilter("open")}>APERTE</button>
          <button type="button" className={ordersFilter === "new" ? "active" : ""} onClick={() => setOrdersFilter("new")}>NUOVI</button>
          <button type="button" className={ordersFilter === "preparing" ? "active" : ""} onClick={() => setOrdersFilter("preparing")}>IN PREPARAZIONE</button>
          <button type="button" className={ordersFilter === "ready" ? "active" : ""} onClick={() => setOrdersFilter("ready")}>PRONTI</button>
          <button type="button" className={ordersFilter === "all" ? "active" : ""} onClick={() => setOrdersFilter("all")}>TUTTI</button>
        </div>
        {ordersError && <p className="room-error" role="alert">{ordersError}</p>}
        {ordersNotice && <p className="room-orders-notice" role="status">{ordersNotice}</p>}
        {ordersLoading && orders.length === 0 ? <p className="room-orders-empty">Caricamento ordini…</p> : visibleOrders.length === 0 ? <div className="room-orders-empty"><strong>Nessun ordine</strong><p>Gli ordini inviati dal menù compariranno qui.</p></div> : <div className="room-order-grid">
          {visibleOrders.map((order) => <article className={"room-order-card order-" + order.status} key={order.id}>
            <div className="room-order-card-head"><div><span className="room-order-number">ORDINE #{order.id.slice(0, 6).toUpperCase()}</span><strong>TAVOLO {(order.table_numbers?.length ? order.table_numbers : [Number(order.table_number)]).map((id) => "T" + id).join(" + ")}</strong></div><span className={"room-order-status status-" + order.status}>{orderStatusLabel[order.status] || order.status}</span></div>
            <div className="room-order-meta">{order.covers} {order.covers === 1 ? "COPERTO" : "COPERTI"} · RICEVUTO {displayTime(order.created_at)}{order.accepted_at ? " · ACCETTATO " + displayTime(order.accepted_at) : ""}</div>
            <div className="room-order-timeline">{(order.status_history || []).map((entry, index) => <span key={order.id + "-history-" + index}>{orderStatusLabel[entry.status] || entry.status}: {displayTime(entry.at)}</span>)}</div>
            <div className="room-order-table-picker"><span>AGGIUNGI TAVOLO (2 POSTI)</span>{[-1, 1].filter((offset) => Number(order.table_number) + offset >= 1 && Number(order.table_number) + offset <= 15).map((offset) => { const candidate = Number(order.table_number) + offset; const chosen = (order.table_numbers || [Number(order.table_number)]).includes(candidate); return <button type="button" key={candidate} className={chosen ? "selected" : ""} disabled={orderBusyId === order.id} onClick={() => void updateOrderTables(order, candidate)}>T{candidate} {chosen ? "✓" : "+"}</button>; })}</div>
            <div className="room-order-items">{(order.order?.items || []).map((item, index) => <div className="room-order-item" key={order.id + "-" + index}>
              <strong>{item.quantity}×</strong><div><b>{item.name}</b>{(item.options || []).map((option, optionIndex) => <small key={optionIndex}>{option}</small>)}</div>
            </div>)}</div>
            {order.order?.notes && <p className="room-order-notes"><b>NOTE:</b> {order.order.notes}</p>}
            <div className="room-order-actions">
              {nextOrderStatus[order.status] && <button type="button" disabled={orderBusyId === order.id} onClick={() => void updateOrderStatus(order.id, nextOrderStatus[order.status])}>{orderBusyId === order.id ? "SALVO…" : ({ accepted: "ACCETTA ORDINE", preparing: "IN PREPARAZIONE", ready: "SEGNA COME PRONTO", completed: "COMPLETATO" } as Record<string, string>)[nextOrderStatus[order.status]]}</button>}
              {order.status === "new" && <button type="button" className="room-order-reject" disabled={orderBusyId === order.id} onClick={() => void updateOrderStatus(order.id, "rejected")}>RIFIUTA</button>}
            </div>
          </article>)}
        </div>}
      </section>}
    </section>}
  </main>;
}

function TableEditor({ table, busy, onSave, onFree }: { table: RoomTable; busy: boolean; onSave: (id: number, status: RoomStatus, guests: number) => Promise<void>; onFree: (id: number) => Promise<void> }) {
  const [status, setStatus] = useState<RoomStatus>(table.status);
  const [guests, setGuests] = useState(String(table.guests));
  return <section className="room-editor"><span className="room-kicker">GESTIONE TAVOLO T{table.id}{table.customer_name ? " · " + table.customer_name : ""}</span><div className="room-editor-fields"><label>STATO<select value={status} onChange={(event) => { const next = event.target.value as RoomStatus; setStatus(next); if (next === "free" || next === "cleaning") setGuests("0"); else if (guests === "0") setGuests("1"); }}><option value="free">Libero</option><option value="occupied">Occupato</option><option value="reserved">Prenotato</option><option value="cleaning">Da riordinare</option></select></label><label>PERSONE<select value={guests} onChange={(event) => setGuests(event.target.value)}>{Array.from({ length: 31 }, (_, count) => <option key={count} value={count}>{count}</option>)}</select></label></div><div className="room-control-buttons"><button className="room-primary" type="button" disabled={busy || (status === "free" && guests !== "0")} onClick={() => void onSave(table.id, status, Number(guests))}>SALVA STATO</button><button className="room-secondary" type="button" disabled={busy} onClick={() => void onFree(table.id)}>LIBERA TAVOLO</button></div></section>;
}
