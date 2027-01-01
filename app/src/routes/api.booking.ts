import { createFileRoute } from "@tanstack/react-router";
import { bindings } from "../lib/bindings.server";
import { registerStaffPushDevice, sendStaffBookingPush } from "../lib/push.server";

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
  tableNumbers?: number[];
  pushToken?: string;
  deviceLabel?: string;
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

function escapeHtml(value: string) {
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" };
  return value.replace(/[&<>"']/g, (char) => entities[char] ?? char);
}

async function sendStaffBookingNotification(booking: { customer_name: string; phone: string; email: string; booking_date: string; booking_time: string; guests: number; notes: string }) {
  const { RESEND_API_KEY, BOOKING_EMAIL_FROM } = bindings();
  if (!RESEND_API_KEY || !BOOKING_EMAIL_FROM) return "not_configured";
  const date = new Date(`${booking.booking_date}T12:00:00Z`).toLocaleDateString("it-IT", { weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: "Europe/Rome" });
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: BOOKING_EMAIL_FROM,
        to: ["onfire.spoltore@gmail.com"],
        subject: "Nuova richiesta prenotazione · La Risata",
        html: `<div style="font-family:Arial,sans-serif;color:black;max-width:560px;margin:auto"><h1 style="color:goldenrod">La Risata</h1><h2>Nuova richiesta sala</h2><ul><li><b>Nome:</b> ${escapeHtml(booking.customer_name)}</li><li><b>Telefono:</b> ${escapeHtml(booking.phone)}</li><li><b>Email cliente:</b> ${escapeHtml(booking.email)}</li><li><b>Data:</b> ${date}</li><li><b>Orario:</b> ${escapeHtml(booking.booking_time)}</li><li><b>Persone:</b> ${booking.guests}</li><li><b>Note:</b> ${escapeHtml(booking.notes || "Nessuna")}</li></ul><p>Apri la gestione sala per assegnare il tavolo e confermare.</p></div>`,
      }),
    });
    if (response.ok) return "sent";
    const detail = await response.text().catch(() => "");
    console.error("La Risata staff notification failed", response.status, detail.slice(0, 1000));
    return "failed";
  } catch (error) {
    console.error("La Risata staff notification exception", error instanceof Error ? error.message : "unknown");
    return "failed";
  }
}

async function sendConfirmationEmail(booking: { email: string | null; customer_name: string; booking_date: string; booking_time: string; guests: number; table_numbers: string }) {
  const { RESEND_API_KEY, BOOKING_EMAIL_FROM } = bindings();
  if (!booking.email) return "missing_email";
  if (!RESEND_API_KEY || !BOOKING_EMAIL_FROM) return "not_configured";
  const date = new Date(`${booking.booking_date}T12:00:00Z`).toLocaleDateString("it-IT", { weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: "Europe/Rome" });
  const tables = booking.table_numbers.split(",").map((n) => `T${n}`).join(", ");
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: BOOKING_EMAIL_FROM,
        to: [booking.email],
        subject: "Prenotazione confermata · La Risata",
        html: `<div style="font-family:Arial,sans-serif;color:black;max-width:560px;margin:auto"><h1 style="color:goldenrod">La Risata</h1><h2>Il tuo tavolo è confermato!</h2><p>Ciao ${escapeHtml(booking.customer_name)},</p><p>abbiamo confermato la tua prenotazione:</p><ul><li><b>Data:</b> ${date}</li><li><b>Orario:</b> ${booking.booking_time}</li><li><b>Persone:</b> ${booking.guests}</li><li><b>Tavolo:</b> ${tables}</li></ul><p>Ti aspettiamo!<br/>La Risata · Via Ortona 8, Pescara</p></div>`,
      }),
    });
    if (response.ok) return "sent";
    const detail = await response.text().catch(() => "");
    console.error("La Risata confirmation email failed", response.status, detail.slice(0, 1200));
    return `failed: Resend HTTP ${response.status} — ${detail.slice(0, 500)}`;
  } catch (error) {
    console.error("La Risata confirmation email exception", error);
    return `failed: ${error instanceof Error ? error.message : "errore di rete"}`;
  }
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
        const archivedOnly = new URL(request.url).searchParams.get("archived") === "1";
        const archiveClause = archivedOnly ? "archived_at IS NOT NULL" : "archived_at IS NULL";
        const result = await DB.prepare(
          `SELECT id, customer_name, phone, email, booking_date, booking_time, guests, notes, reservation_status AS status, table_numbers, created_at, archived_at FROM bookings WHERE ${archiveClause} ORDER BY CASE WHEN booking_date >= date('now') THEN 0 ELSE 1 END, booking_date ASC, booking_time ASC, created_at ASC LIMIT 500`,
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
          if (name.length < 2 || name.length > 80 || !/^[+\d\s().-]{6,24}$/.test(phone) || (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || !validDate(date) || !validSlot(date, time) || !Number.isInteger(guests) || guests < 1 || guests > 8 || notes.length > 500) {
            return json({ error: "invalid_booking" }, 400);
          }
          // Da martedì a domenica il servizio è sempre disponibile.
          // Il lunedì richiede l'apertura esplicita di entrambi i turni.
          const bookingDay = new Date(date + "T12:00:00Z").getUTCDay();
          if (bookingDay === 1) {
            const service = await DB.prepare("SELECT is_open FROM booking_service_status WHERE booking_date = ? AND booking_time = ?").bind(date, time).first<{ is_open: number }>();
            if (service?.is_open !== 1) return json({ error: "service_closed" }, 409);
          }
          const recent = await DB.prepare("SELECT COUNT(*) AS n FROM bookings WHERE ip_hash = ? AND created_at >= datetime('now', '-15 minutes')").bind(ipHash).first<{ n: number }>();
          if ((recent?.n ?? 0) >= 4) return json({ error: "rate_limited" }, 429);
          const startMinutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
          const inserted = await DB.prepare(
            "INSERT INTO bookings (id, customer_name, phone, email, booking_date, booking_time, guests, notes, status, reservation_status, ip_hash) SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'pending', ? WHERE COALESCE((SELECT SUM(guests) FROM bookings WHERE booking_date = ? AND reservation_status IN ('pending', 'confirmed') AND (CAST(substr(booking_time, 1, 2) AS INTEGER) * 60 + CAST(substr(booking_time, 4, 2) AS INTEGER)) < ? AND (CAST(substr(booking_time, 1, 2) AS INTEGER) * 60 + CAST(substr(booking_time, 4, 2) AS INTEGER) + ?) > ?), 0) + ? <= ?",
          ).bind(crypto.randomUUID(), name, phone, email, date, time, guests, notes || null, ipHash, date, startMinutes + BOOKING_DURATION_MINUTES, BOOKING_DURATION_MINUTES, startMinutes, guests, MAX_COVERS).run();
          if (!inserted.meta.changes) return json({ error: "slot_full" }, 409);
          const notificationStatus = await sendStaffBookingNotification({ customer_name: name, phone, email, booking_date: date, booking_time: time, guests, notes });
          let pushStatus = "failed";
          try {
            pushStatus = await sendStaffBookingPush(DB, { customer_name: name, booking_date: date, booking_time: time, guests });
          } catch (error) {
            console.error("La Risata staff push notification exception", error instanceof Error ? error.message : "unknown");
          }
          return json({ ok: true, notificationStatus, pushStatus, message: "Richiesta inviata! Ti invieremo un'email quando La Risata avrà confermato il tavolo." }, 201);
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

        if (data.action === "register_push") {
          if (!BOOKING_SESSION_SECRET || !(await hasAdminSession(request, BOOKING_SESSION_SECRET))) {
            return json({ error: "unauthorized" }, 401);
          }
          const token = typeof data.pushToken === "string" ? data.pushToken.trim() : "";
          const deviceLabel = typeof data.deviceLabel === "string" ? data.deviceLabel.slice(0, 120) : "";
          if (token.length < 20 || token.length > 8192 || [...token].some((char) => char.charCodeAt(0) < 32)) {
            return json({ error: "invalid_push_token" }, 400);
          }
          try {
            await registerStaffPushDevice(DB, token, deviceLabel);
            return json({ ok: true, pushRegistered: true });
          } catch (error) {
            console.error("La Risata push device registration failed", error instanceof Error ? error.message : "unknown");
            return json({ error: "push_registration_failed" }, 500);
          }
        }

        if (["confirm", "cancel", "arrive", "archive"].includes(data.action ?? "")) {
          if (!BOOKING_SESSION_SECRET || !(await hasAdminSession(request, BOOKING_SESSION_SECRET))) return json({ error: "unauthorized" }, 401);
          const id = typeof data.id === "string" ? data.id : "";
          if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "invalid_id" }, 400);
          const booking = await DB.prepare("SELECT id, customer_name, email, booking_date, booking_time, guests, reservation_status, table_numbers, archived_at FROM bookings WHERE id = ?").bind(id).first<{ id: string; customer_name: string; email: string | null; booking_date: string; booking_time: string; guests: number; reservation_status: string; table_numbers: string | null; archived_at: string | null }>();
          if (!booking) return json({ error: "booking_not_found" }, 404);
          if (data.action === "confirm") {
            const tables = data.tableNumbers;
            if (!Array.isArray(tables) || tables.length < 1 || tables.length > 15 || tables.some((n) => !Number.isInteger(n) || n < 1 || n > 15) || new Set(tables).size !== tables.length) return json({ error: "table_assignment_required" }, 400);
            const requiredTables = Math.ceil(booking.guests / 2);
            const sortedTables = [...tables].sort((a, b) => a - b);
            if (sortedTables.length !== requiredTables || sortedTables.some((table, index) => index > 0 && table !== sortedTables[index - 1] + 1)) return json({ error: "table_assignment_must_be_consecutive", required: requiredTables }, 400);
            if (!["pending", "confirmed"].includes(booking.reservation_status)) return json({ error: "booking_not_pending" }, 409);
            const startMinutes = Number(booking.booking_time.slice(0, 2)) * 60 + Number(booking.booking_time.slice(3, 5));
            for (const table of tables) {
              const conflict = await DB.prepare("SELECT id FROM bookings WHERE id != ? AND booking_date = ? AND reservation_status = 'confirmed' AND (CAST(substr(booking_time, 1, 2) AS INTEGER) * 60 + CAST(substr(booking_time, 4, 2) AS INTEGER)) < ? AND (CAST(substr(booking_time, 1, 2) AS INTEGER) * 60 + CAST(substr(booking_time, 4, 2) AS INTEGER) + 90) > ? AND instr(',' || COALESCE(table_numbers, '') || ',', ',' || ? || ',') > 0 LIMIT 1").bind(id, booking.booking_date, startMinutes + 90, startMinutes, table).first();
              if (conflict) return json({ error: "table_already_assigned", table }, 409);
            }
            const assigned = tables.slice().sort((a, b) => a - b).join(",");
            await DB.prepare("UPDATE bookings SET reservation_status = 'confirmed', status = 'approved', table_numbers = ?, updated_at = datetime('now') WHERE id = ?").bind(assigned, id).run();
            const emailStatus = await sendConfirmationEmail({ ...booking, table_numbers: assigned });
            return json({ ok: true, status: "confirmed", emailStatus });
          }
          if (data.action === "cancel") {
            if (booking.reservation_status === "arrived") return json({ error: "booking_already_arrived" }, 409);
            await DB.prepare("UPDATE bookings SET reservation_status = 'cancelled', status = 'rejected', updated_at = datetime('now') WHERE id = ?").bind(id).run();
            return json({ ok: true, status: "cancelled" });
          }
          if (data.action === "archive") {
            if (booking.reservation_status !== "arrived") return json({ error: "booking_not_arrived" }, 409);
            if (booking.archived_at) return json({ error: "booking_already_archived" }, 409);
            const tableIds = [...new Set((booking.table_numbers ?? "").split(",").map((value) => Number(value.trim())).filter((value) => Number.isInteger(value) && value >= 1 && value <= 15))];
            const statements = [DB.prepare("UPDATE bookings SET archived_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND reservation_status = 'arrived' AND archived_at IS NULL").bind(id)];
            for (const tableId of tableIds) {
              statements.push(DB.prepare("INSERT INTO room_table_sessions (booking_date, booking_time, table_id, status, guests, started_at, updated_at) VALUES (?, ?, ?, 'free', 0, NULL, datetime('now')) ON CONFLICT(booking_date, booking_time, table_id) DO UPDATE SET status = 'free', guests = 0, started_at = NULL, updated_at = datetime('now')").bind(booking.booking_date, booking.booking_time, tableId));
              statements.push(DB.prepare("UPDATE room_tables SET status = 'free', guests = 0, started_at = NULL, updated_at = datetime('now') WHERE id = ?").bind(tableId));
            }
            const results = await DB.batch(statements);
            if (results[0]?.meta.changes !== 1) return json({ error: "booking_already_archived" }, 409);
            return json({ ok: true, status: "archived", releasedTables: tableIds });
          }
          if (booking.reservation_status !== "confirmed") return json({ error: "booking_not_confirmed" }, 409);
          await DB.prepare("UPDATE bookings SET reservation_status = 'arrived', updated_at = datetime('now') WHERE id = ?").bind(id).run();
          return json({ ok: true, status: "arrived" });
        }
        return json({ error: "invalid_action" }, 400);
      },
    },
  },
});
