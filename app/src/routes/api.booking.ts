import { createFileRoute } from "@tanstack/react-router";
import { bindings } from "../lib/bindings.server";

type BookingInput = {
  action?: string;
  name?: string;
  phone?: string;
  email?: string;
  date?: string;
  time?: string;
  guests?: number;
  notes?: string;
  password?: string;
  id?: string;
  tableId?: number | null;
};

const COOKIE = "__Host-la-risata-booking";
const SESSION_SECONDS = 8 * 60 * 60;
const BOOKING_DURATION_MINUTES = 90;
const MAX_COVERS = 30;
const TIME_SLOTS = ["19:30", "21:00"];

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return false;
  const todayParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const today = `${todayParts.find((p) => p.type === "year")?.value}-${todayParts.find((p) => p.type === "month")?.value}-${todayParts.find((p) => p.type === "day")?.value}`;
  const daysAhead = (parsed.getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86_400_000;
  return daysAhead >= 0 && daysAhead <= 90;
}

function validSlot(date: string, time: string) {
  if (!TIME_SLOTS.includes(time)) return false;
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (weekday === 1) return false;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const today = `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}-${parts.find((p) => p.type === "day")?.value}`;
  if (date === today) {
    const now = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    const nowMinutes = Number(now.find((p) => p.type === "hour")?.value ?? 0) * 60 + Number(now.find((p) => p.type === "minute")?.value ?? 0);
    const slotMinutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
    if (slotMinutes < nowMinutes + 30) return false;
  }
  return true;
}

async function hashText(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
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
  const token = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!token) return false;
  const [expiryText, signature] = token.split(".");
  const expiry = Number(expiryText);
  if (!Number.isSafeInteger(expiry) || expiry <= Math.floor(Date.now() / 1000) || !/^[a-f0-9]{64}$/.test(signature ?? "")) return false;
  const expected = await signSession(expiry, secret);
  return safeEqual(new TextEncoder().encode(signature), new TextEncoder().encode(expected));
}

function sessionCookie(value: string, maxAge: number) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

export const Route = createFileRoute("/api/booking")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { DB, BOOKING_SESSION_SECRET } = bindings();
        if (!DB) return json({ error: "booking_unavailable" }, 503);
        if (!BOOKING_SESSION_SECRET || !(await hasAdminSession(request, BOOKING_SESSION_SECRET))) {
          return json({ error: "unauthorized" }, 401);
        }
        const result = await DB.prepare(
          "SELECT id, customer_name, phone, email, booking_date, booking_time, guests, notes, status, created_at, table_id FROM bookings ORDER BY CASE WHEN booking_date >= date('now') THEN 0 ELSE 1 END, booking_date ASC, booking_time ASC, created_at ASC LIMIT 200",
        ).all();
        return json({ bookings: result.results ?? [] });
      },
      POST: async ({ request }) => {
        if (!isSameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
        const length = Number(request.headers.get("Content-Length") ?? 0);
        if (length > 8192) return json({ error: "request_too_large" }, 413);
        let data: BookingInput;
        try {
          const reader = request.body?.getReader();
          if (!reader) return json({ error: "invalid_json" }, 400);
          const chunks: Uint8Array[] = [];
          let total = 0;
          while (true) {
            const part = await reader.read();
            if (part.done) break;
            total += part.value.byteLength;
            if (total > 8192) { await reader.cancel(); return json({ error: "request_too_large" }, 413); }
            chunks.push(part.value);
          }
          const bytes = new Uint8Array(total);
          let offset = 0;
          for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
          const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "invalid_json" }, 400);
          data = parsed as BookingInput;
        } catch { return json({ error: "invalid_json" }, 400); }
        const { DB, BOOKING_ADMIN_PASSWORD, BOOKING_SESSION_SECRET } = bindings();
        if (!DB) return json({ error: "booking_unavailable" }, 503);
        const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
        const ipHash = await hashText(ip);

        if (data.action === "create") {
          const name = typeof data.name === "string" ? data.name.trim() : "";
          const phone = typeof data.phone === "string" ? data.phone.trim() : "";
          const email = typeof data.email === "string" ? data.email.trim() : "";
          const date = typeof data.date === "string" ? data.date : "";
          const time = typeof data.time === "string" ? data.time : "";
          const guests = Number(data.guests);
          const notes = typeof data.notes === "string" ? data.notes.trim() : "";
          if (name.length < 2 || name.length > 80 || !/^[+\d\s().-]{6,24}$/.test(phone) || (email && (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) || !validDate(date) || !validSlot(date, time) || !Number.isInteger(guests) || guests < 1 || guests > 8 || notes.length > 500) {
            return json({ error: "invalid_booking" }, 400);
          }
          const recent = await DB.prepare("SELECT COUNT(*) AS n FROM bookings WHERE ip_hash = ? AND created_at >= datetime('now', '-15 minutes')").bind(ipHash).first<{ n: number }>();
          if ((recent?.n ?? 0) >= 4) return json({ error: "rate_limited" }, 429);
          const startMinutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
          const inserted = await DB.prepare(
            "INSERT INTO bookings (id, customer_name, phone, email, booking_date, booking_time, guests, notes, status, ip_hash) SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ? WHERE COALESCE((SELECT SUM(guests) FROM bookings WHERE booking_date = ? AND status IN ('pending', 'approved') AND (CAST(substr(booking_time, 1, 2) AS INTEGER) * 60 + CAST(substr(booking_time, 4, 2) AS INTEGER)) < ? AND (CAST(substr(booking_time, 1, 2) AS INTEGER) * 60 + CAST(substr(booking_time, 4, 2) AS INTEGER) + ?) > ?), 0) + ? <= ?",
          ).bind(crypto.randomUUID(), name, phone, email || null, date, time, guests, notes || null, ipHash, date, startMinutes + BOOKING_DURATION_MINUTES, BOOKING_DURATION_MINUTES, startMinutes, guests, MAX_COVERS).run();
          if (!inserted.meta.changes) return json({ error: "slot_full" }, 409);
          return json({ ok: true, message: "Richiesta inviata. La prenotazione sarà valida solo dopo la conferma di La Risata." }, 201);
        }

        if (data.action === "login") {
          if (!BOOKING_ADMIN_PASSWORD || !BOOKING_SESSION_SECRET || BOOKING_SESSION_SECRET.length < 32) {
            return json({ error: "admin_not_configured" }, 503);
          }
          await DB.prepare("DELETE FROM booking_admin_attempts WHERE created_at < datetime('now', '-1 day')").run();
          const attempts = await DB.prepare("SELECT COUNT(*) AS n FROM booking_admin_attempts WHERE ip_hash = ? AND created_at >= datetime('now', '-15 minutes')").bind(ipHash).first<{ n: number }>();
          if ((attempts?.n ?? 0) >= 8) return json({ error: "login_rate_limited" }, 429);
          const supplied = typeof data.password === "string" ? data.password : "";
          const ok = safeEqual(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(supplied))), new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(BOOKING_ADMIN_PASSWORD))));
          if (!ok) {
            await DB.prepare("INSERT INTO booking_admin_attempts (id, ip_hash) VALUES (?, ?)").bind(crypto.randomUUID(), ipHash).run();
            return json({ error: "invalid_credentials" }, 401);
          }
          const expiry = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
          const signature = await signSession(expiry, BOOKING_SESSION_SECRET);
          return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(`${expiry}.${signature}`, SESSION_SECONDS) });
        }

        if (data.action === "logout") {
          return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
        }

        if (data.action === "assign_table") {
          if (!BOOKING_SESSION_SECRET || !(await hasAdminSession(request, BOOKING_SESSION_SECRET))) return json({ error: "unauthorized" }, 401);
          const id = typeof data.id === "string" ? data.id : "";
          const tableId = data.tableId === null ? null : Number(data.tableId);
          if (!/^[0-9a-f-]{36}$/i.test(id) || (tableId !== null && (!Number.isInteger(tableId) || tableId < 1 || tableId > 15))) {
            return json({ error: "invalid_assignment" }, 400);
          }
          const booking = await DB.prepare("SELECT booking_date, booking_time, status FROM bookings WHERE id = ?").bind(id).first<{ booking_date: string; booking_time: string; status: string }>();
          if (!booking || booking.status === "rejected") return json({ error: "booking_not_assignable" }, 409);
          if (tableId !== null) {
            const conflict = await DB.prepare("SELECT id FROM bookings WHERE table_id = ? AND booking_date = ? AND booking_time = ? AND status IN ('pending','approved') AND id != ? LIMIT 1")
              .bind(tableId, booking.booking_date, booking.booking_time, id).first<{ id: string }>();
            if (conflict) return json({ error: "table_already_assigned" }, 409);
          }
          await DB.prepare("UPDATE bookings SET table_id = ?, updated_at = datetime('now') WHERE id = ?").bind(tableId, id).run();
          return json({ ok: true, table_id: tableId });
        }

        if (data.action === "approve" || data.action === "reject") {
          if (!BOOKING_SESSION_SECRET || !(await hasAdminSession(request, BOOKING_SESSION_SECRET))) return json({ error: "unauthorized" }, 401);
          const id = typeof data.id === "string" ? data.id : "";
          if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "invalid_id" }, 400);
          const status = data.action === "approve" ? "approved" : "rejected";
          const updated = await DB.prepare("UPDATE bookings SET status = ?, updated_at = datetime('now') WHERE id = ? AND status = 'pending'").bind(status, id).run();
          if (!updated.meta.changes) return json({ error: "booking_not_pending" }, 409);
          return json({ ok: true, status });
        }
        return json({ error: "invalid_action" }, 400);
      },
    },
  },
});
