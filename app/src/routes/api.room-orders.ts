import { createFileRoute } from "@tanstack/react-router";
import { bindings } from "../lib/bindings.server";
import { sendStaffOrderPush } from "../lib/push.server";

const COOKIE = "__Host-la-risata-booking";
const ALLOWED_ORIGINS = new Set([
  "https://menu.larisatapescara.it",
  "https://preview.larisatapescara.it",
]);
const STATUSES = new Set(["new", "accepted", "preparing", "ready", "completed", "rejected"]);
type OrderItem = { name: string; quantity: number; unit_cents?: number; options: string[] };

function json(data: unknown, status = 200, origin?: string) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return new Response(JSON.stringify(data), { status, headers });
}
function sameOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  return Boolean(origin) && origin === new URL(request.url).origin;
}
function text(value: unknown, max = 500) {
  return typeof value === "string" && value.length <= max ? value.trim() : "";
}
function validCents(value: unknown) {
  return value === undefined || (Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 10000000);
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
async function hasStaffSession(request: Request, secret: string) {
  const raw = request.headers.get("Cookie") ?? "";
  const token = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
  if (!token) return false;
  const [expiryText, signature] = token.split(".");
  const expiry = Number(expiryText);
  if (!Number.isSafeInteger(expiry) || expiry <= Math.floor(Date.now() / 1000) || !/^[a-f0-9]{64}$/.test(signature ?? "")) return false;
  const expected = await signSession(expiry, secret);
  return safeEqual(new TextEncoder().encode(signature), new TextEncoder().encode(expected));
}
function escapeHtml(value: string) {
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return value.replace(/[&<>"']/g, (char) => entities[char] ?? char);
}
async function sendOrderEmail(order: { order_number: string; table_number: number; covers: number; items: OrderItem[]; notes: string; created_at: string }) {
  const { RESEND_API_KEY, BOOKING_EMAIL_FROM } = bindings();
  if (!RESEND_API_KEY || !BOOKING_EMAIL_FROM) return "not_configured";
  const rows = order.items.map((item) => {
    const options = item.options.length ? `<ul>${item.options.map((option) => `<li>${escapeHtml(option)}</li>`).join("")}</ul>` : "";
    return `<li><strong>${item.quantity} × ${escapeHtml(item.name)}</strong>${options}</li>`;
  }).join("");
  const date = new Date(order.created_at).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Rome" });
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: BOOKING_EMAIL_FROM,
        to: ["onfire.spoltore@gmail.com"],
        subject: `Nuovo ordine sala · Tavolo ${order.table_number} · ${order.order_number}`,
        html: `<div style="font-family:Arial,sans-serif;color:#30271f;max-width:620px;margin:auto;background:#fff9ef;padding:24px"><h1 style="color:#a94f38">LA RISATA · NUOVA COMANDA</h1><h2>Ordine ${escapeHtml(order.order_number)}</h2><p><strong>Tavolo:</strong> ${order.table_number}<br><strong>Coperti:</strong> ${order.covers}<br><strong>Ricevuto:</strong> ${escapeHtml(date)}</p><h3>Prodotti</h3><ul>${rows}</ul><p><strong>Note:</strong> ${escapeHtml(order.notes || "Nessuna")}</p></div>`,
      }),
    });
    if (response.ok) return "sent";
    console.error("La Risata order email failed", response.status, (await response.text().catch(() => "")).slice(0, 800));
    return "failed";
  } catch (error) {
    console.error("La Risata order email exception", error instanceof Error ? error.message : "unknown");
    return "failed";
  }
}

export const Route = createFileRoute("/api/room-orders")({
  server: { handlers: {
    OPTIONS: async ({ request }) => {
      const origin = request.headers.get("Origin") ?? "";
      if (!ALLOWED_ORIGINS.has(origin)) return json({ error: "origin_not_allowed" }, 403);
      return new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
        "Vary": "Origin",
      } });
    },
    POST: async ({ request }) => {
      const origin = request.headers.get("Origin") ?? "";
      if (!ALLOWED_ORIGINS.has(origin)) return json({ error: "origin_not_allowed" }, 403);
      const length = Number(request.headers.get("Content-Length") ?? 0);
      if (length > 24000) return json({ error: "payload_too_large" }, 413, origin);
      const rawBody = await request.text();
      if (rawBody.length > 24000) return json({ error: "payload_too_large" }, 413, origin);
      const body = (() => { try { return JSON.parse(rawBody) as Record<string, unknown>; } catch { return null; } })();
      if (!body || body.fulfilment !== "tavolo" || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 60) {
        return json({ error: "invalid_order" }, 400, origin);
      }
      const tableNumber = Number(body.table_number);
      const covers = Number(body.covers);
      if (!Number.isInteger(tableNumber) || tableNumber < 1 || tableNumber > 15 || !Number.isInteger(covers) || covers < 1 || covers > 30) {
        return json({ error: "missing_table_details" }, 400, origin);
      }
      const items: OrderItem[] = [];
      for (const raw of body.items as unknown[]) {
        if (!raw || typeof raw !== "object") return json({ error: "invalid_item" }, 400, origin);
        const item = raw as Record<string, unknown>;
        if (!text(item.name, 120) || !Number.isInteger(item.quantity) || Number(item.quantity) < 1 || Number(item.quantity) > 30 || !validCents(item.unit_cents)) {
          return json({ error: "invalid_item" }, 400, origin);
        }
        const options = Array.isArray(item.options) ? item.options.slice(0, 20).map((value) => text(value, 160)).filter(Boolean) : [];
        items.push({ name: text(item.name, 120), quantity: Number(item.quantity), ...(item.unit_cents !== undefined ? { unit_cents: Number(item.unit_cents) } : {}), options });
      }
      const notes = text(body.notes, 1000);
      const { DB } = bindings();
      if (!DB) return json({ error: "orders_unavailable" }, 503, origin);

      const networkKey = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(request.headers.get("cf-connecting-ip") ?? "unknown"));
      const requestKey = Array.from(new Uint8Array(networkKey), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const now = new Date().toISOString();
      await DB.prepare("INSERT INTO room_order_rate_limits (request_key,request_count,window_started_at) VALUES (?,1,?) ON CONFLICT(request_key) DO UPDATE SET request_count = CASE WHEN datetime(window_started_at) < datetime('now','-5 minutes') THEN 1 ELSE request_count + 1 END, window_started_at = CASE WHEN datetime(window_started_at) < datetime('now','-5 minutes') THEN excluded.window_started_at ELSE window_started_at END")
        .bind(requestKey, now).run();
      const rate = await DB.prepare("SELECT request_count FROM room_order_rate_limits WHERE request_key = ?").bind(requestKey).first<{ request_count: number }>();
      if ((rate?.request_count ?? 0) > 8) return json({ error: "rate_limited" }, 429, origin);

      const id = crypto.randomUUID();
      const orderNumber = "LR-" + id.slice(0, 6).toUpperCase();
      const createdAt = new Date().toISOString();
      await DB.prepare("INSERT INTO room_orders (id,order_number,table_number,covers,items_json,notes,status,source,created_at,updated_at) VALUES (?,?,?,?,?,?,'new','qr',?,?)")
        .bind(id, orderNumber, tableNumber, covers, JSON.stringify(items), notes, createdAt, createdAt).run();

      const notificationOrder = { order_number: orderNumber, table_number: tableNumber, covers, items, notes, created_at: createdAt };
      const [emailStatus] = await Promise.all([
        sendOrderEmail(notificationOrder),
        sendStaffOrderPush(DB, notificationOrder).catch((error) => {
          console.error("La Risata order push exception", error instanceof Error ? error.message : "unknown");
          return "failed";
        }),
      ]);
      return json({ ok: true, id, order_number: orderNumber, created_at: createdAt, emailStatus }, 201, origin);
    },
    GET: async ({ request }) => {
      const { DB, BOOKING_SESSION_SECRET } = bindings();
      if (!DB) return Response.json({ error: "database_unavailable" }, { status: 503 });
      if (!BOOKING_SESSION_SECRET || !(await hasStaffSession(request, BOOKING_SESSION_SECRET))) return Response.json({ error: "unauthorized" }, { status: 401 });
      const result = await DB.prepare("SELECT id,order_number,table_number,covers,items_json,notes,status,created_at,updated_at,completed_at FROM room_orders WHERE created_at >= datetime('now','-14 days') ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'accepted' THEN 1 WHEN 'preparing' THEN 2 WHEN 'ready' THEN 3 ELSE 4 END, created_at DESC LIMIT 150").all();
      const orders = (result.results ?? []).map((row) => ({
        ...row,
        items: (() => { try { return JSON.parse(String(row.items_json)) as OrderItem[]; } catch { return []; } })(),
      }));
      return Response.json({ orders }, { headers: { "Cache-Control": "no-store" } });
    },
    PATCH: async ({ request }) => {
      if (!sameOrigin(request)) return Response.json({ error: "forbidden" }, { status: 403 });
      const { DB, BOOKING_SESSION_SECRET } = bindings();
      if (!DB) return Response.json({ error: "database_unavailable" }, { status: 503 });
      if (!BOOKING_SESSION_SECRET || !(await hasStaffSession(request, BOOKING_SESSION_SECRET))) return Response.json({ error: "unauthorized" }, { status: 401 });
      const body = await request.json().catch(() => null) as { id?: unknown; status?: unknown } | null;
      if (!body || typeof body.id !== "string" || body.id.length > 64 || typeof body.status !== "string" || !STATUSES.has(body.status)) {
        return Response.json({ error: "invalid_update" }, { status: 400 });
      }
      const now = new Date().toISOString();
      const result = await DB.prepare("UPDATE room_orders SET status = ?, updated_at = ?, completed_at = CASE WHEN ? = 'completed' THEN ? WHEN ? != 'completed' THEN NULL ELSE completed_at END WHERE id = ?")
        .bind(body.status, now, body.status, now, body.status, body.id).run();
      if (!result.meta.changes) return Response.json({ error: "not_found" }, { status: 404 });
      return Response.json({ ok: true });
    },
  } },
});
