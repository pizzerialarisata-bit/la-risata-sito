import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/ordini")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }, { title: "Ordini sala | La Risata" }] }),
  component: OrdersPage,
});

type OrderStatus = "new" | "accepted" | "preparing" | "ready" | "completed" | "rejected";
type OrderItem = { name: string; quantity: number; options?: string[] };
type RoomOrder = {
  id: string;
  order_number: string;
  table_number: number;
  covers: number;
  items: OrderItem[];
  notes: string;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

const statusLabel: Record<OrderStatus, string> = {
  new: "NUOVO",
  accepted: "ACCETTATO",
  preparing: "IN PREPARAZIONE",
  ready: "PRONTO",
  completed: "COMPLETATO",
  rejected: "ANNULLATO",
};
const nextStatus: Partial<Record<OrderStatus, OrderStatus>> = {
  accepted: "preparing",
  preparing: "ready",
  ready: "completed",
};
const nextLabel: Partial<Record<OrderStatus, string>> = {
  accepted: "IN PREPARAZIONE",
  preparing: "SEGNA COME PRONTO",
  ready: "COMPLETATO",
};

function timeLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function OrdersPage() {
  const [orders, setOrders] = useState<RoomOrder[]>([]);
  const [filter, setFilter] = useState<"active" | "all" | "completed" | "rejected">("active");
  const [authenticated, setAuthenticated] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/room-orders", { cache: "no-store" });
      if (response.status === 401) {
        setAuthenticated(false);
        setAuthRequired(true);
        setOrders([]);
        return;
      }
      if (!response.ok) throw new Error("orders_unavailable");
      const data = await response.json() as { orders: RoomOrder[] };
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      setAuthenticated(true);
      setAuthRequired(false);
      setError("");
      setUpdatedAt(new Date().toISOString());
    } catch {
      setError("Non riesco a caricare gli ordini. Verifica la connessione e riprova.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!authenticated) return;
    const timer = window.setInterval(() => { void refresh(); }, 5000);
    return () => window.clearInterval(timer);
  }, [authenticated, refresh]);

  async function updateOrder(id: string, status: OrderStatus) {
    setBusyId(id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/room-orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "update_failed");
      setNotice(status === "rejected" ? "Ordine annullato." : `Ordine aggiornato: ${statusLabel[status]}.`);
      await refresh();
    } catch {
      setError("Non è stato possibile aggiornare l'ordine. Riprova.");
    } finally {
      setBusyId("");
    }
  }

  const activeCount = orders.filter((order) => ["new", "accepted", "preparing", "ready"].includes(order.status)).length;
  const newCount = orders.filter((order) => order.status === "new").length;
  const visible = useMemo(() => orders.filter((order) => {
    if (filter === "active") return ["new", "accepted", "preparing", "ready"].includes(order.status);
    if (filter === "completed") return order.status === "completed";
    if (filter === "rejected") return order.status === "rejected";
    return true;
  }), [orders, filter]);

  return (
    <main className="order-admin-page">
      <header className="order-admin-top">
        <a href="/app">← APP STAFF</a>
        <span>LA RISATA · AREA RISERVATA</span>
        <button type="button" onClick={() => void refresh()} disabled={loading}>AGGIORNA ↻</button>
      </header>

      <section className="order-admin-content" aria-labelledby="orders-title">
        <div className="order-admin-heading">
          <div>
            <span className="order-kicker">LA RISATA · CONTROL ROOM</span>
            <h1 id="orders-title">ORDINI <em>SALA.</em></h1>
            <p>Comande ricevute dai QR code dei tavoli · aggiornamento automatico</p>
          </div>
          <div className="order-admin-counter">
            <strong>{activeCount}</strong>
            <span>DA GESTIRE</span>
          </div>
        </div>

        <div className="order-admin-stats">
          <div><strong>{newCount}</strong><span>NUOVI</span></div>
          <div><strong>{orders.filter((order) => order.status === "preparing").length}</strong><span>IN PREPARAZIONE</span></div>
          <div><strong>{orders.filter((order) => order.status === "ready").length}</strong><span>PRONTI</span></div>
        </div>

        <div className="order-admin-toolbar">
          <div className="order-admin-filters" aria-label="Filtra ordini">
            <button type="button" className={filter === "active" ? "active" : ""} onClick={() => setFilter("active")}>DA GESTIRE</button>
            <button type="button" className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>TUTTI</button>
            <button type="button" className={filter === "completed" ? "active" : ""} onClick={() => setFilter("completed")}>COMPLETATI</button>
            <button type="button" className={filter === "rejected" ? "active" : ""} onClick={() => setFilter("rejected")}>ANNULLATI</button>
          </div>
          {updatedAt && <span className="order-updated">AGGIORNATO {new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(updatedAt))}</span>}
        </div>

        {error && <p className="order-error" role="alert">{error}</p>}
        {notice && <p className="order-success" role="status">{notice}</p>}

        {authRequired ? (
          <div className="order-empty">
            <strong>ACCESSO STAFF RICHIESTO</strong>
            <p>Accedi prima dalla scheda Prenotazioni o Sala, poi torna qui: l'accesso è condiviso.</p>
            <a href="/booking/admin">VAI ALLE PRENOTAZIONI ↗</a>
          </div>
        ) : loading ? (
          <p className="order-empty">Caricamento ordini…</p>
        ) : visible.length === 0 ? (
          <div className="order-empty">
            <strong>{filter === "active" ? "NESSUN ORDINE DA GESTIRE" : "NESSUN ORDINE IN QUESTA SEZIONE"}</strong>
            <p>Quando un cliente invia una comanda dal QR code, la vedrai comparire qui.</p>
          </div>
        ) : (
          <div className="order-admin-list">
            {visible.map((order) => (
              <article className={`order-card order-${order.status}`} key={order.id}>
                <div className="order-card-head">
                  <div>
                    <span className="order-kicker">COMANDA · {order.order_number}</span>
                    <h2>TAVOLO {order.table_number}</h2>
                  </div>
                  <span className={`order-status order-status-${order.status}`}>{statusLabel[order.status]}</span>
                </div>
                <div className="order-card-meta">
                  <span><strong>{order.covers}</strong> {order.covers === 1 ? "COPERTO" : "COPERTI"}</span>
                  <span>RICEVUTO ALLE <strong>{timeLabel(order.created_at)}</strong></span>
                </div>
                <div className="order-items">
                  {order.items.map((item, index) => (
                    <div className="order-item" key={`${order.id}-${index}`}>
                      <strong>{item.quantity} ×</strong>
                      <div><b>{item.name}</b>{item.options?.length ? <ul>{item.options.map((option, optionIndex) => <li key={optionIndex}>{option}</li>)}</ul> : null}</div>
                    </div>
                  ))}
                </div>
                {order.notes && <p className="order-notes"><strong>NOTE:</strong> {order.notes}</p>}
                {order.status === "new" ? (
                  <div className="order-card-actions">
                    <button type="button" className="order-action-primary" disabled={busyId === order.id} onClick={() => void updateOrder(order.id, "accepted")}>{busyId === order.id ? "SALVATAGGIO…" : "ACCETTA ORDINE"}</button>
                    <button type="button" className="order-action-danger" disabled={busyId === order.id} onClick={() => void updateOrder(order.id, "rejected")}>ANNULLA</button>
                  </div>
                ) : nextStatus[order.status] ? (
                  <div className="order-card-actions">
                    <button type="button" className="order-action-primary" disabled={busyId === order.id} onClick={() => void updateOrder(order.id, nextStatus[order.status]!)}>{busyId === order.id ? "SALVATAGGIO…" : nextLabel[order.status]}</button>
                  </div>
                ) : order.status === "completed" ? (
                  <p className="order-completed-label">ORDINE COMPLETATO · {timeLabel(order.completed_at ?? order.updated_at)}</p>
                ) : (
                  <p className="order-completed-label">ORDINE ANNULLATO</p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
