import { createFileRoute } from "@tanstack/react-router";
import { bindings } from "../lib/bindings.server";
import { sendStaffOrderPush } from "../lib/push.server";

const COOKIE = "__Host-la-risata-booking";
const ALLOWED_MENU_ORIGINS = new Set([
  "https://la-risata-menu-originale.higgsfield.app",
  "https://menu.larisatapescara.it",
  "https://preview.larisatapescara.it",
]);
const ORDER_STATUSES = new Set(["new", "accepted", "preparing", "ready", "completed", "rejected"]);

type OrderItem = { name: string; quantity: number; unit_cents: number; options: string[] };
function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}
function corsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}
function safeText(value: unknown, max: number) {
  return typeof value === "string" && value.trim().length <= max ? value.trim() : "";
}
function validMoney(value: unknown) {
  return Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 10_000_000;
}
function safeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function signSession(expiry: number, secret: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(String(expiry)));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function hasAdminSession(request: Request, secret: string) {
  const raw = request.headers.get("Cookie") ?? "";
  const token = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
  if (!token) return false;
  const [expiryText, signature] = token.split(".");
  const expiry = Number(expiryText);
  if (!Number.isSafeInteger(expiry) || expiry <= Math.floor(Date.now() / 1000) || !/^[a-f0-9]{64}$/.test(signature ?? "")) return false;
  const expected = await signSession(expiry, secret);
  return safeEqual(new TextEncoder().encode(signature), new TextEncoder().encode(expected));
}
function sameOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}
async function hashText(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const Route = createFileRoute("/api/orders")({
  server: { handlers: {
    OPTIONS: async ({ request }) => {
      const origin = request.headers.get("Origin") ?? "";
      if (!ALLOWED_MENU_ORIGINS.has(origin)) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    },
    POST: async ({ request }) => {
      const origin = request.headers.get("Origin") ?? "";
      if (!ALLOWED_MENU_ORIGINS.has(origin)) return json({ error: "origin_not_allowed" }, 403);
      const headers = corsHeaders(origin);
      const length = Number(request.headers.get("Content-Length") ?? 0);
      if (length > 24_000) return json({ error: "payload_too_large" }, 413, headers);
      const rawBody = await request.text();
      if (rawBody.length > 24_000) return json({ error: "payload_too_large" }, 413, headers);
      const body = (() => { try { return JSON.parse(rawBody) as Record<string, unknown>; } catch { return null; } })();
      if (!body || body.fulfilment !== "tavolo" || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 60) {
        return json({ error: "invalid_order" }, 400, headers);
      }

      const customerName = safeText(body.customer_name, 80);
      const tableNumber = safeText(body.table_number, 12);
      const table = Number(tableNumber);
      const covers = Number(body.covers);
      const notes = safeText(body.notes, 1000);
      if (!/^\d{1,2}$/.test(tableNumber) || !Number.isInteger(table) || table < 1 || table > 15) return json({ error: "invalid_table_number" }, 400, headers);
      if (!Number.isInteger(covers) || covers < 1 || covers > 30) return json({ error: "invalid_covers" }, 400, headers);
      if (typeof body.notes !== "string" || body.notes.length > 1000) return json({ error: "invalid_notes" }, 400, headers);

      const items: OrderItem[] = [];
      for (const rawItem of body.items as Array<Record<string, unknown>>) {
        const name = safeText(rawItem.name, 120);
        const quantity = Number(rawItem.quantity);
        const unitCents = rawItem.unit_cents;
        if (!name || !Number.isInteger(quantity) || quantity < 1 || quantity > 30 || !validMoney(unitCents)) {
          return json({ error: "invalid_item" }, 400, headers);
        }
        const options = Array.isArray(rawItem.options)
          ? rawItem.options.slice(0, 20).map((value) => safeText(value, 160)).filter(Boolean)
          : [];
        items.push({ name, quantity, unit_cents: Number(unitCents), options });
      }

      const serviceCents = body.service_cents;
      const totalCents = body.total_cents;
      const calculatedCents = items.reduce((sum, item) => sum + item.unit_cents * item.quantity, 0) + Number(serviceCents);
      if (!validMoney(serviceCents) || Number(serviceCents) !== covers * 150 || !validMoney(totalCents) || calculatedCents !== Number(totalCents)) {
        return json({ error: "invalid_order_total" }, 400, headers);
      }

      const { DB } = bindings();
      if (!DB) return json({ error: "orders_unavailable" }, 503, headers);
      const ipHash = await hashText(request.headers.get("CF-Connecting-IP") ?? "unknown");
      const now = new Date().toISOString();
      await DB.prepare(
        "INSERT INTO table_order_rate_limits (ip_hash, request_count, window_started_at) VALUES (?, 1, ?) ON CONFLICT(ip_hash) DO UPDATE SET request_count = CASE WHEN datetime(window_started_at) < datetime('now','-5 minutes') THEN 1 ELSE request_count + 1 END, window_started_at = CASE WHEN datetime(window_started_at) < datetime('now','-5 minutes') THEN excluded.window_started_at ELSE window_started_at END",
      ).bind(ipHash, now).run();
      const rate = await DB.prepare("SELECT request_count FROM table_order_rate_limits WHERE ip_hash = ?").bind(ipHash).first<{ request_count: number }>();
      if ((rate?.request_count ?? 0) > 80) return json({ error: "rate_limited" }, 429, headers);

      // If this table already has an open order for the same customer, append
      // the new items to that comanda instead of reserving more tables.
      const activeOrders = await DB.prepare(
        "SELECT id, status, table_number, covers, items_json, notes, total_cents, table_numbers_json FROM table_orders WHERE status IN ('new','accepted','preparing','ready') AND created_at >= datetime('now','-8 hours') ORDER BY created_at DESC LIMIT 100",
      ).all<{ id: string; status: string; table_number: string; covers: number; items_json: string; notes: string | null; total_cents: number; table_numbers_json: string | null }>();
      const normalizeName = (value: string) => value.toLocaleLowerCase("it-IT").trim().split(/\s+/).filter(Boolean).join(" ");
      const normalizedCustomer = normalizeName(customerName);
      const matchingOrder = (activeOrders.results ?? []).find((row) => {
        let assigned: number[] = [];
        try { const parsed = JSON.parse(row.table_numbers_json ?? "[]") as unknown; assigned = Array.isArray(parsed) ? parsed.map(Number) : []; } catch { assigned = []; }
        if (assigned.length === 0) assigned = [Number(row.table_number)];
        let existingName = "";
        try { const parsed = JSON.parse(row.items_json) as { customer_name?: string }; existingName = String(parsed.customer_name ?? ""); } catch { existingName = ""; }
        return (assigned.includes(table) || Number(row.table_number) === table) && normalizeName(existingName) === normalizedCustomer;
      });
      const occupiedByAnotherOrder = (activeOrders.results ?? []).some((row) => {
        let assigned: number[] = [];
        try { const parsed = JSON.parse(row.table_numbers_json ?? "[]") as unknown; assigned = Array.isArray(parsed) ? parsed.map(Number) : []; } catch { assigned = []; }
        if (assigned.length === 0) assigned = [Number(row.table_number)];
        return assigned.includes(table);
      });
      if (matchingOrder) {
        let existingOrder: { items?: OrderItem[]; additions?: Array<{ created_at: string; items: OrderItem[]; notes?: string }>; customer_name?: string; table_number?: string; covers?: number; notes?: string; service_cents?: number } = {};
        try { existingOrder = JSON.parse(matchingOrder.items_json); } catch { return json({ error: "existing_order_unreadable" }, 409, headers); }
        const additions = [...(Array.isArray(existingOrder.additions) ? existingOrder.additions : []), { created_at: new Date().toISOString(), items, notes }];
        const updatedOrder = { ...existingOrder, additions };
        const addedCents = items.reduce((sum, item) => sum + item.unit_cents * item.quantity, 0);
        const update = await DB.prepare(
          "UPDATE table_orders SET status = 'new', items_json = ?, notes = ?, total_cents = total_cents + ?, updated_at = ?, status_history_json = json_insert(COALESCE(status_history_json, '[]'), '$[#]', json_object('status','new','at',?)) WHERE id = ? AND status IN ('new','accepted','preparing','ready')",
        ).bind(JSON.stringify(updatedOrder), [matchingOrder.notes, notes].filter(Boolean).join(" | "), addedCents, new Date().toISOString(), new Date().toISOString(), matchingOrder.id).run();
        if ((update.meta?.changes ?? 0) !== 1) return json({ error: "order_changed_retry" }, 409, headers);
        let pushStatus = "skipped";
        try { pushStatus = await sendStaffOrderPush(DB, { id: matchingOrder.id, table_number: matchingOrder.table_number, covers: matchingOrder.covers, items }); } catch { pushStatus = "failed"; }
        const assigned = (() => { try { return JSON.parse(matchingOrder.table_numbers_json ?? "[]") as number[]; } catch { return [Number(matchingOrder.table_number)]; } })();
        return json({ ok: true, addition: true, id: matchingOrder.id, order_number: matchingOrder.id.slice(0, 6).toUpperCase(), table_numbers: assigned, pushStatus }, 200, headers);
      }
      if (occupiedByAnotherOrder) return json({ error: "table_already_in_use" }, 409, headers);

      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      const storedOrder = { items, customer_name: customerName, table_number: tableNumber, covers, notes, service_cents: Number(serviceCents) };
      const italyParts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23",
      }).formatToParts(new Date(createdAt));
      const part = (type: string) => italyParts.find((entry) => entry.type === type)?.value ?? "";
      const bookingDate = part("year") + "-" + part("month") + "-" + part("day");
      const localMinutes = Number(part("hour")) * 60 + Number(part("minute"));
      const bookingTime = localMinutes < 21 * 60 ? "19:30" : "21:00";

      // Each physical table seats two people. Prefer the selected table, then
      // find the first free consecutive run if that choice cannot fit the party.
      const tableCount = Math.ceil(covers / 2);
      const activeRows = await DB.prepare(
        "SELECT table_id FROM room_table_sessions WHERE booking_date = ? AND booking_time = ? AND status IN ('occupied','reserved') UNION SELECT CAST(rt.id AS INTEGER) AS table_id FROM room_tables rt JOIN bookings b ON b.booking_date = ? AND b.booking_time = ? AND b.reservation_status IN ('confirmed','arrived') AND b.archived_at IS NULL AND instr(',' || COALESCE(b.table_numbers, '') || ',', ',' || CAST(rt.id AS TEXT) || ',') > 0",
      ).bind(bookingDate, bookingTime, bookingDate, bookingTime).all<{ table_id: number }>();
      const unavailable = new Set((activeRows.results ?? []).map((row) => Number(row.table_id)));
      const candidates = [table, ...Array.from({ length: 15 }, (_, index) => index + 1).filter((value) => value !== table)];
      const starts = [...candidates.filter((value) => value + tableCount - 1 <= 15)];
      const assigned = starts.find((start) => Array.from({ length: tableCount }, (_, index) => start + index).every((value) => !unavailable.has(value)));
      if (assigned === undefined) return json({ error: "no_consecutive_tables_available" }, 409, headers);
      const tableNumbers = Array.from({ length: tableCount }, (_, index) => assigned + index);
      const tableNumbersJson = JSON.stringify(tableNumbers);
      const statements = [
        DB.prepare(
          "INSERT INTO table_orders (id, status, table_number, covers, items_json, notes, service_cents, total_cents, created_at, updated_at, accepted_at, table_numbers_json, status_history_json) VALUES (?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)",
        ).bind(id, String(assigned), covers, JSON.stringify(storedOrder), notes, Number(serviceCents), Number(totalCents), createdAt, createdAt, tableNumbersJson, JSON.stringify([{ status: "new", at: createdAt }])),
        ...tableNumbers.map((assignedTable) => DB.prepare(
          "INSERT INTO room_table_sessions (booking_date, booking_time, table_id, status, guests, started_at, updated_at) VALUES (?, ?, ?, 'occupied', ?, ?, ?) ON CONFLICT(booking_date, booking_time, table_id) DO UPDATE SET status = 'occupied', guests = excluded.guests, started_at = COALESCE(room_table_sessions.started_at, excluded.started_at), updated_at = excluded.updated_at",
        ).bind(bookingDate, bookingTime, assignedTable, assignedTable === assigned ? covers : 0, createdAt, createdAt)),
      ];
      await DB.batch(statements);

      let pushStatus: string;
      try {
        pushStatus = await sendStaffOrderPush(DB, { id, table_number: String(assigned), covers, items });
      } catch (error) {
        console.error("La Risata staff order push exception", error instanceof Error ? error.message : "unknown");
        pushStatus = "failed";
      }
      return json({ ok: true, id, order_number: id.slice(0, 6).toUpperCase(), table_numbers: tableNumbers, created_at: createdAt, pushStatus }, 201, headers);
    },
    GET: async ({ request }) => {
      const { DB, BOOKING_SESSION_SECRET } = bindings();
      if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
      if (!DB) return json({ error: "database_unavailable" }, 503);
      if (!BOOKING_SESSION_SECRET || !(await hasAdminSession(request, BOOKING_SESSION_SECRET))) return json({ error: "unauthorized" }, 401);
      const rows = await DB.prepare(
        "SELECT id, status, table_number, covers, items_json, created_at, updated_at, accepted_at, table_numbers_json, status_history_json FROM table_orders WHERE created_at >= datetime('now','-14 days') ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'accepted' THEN 1 WHEN 'preparing' THEN 2 WHEN 'ready' THEN 3 ELSE 4 END, created_at DESC LIMIT 200",
      ).all();
      const orders = rows.results.map((row) => ({
        ...row,
        order: (() => { try { return JSON.parse(String(row.items_json)); } catch { return {}; } })(),
        table_numbers: (() => { try { return JSON.parse(String(row.table_numbers_json ?? "[]")); } catch { return [Number(row.table_number)]; } })(),
        status_history: (() => { try { return JSON.parse(String(row.status_history_json ?? "[]")); } catch { return []; } })(),
      }));
      return json({ orders });
    },
    PATCH: async ({ request }) => {
      if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
      const { DB, BOOKING_SESSION_SECRET } = bindings();
      if (!DB) return json({ error: "database_unavailable" }, 503);
      if (!BOOKING_SESSION_SECRET || !(await hasAdminSession(request, BOOKING_SESSION_SECRET))) return json({ error: "unauthorized" }, 401);
      const body = await request.json().catch(() => null) as { id?: unknown; status?: unknown; table_numbers?: unknown } | null;
      if (!body || typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id)) return json({ error: "invalid_update" }, 400);
      if (body.status !== undefined && (typeof body.status !== "string" || !ORDER_STATUSES.has(body.status))) return json({ error: "invalid_update" }, 400);
      let tableNumbersJson: string | null = null;
      if (body.table_numbers !== undefined) {
        const ids = body.table_numbers;
        if (!Array.isArray(ids) || ids.length < 1 || ids.length > 15 || ids.some((id) => !Number.isInteger(id) || Number(id) < 1 || Number(id) > 15) || new Set(ids).size !== ids.length) return json({ error: "invalid_table_selection" }, 400);
        tableNumbersJson = JSON.stringify([...ids].map(Number).sort((x, y) => x - y));
      }
      if (body.status === undefined && tableNumbersJson === null) return json({ error: "invalid_update" }, 400);
      const existing = await DB.prepare("SELECT status, accepted_at, status_history_json, created_at, table_number, table_numbers_json FROM table_orders WHERE id = ?").bind(body.id).first<{ status: string; accepted_at: string | null; status_history_json: string | null; created_at: string; table_number: string; table_numbers_json: string | null }>();
      if (!existing) return json({ error: "order_not_found" }, 404);
      const now = new Date().toISOString();
      const nextStatus = typeof body.status === "string" ? body.status : existing.status;
      let history: Array<{ status: string; at: string }> = [];
      try { history = JSON.parse(existing.status_history_json ?? "[]") as Array<{ status: string; at: string }>; } catch { /* malformed legacy history stays empty */ }
      if (typeof body.status === "string" && body.status !== existing.status) history = [...history, { status: body.status, at: now }];
      const acceptedAt = nextStatus === "accepted" ? (existing.accepted_at ?? now) : existing.accepted_at;
      const statements = [
        DB.prepare("UPDATE table_orders SET status = ?, updated_at = ?, accepted_at = ?, status_history_json = ?, table_numbers_json = COALESCE(?, table_numbers_json) WHERE id = ?")
          .bind(nextStatus, now, acceptedAt, JSON.stringify(history), tableNumbersJson, body.id),
      ];
      let releasedTables: number[] = [];
      if (nextStatus === "completed" && existing.status !== "completed") {
        try {
          const parsed = JSON.parse(existing.table_numbers_json ?? "[]") as unknown;
          releasedTables = Array.isArray(parsed) ? parsed.map(Number).filter((value) => Number.isInteger(value) && value >= 1 && value <= 15) : [];
        } catch { releasedTables = []; }
        if (releasedTables.length === 0) releasedTables = [Number(existing.table_number)].filter((value) => Number.isInteger(value) && value >= 1 && value <= 15);
        const italyParts = new Intl.DateTimeFormat("en-GB", {
          timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
          hour: "2-digit", minute: "2-digit", hourCycle: "h23",
        }).formatToParts(new Date(existing.created_at));
        const part = (type: string) => italyParts.find((entry) => entry.type === type)?.value ?? "";
        const bookingDate = part("year") + "-" + part("month") + "-" + part("day");
        const bookingTime = Number(part("hour")) * 60 + Number(part("minute")) < 21 * 60 ? "19:30" : "21:00";
        statements.push(...releasedTables.map((tableId) => DB.prepare(
          "INSERT INTO room_table_sessions (booking_date, booking_time, table_id, status, guests, started_at, updated_at) VALUES (?, ?, ?, 'free', 0, NULL, ?) ON CONFLICT(booking_date, booking_time, table_id) DO UPDATE SET status = 'free', guests = 0, started_at = NULL, updated_at = excluded.updated_at",
        ).bind(bookingDate, bookingTime, tableId, now)));
      }
      await DB.batch(statements);
      return json({ ok: true, accepted_at: acceptedAt, status_history: history, released_tables: releasedTables });
    },
  } },
});
