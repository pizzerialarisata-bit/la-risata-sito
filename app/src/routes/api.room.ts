import { createFileRoute } from "@tanstack/react-router";
import { bindings } from "../lib/bindings.server";

const COOKIE = "__Host-la-risata-booking";
type RoomStatus = "free" | "occupied" | "reserved" | "cleaning";
const TIMES = ["19:30", "21:00"];
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
function sameOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}
function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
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
async function hasSession(request: Request, secret: string) {
  const raw = request.headers.get("Cookie") ?? "";
  const token = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
  if (!token) return false;
  const [expiryText, signature] = token.split(".");
  const expiry = Number(expiryText);
  if (!Number.isSafeInteger(expiry) || expiry <= Math.floor(Date.now() / 1000) || !/^[a-f0-9]{64}$/.test(signature ?? "")) return false;
  const expected = await signSession(expiry, secret);
  return safeEqual(new TextEncoder().encode(signature), new TextEncoder().encode(expected));
}
function validSelection(date: unknown, time: unknown): date is string {
  return typeof date === "string" && validDate(date) && typeof time === "string" && TIMES.includes(time);
}

export const Route = createFileRoute("/api/room")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { DB, BOOKING_SESSION_SECRET } = bindings();
        if (!DB) return json({ error: "database_unavailable" }, 503);
        if (!BOOKING_SESSION_SECRET || !(await hasSession(request, BOOKING_SESSION_SECRET))) return json({ error: "unauthorized" }, 401);
        const url = new URL(request.url);
        const date = url.searchParams.get("date") ?? "";
        const time = url.searchParams.get("time") ?? "";
        if (!validSelection(date, time)) return json({ error: "invalid_date_or_time" }, 400);
        // Repair stale occupied sessions left by orders completed before automatic release was added.
        const completed = await DB.prepare(
          "SELECT table_number, table_numbers_json, created_at FROM table_orders WHERE status = 'completed' AND created_at >= datetime(?, '-1 day') AND created_at < datetime(?, '+1 day')",
        ).bind(date, date).all<{ table_number: string; table_numbers_json: string | null; created_at: string }>();
        const completedTables = new Set<number>();
        for (const order of completed.results ?? []) {
          const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(order.created_at));
          const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
          const orderDate = part("year") + "-" + part("month") + "-" + part("day");
          const orderTime = Number(part("hour")) * 60 + Number(part("minute")) < 21 * 60 ? "19:30" : "21:00";
          if (orderDate !== date || orderTime !== time) continue;
          let ids: number[] = [];
          try { const parsed = JSON.parse(order.table_numbers_json ?? "[]") as unknown; if (Array.isArray(parsed)) ids = parsed.map(Number).filter((id) => Number.isInteger(id) && id >= 1 && id <= 15); } catch { /* legacy order */ }
          if (ids.length === 0) ids = [Number(order.table_number)].filter((id) => Number.isInteger(id) && id >= 1 && id <= 15);
          ids.forEach((id) => completedTables.add(id));
        }
        if (completedTables.size > 0) await DB.batch([...completedTables].map((id) => DB.prepare("UPDATE room_table_sessions SET status = 'free', guests = 0, started_at = NULL, updated_at = datetime('now') WHERE booking_date = ? AND booking_time = ? AND table_id = ? AND status = 'occupied'").bind(date, time, id)));
        const result = await DB.prepare(
          "SELECT rt.id, rt.group_id, CASE WHEN b.id IS NOT NULL AND COALESCE(s.status, 'free') = 'free' THEN 'reserved' WHEN s.status IS NOT NULL THEN s.status WHEN b.id IS NOT NULL THEN 'reserved' ELSE 'free' END AS status, CASE WHEN b.id IS NOT NULL AND COALESCE(s.status, 'free') IN ('free','reserved') THEN b.guests ELSE COALESCE(s.guests, b.guests, 0) END AS guests, s.started_at, b.customer_name AS customer_name, COALESCE(s.updated_at, rt.updated_at) AS updated_at FROM room_tables rt LEFT JOIN room_table_sessions s ON s.table_id = rt.id AND s.booking_date = ? AND s.booking_time = ? LEFT JOIN bookings b ON b.booking_date = ? AND b.booking_time = ? AND b.reservation_status IN ('confirmed','arrived') AND b.archived_at IS NULL AND instr(',' || COALESCE(b.table_numbers, '') || ',', ',' || CAST(rt.id AS TEXT) || ',') > 0 ORDER BY rt.id"
        ).bind(date, time, date, time).all();
        const isMonday = new Date(date + "T12:00:00Z").getUTCDay() === 1;
        let isOpen = true;
        if (isMonday) {
          const service = await DB.prepare("SELECT COUNT(*) AS shifts, MIN(is_open) AS is_open FROM booking_service_status WHERE booking_date = ?").bind(date).first<{ shifts: number; is_open: number | null }>();
          isOpen = service?.shifts === 2 && service.is_open === 1;
        }
        return json({ tables: result.results ?? [], isOpen, isMonday, date, time });
      },
      POST: async ({ request }) => {
        if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
        const length = Number(request.headers.get("Content-Length") ?? 0);
        if (length > 4096) return json({ error: "request_too_large" }, 413);
        let data: { action?: string; id?: number; status?: RoomStatus; guests?: number; ids?: number[]; bookingDate?: string; bookingTime?: string; isOpen?: boolean };
        try { data = await request.json() as typeof data; } catch { return json({ error: "invalid_json" }, 400); }
        const { DB, BOOKING_SESSION_SECRET } = bindings();
        if (!DB) return json({ error: "database_unavailable" }, 503);
        if (!BOOKING_SESSION_SECRET || !(await hasSession(request, BOOKING_SESSION_SECRET))) return json({ error: "unauthorized" }, 401);

        if (data.action === "update") {
          if (!validSelection(data.bookingDate, data.bookingTime)) return json({ error: "invalid_date_or_time" }, 400);
          const id = Number(data.id), status = data.status, guests = Number(data.guests ?? 0);
          if (!Number.isInteger(id) || id < 1 || id > 15 || !["free", "occupied", "reserved", "cleaning"].includes(status ?? "") || !Number.isInteger(guests) || guests < 0 || guests > 30 || (status === "free" && guests !== 0)) return json({ error: "invalid_table_update" }, 400);
          if (status === "free") {
            const activeBooking = await DB.prepare("SELECT id FROM bookings WHERE booking_date = ? AND booking_time = ? AND reservation_status IN ('confirmed','arrived') AND archived_at IS NULL AND instr(',' || COALESCE(table_numbers, '') || ',', ',' || CAST(? AS TEXT) || ',') > 0 LIMIT 1").bind(data.bookingDate, data.bookingTime, id).first();
            if (activeBooking) return json({ error: "table_has_active_booking", table: id }, 409);
          }
          await DB.prepare("INSERT INTO room_table_sessions (booking_date, booking_time, table_id, status, guests, started_at, updated_at) VALUES (?, ?, ?, ?, ?, CASE WHEN ? = 'occupied' THEN datetime('now') ELSE NULL END, datetime('now')) ON CONFLICT(booking_date, booking_time, table_id) DO UPDATE SET status = excluded.status, guests = excluded.guests, started_at = CASE WHEN excluded.status = 'occupied' AND room_table_sessions.status != 'occupied' THEN datetime('now') WHEN excluded.status IN ('free','cleaning') THEN NULL ELSE room_table_sessions.started_at END, updated_at = datetime('now')").bind(data.bookingDate, data.bookingTime, id, status, guests, status).run();
          return json({ ok: true });
        }
        if (data.action === "service") {
          if (!validSelection(data.bookingDate, data.bookingTime) || typeof data.isOpen !== "boolean" || new Date(data.bookingDate + "T12:00:00Z").getUTCDay() !== 1) return json({ error: "invalid_service_status" }, 400);
          const value = data.isOpen ? 1 : 0;
          await DB.batch(TIMES.map((slot) => DB.prepare("INSERT INTO booking_service_status (booking_date, booking_time, is_open, updated_at) VALUES (?, ?, ?, datetime('now')) ON CONFLICT(booking_date, booking_time) DO UPDATE SET is_open = excluded.is_open, updated_at = datetime('now')").bind(data.bookingDate, slot, value)));
          return json({ ok: true, isOpen: data.isOpen, shifts: TIMES });
        }
        if (data.action === "release") {
          if (!validSelection(data.bookingDate, data.bookingTime)) return json({ error: "invalid_date_or_time" }, 400);
          const ids = data.ids;
          if (!Array.isArray(ids) || ids.length < 1 || ids.length > 15 || ids.some((id) => !Number.isInteger(id) || id < 1 || id > 15) || new Set(ids).size !== ids.length) return json({ error: "invalid_table_selection" }, 400);
          for (const id of ids) {
            const activeBooking = await DB.prepare("SELECT id FROM bookings WHERE booking_date = ? AND booking_time = ? AND reservation_status IN ('confirmed','arrived') AND archived_at IS NULL AND instr(',' || COALESCE(table_numbers, '') || ',', ',' || CAST(? AS TEXT) || ',') > 0 LIMIT 1").bind(data.bookingDate, data.bookingTime, id).first();
            if (activeBooking) return json({ error: "table_has_active_booking", table: id }, 409);
          }
          const result = await DB.batch(ids.map((id) => DB.prepare("INSERT INTO room_table_sessions (booking_date, booking_time, table_id, status, guests, started_at, updated_at) VALUES (?, ?, ?, 'free', 0, NULL, datetime('now')) ON CONFLICT(booking_date, booking_time, table_id) DO UPDATE SET status = 'free', guests = 0, started_at = NULL, updated_at = datetime('now')").bind(data.bookingDate, data.bookingTime, id)));
          return json({ ok: true, released: result.length });
        }
        if (data.action === "merge") {
          const ids = data.ids;
          if (!Array.isArray(ids) || ids.length < 2 || ids.length > 15 || ids.some((id) => !Number.isInteger(id) || id < 1 || id > 15) || new Set(ids).size !== ids.length) return json({ error: "invalid_table_group" }, 400);
          const groupId = crypto.randomUUID();
          const result = await DB.batch(ids.map((id) => DB.prepare("UPDATE room_tables SET group_id = ?, updated_at = datetime('now') WHERE id = ? AND group_id IS NULL").bind(groupId, id)));
          if (result.some((item) => item.meta.changes !== 1)) {
            await DB.prepare("UPDATE room_tables SET group_id = NULL WHERE group_id = ?").bind(groupId).run();
            return json({ error: "tables_already_joined" }, 409);
          }
          return json({ ok: true, group_id: groupId, tables: ids });
        }
        if (data.action === "unmerge") {
          const id = Number(data.id);
          if (!Number.isInteger(id) || id < 1 || id > 15) return json({ error: "invalid_table" }, 400);
          const row = await DB.prepare("SELECT group_id FROM room_tables WHERE id = ?").bind(id).first<{ group_id: string | null }>();
          if (!row?.group_id) return json({ error: "table_not_joined" }, 409);
          await DB.prepare("UPDATE room_tables SET group_id = NULL, updated_at = datetime('now') WHERE group_id = ?").bind(row.group_id).run();
          return json({ ok: true });
        }
        return json({ error: "invalid_action" }, 400);
      },
    },
  },
});
