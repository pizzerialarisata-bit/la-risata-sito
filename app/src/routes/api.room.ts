import { createFileRoute } from "@tanstack/react-router";
import { bindings } from "../lib/bindings.server";

const COOKIE = "__Host-la-risata-booking";
type RoomStatus = "free" | "occupied" | "reserved" | "cleaning";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
function sameOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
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
  const token = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!token) return false;
  const [expiryText, signature] = token.split(".");
  const expiry = Number(expiryText);
  if (!Number.isSafeInteger(expiry) || expiry <= Math.floor(Date.now() / 1000) || !/^[a-f0-9]{64}$/.test(signature ?? "")) return false;
  const expected = await signSession(expiry, secret);
  return safeEqual(new TextEncoder().encode(signature), new TextEncoder().encode(expected));
}

export const Route = createFileRoute("/api/room")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { DB, BOOKING_SESSION_SECRET } = bindings();
        if (!DB) return json({ error: "database_unavailable" }, 503);
        if (!BOOKING_SESSION_SECRET || !(await hasSession(request, BOOKING_SESSION_SECRET))) return json({ error: "unauthorized" }, 401);
        const result = await DB.prepare("SELECT id, status, guests, started_at, group_id, updated_at FROM room_tables ORDER BY id").all();
        return json({ tables: result.results ?? [] });
      },
      POST: async ({ request }) => {
        if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
        const length = Number(request.headers.get("Content-Length") ?? 0);
        if (length > 4096) return json({ error: "request_too_large" }, 413);
        let data: { action?: string; id?: number; status?: RoomStatus; guests?: number; ids?: number[] };
        try { data = await request.json() as typeof data; } catch { return json({ error: "invalid_json" }, 400); }
        const { DB, BOOKING_SESSION_SECRET } = bindings();
        if (!DB) return json({ error: "database_unavailable" }, 503);
        if (!BOOKING_SESSION_SECRET || !(await hasSession(request, BOOKING_SESSION_SECRET))) return json({ error: "unauthorized" }, 401);

        if (data.action === "update") {
          const id = Number(data.id);
          const status = data.status;
          const guests = Number(data.guests ?? 0);
          if (!Number.isInteger(id) || id < 1 || id > 15 || !["free", "occupied", "reserved", "cleaning"].includes(status ?? "") || !Number.isInteger(guests) || guests < 0 || guests > 4 || (status === "free" && guests !== 0)) return json({ error: "invalid_table_update" }, 400);
          const result = await DB.prepare("UPDATE room_tables SET status = ?, guests = ?, started_at = CASE WHEN ? = 'occupied' AND status != 'occupied' THEN datetime('now') WHEN ? IN ('free','cleaning') THEN NULL ELSE started_at END, updated_at = datetime('now') WHERE id = ?").bind(status, guests, status, status, id).run();
          if (!result.meta.changes) return json({ error: "table_not_found" }, 404);
          return json({ ok: true });
        }
        if (data.action === "merge") {
          const ids = data.ids;
          if (!Array.isArray(ids) || ids.length !== 2 || ids.some((id) => !Number.isInteger(id) || id < 1 || id > 15) || ids[0] === ids[1]) return json({ error: "invalid_table_pair" }, 400);
          const groupId = crypto.randomUUID();
          const result = await DB.batch([
            DB.prepare("UPDATE room_tables SET group_id = ?, updated_at = datetime('now') WHERE id = ? AND group_id IS NULL").bind(groupId, ids[0]),
            DB.prepare("UPDATE room_tables SET group_id = ?, updated_at = datetime('now') WHERE id = ? AND group_id IS NULL").bind(groupId, ids[1]),
          ]);
          if (result.some((item) => item.meta.changes !== 1)) {
            await DB.prepare("UPDATE room_tables SET group_id = NULL WHERE group_id = ?").bind(groupId).run();
            return json({ error: "tables_already_joined" }, 409);
          }
          return json({ ok: true, group_id: groupId });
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
