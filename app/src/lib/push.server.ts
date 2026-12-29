import type { D1Database } from "@cloudflare/workers-types";
import { bindings } from "./bindings.server";

type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

type BookingPush = {
  customer_name: string;
  booking_date: string;
  booking_time: string;
  guests: number;
};

let cachedAccessToken: { value: string; expiresAt: number } | null = null;
let pushTableReady = false;

async function ensurePushTable(db: D1Database) {
  if (pushTableReady) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS staff_push_devices (
    id TEXT PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    device_label TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`).run();
  pushTableReady = true;
}

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function encodeJson(value: unknown) {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function pemToBytes(pem: string) {
  const clean = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = atob(clean);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function createAccessToken(account: ServiceAccount) {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.value;
  }
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    encodeJson({ alg: "RS256", typ: "JWT" }),
    encodeJson({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  ].join(".");
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToBytes(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    new TextEncoder().encode(unsigned),
  );
  const assertion = unsigned + "." + base64Url(new Uint8Array(signature));
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
  });
  if (!response.ok) {
    console.error("La Risata FCM OAuth failed", response.status, (await response.text()).slice(0, 800));
    throw new Error("fcm_auth_failed");
  }
  const data = await response.json() as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new Error("fcm_access_token_missing");
  cachedAccessToken = {
    value: data.access_token,
    expiresAt: Date.now() + Math.max(60, data.expires_in ?? 3600) * 1000,
  };
  return data.access_token;
}

export async function registerStaffPushDevice(db: D1Database, token: string, label: string) {
  await ensurePushTable(db);
  await db.prepare(
    "INSERT INTO staff_push_devices (id, token, device_label, created_at, last_seen_at) VALUES (?, ?, ?, datetime('now'), datetime('now')) ON CONFLICT(token) DO UPDATE SET device_label = excluded.device_label, last_seen_at = datetime('now')",
  ).bind(crypto.randomUUID(), token, label || null).run();
}

export async function sendStaffBookingPush(db: D1Database, booking: BookingPush) {
  await ensurePushTable(db);
  const { FCM_SERVICE_ACCOUNT_JSON } = bindings();
  if (!FCM_SERVICE_ACCOUNT_JSON) return "not_configured";
  const result = await db.prepare("SELECT token FROM staff_push_devices").all<{ token: string }>();
  const devices = result.results ?? [];
  if (devices.length === 0) return "no_devices";

  try {
    const account = JSON.parse(FCM_SERVICE_ACCOUNT_JSON) as ServiceAccount;
    if (!account.project_id || !account.client_email || !account.private_key) return "invalid_config";
    const accessToken = await createAccessToken(account);
    const date = new Date(booking.booking_date + "T12:00:00Z").toLocaleDateString("it-IT", {
      weekday: "long", day: "2-digit", month: "long", timeZone: "Europe/Rome",
    });
    const results = await Promise.all(devices.map(async ({ token }) => {
      const response = await fetch(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            message: {
              token,
              notification: {
                title: "Nuova prenotazione · La Risata",
                body: `${booking.customer_name} · ${date} alle ${booking.booking_time} · ${booking.guests} persone`,
              },
              data: { type: "new_booking", bookingDate: booking.booking_date, bookingTime: booking.booking_time },
              android: {
                priority: "HIGH",
                notification: { channel_id: "la_risata_bookings" },
              },
            },
          }),
        },
      );
      if (response.ok) return true;
      const detail = await response.text().catch(() => "");
      if (response.status === 404 || detail.includes("UNREGISTERED")) {
        await db.prepare("DELETE FROM staff_push_devices WHERE token = ?").bind(token).run();
      }
      console.error("La Risata FCM send failed", response.status, detail.slice(0, 600));
      return false;
    }));
    return results.some(Boolean) ? "sent" : "failed";
  } catch (error) {
    console.error("La Risata FCM notification error", error instanceof Error ? error.message : "unknown");
    return "failed";
  }
}


type StaffOrderPush = {
  order_number: string;
  table_number: number;
  covers: number;
  items: Array<{ name: string; quantity: number }>;
};

export async function sendStaffOrderPush(db: D1Database, order: StaffOrderPush) {
  await ensurePushTable(db);
  const { FCM_SERVICE_ACCOUNT_JSON } = bindings();
  if (!FCM_SERVICE_ACCOUNT_JSON) return "not_configured";
  const result = await db.prepare("SELECT token FROM staff_push_devices").all<{ token: string }>();
  const devices = result.results ?? [];
  if (devices.length === 0) return "no_devices";

  try {
    const account = JSON.parse(FCM_SERVICE_ACCOUNT_JSON) as ServiceAccount;
    if (!account.project_id || !account.client_email || !account.private_key) return "invalid_config";
    const accessToken = await createAccessToken(account);
    const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
    const results = await Promise.all(devices.map(async ({ token }) => {
      const response = await fetch(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            message: {
              token,
              notification: {
                title: "Nuovo ordine · La Risata",
                body: `Tavolo ${order.table_number} · ${order.covers} coperti · ${itemCount} articoli · ${order.order_number}`,
              },
              data: {
                type: "new_order",
                orderNumber: order.order_number,
                tableNumber: String(order.table_number),
              },
              android: {
                priority: "HIGH",
                notification: { channel_id: "la_risata_bookings" },
              },
            },
          }),
        },
      );
      if (response.ok) return true;
      const detail = await response.text().catch(() => "");
      if (response.status === 404 || detail.includes("UNREGISTERED")) {
        await db.prepare("DELETE FROM staff_push_devices WHERE token = ?").bind(token).run();
      }
      console.error("La Risata FCM order notification failed", response.status, detail.slice(0, 600));
      return false;
    }));
    return results.some(Boolean) ? "sent" : "failed";
  } catch (error) {
    console.error("La Risata FCM order notification error", error instanceof Error ? error.message : "unknown");
    return "failed";
  }
}
