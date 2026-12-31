import { createFileRoute } from "@tanstack/react-router";
import { bindings } from "../lib/bindings.server";

const COOKIE = "__Host-la-risata-booking";
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

type PosterRow = {
  id: string;
  title: string;
  object_key: string;
  content_type: string;
  size_bytes: number;
  is_active: number;
  created_at: string;
  updated_at: string;
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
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
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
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

function posterJson(row: PosterRow) {
  return {
    id: row.id,
    title: row.title,
    active: row.is_active === 1,
    sizeBytes: row.size_bytes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    imageUrl: "/api/posters?image=" + encodeURIComponent(row.id) + "&v=" + encodeURIComponent(row.updated_at || row.created_at),
  };
}

export const Route = createFileRoute("/api/posters")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { DB, STORAGE, BOOKING_SESSION_SECRET } = bindings();
        if (!DB) return json({ error: "database_unavailable" }, 503);
        const isAdmin = Boolean(BOOKING_SESSION_SECRET && await hasAdminSession(request, BOOKING_SESSION_SECRET));
        const url = new URL(request.url);
        const imageId = url.searchParams.get("image");
        if (url.searchParams.get("manage") === "1" && !isAdmin) return json({ error: "unauthorized" }, 401);

        if (imageId) {
          const row = await DB.prepare(
            "SELECT id, title, object_key, content_type, size_bytes, is_active, created_at, updated_at FROM posters WHERE id = ?",
          ).bind(imageId).first<PosterRow>();
          if (!row || (row.is_active !== 1 && !isAdmin)) return new Response("Not found", { status: 404 });
          if (!STORAGE) return json({ error: "media_storage_unavailable" }, 503);
          const object = await STORAGE.get(row.object_key);
          if (!object) return new Response("Not found", { status: 404 });
          return new Response(await object.arrayBuffer(), {
            headers: {
              "Content-Type": row.content_type,
              "Content-Length": String(row.size_bytes),
              "Cache-Control": "no-store",
              "X-Content-Type-Options": "nosniff",
              "Content-Disposition": "inline",
            },
          });
        }

        const rows = isAdmin
          ? await DB.prepare(
              "SELECT id, title, object_key, content_type, size_bytes, is_active, created_at, updated_at FROM posters ORDER BY created_at DESC LIMIT 50",
            ).all<PosterRow>()
          : await DB.prepare(
              "SELECT id, title, object_key, content_type, size_bytes, is_active, created_at, updated_at FROM posters WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1",
            ).all<PosterRow>();
        return json({ posters: (rows.results ?? []).map(posterJson) });
      },

      POST: async ({ request }) => {
        if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
        const contentLength = Number(request.headers.get("Content-Length") ?? 0);
        if (contentLength > MAX_FILE_BYTES + 64 * 1024) return json({ error: "file_too_large" }, 413);

        const { DB, STORAGE, BOOKING_SESSION_SECRET } = bindings();
        if (!DB) return json({ error: "database_unavailable" }, 503);
        if (!STORAGE) return json({ error: "media_storage_unavailable" }, 503);
        if (!BOOKING_SESSION_SECRET || !(await hasAdminSession(request, BOOKING_SESSION_SECRET))) {
          return json({ error: "unauthorized" }, 401);
        }

        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return json({ error: "invalid_form_data" }, 400);
        }
        const file = form.get("file");
        if (!(file instanceof File)) return json({ error: "file_required" }, 400);
        if (!MIME_EXTENSIONS[file.type]) return json({ error: "unsupported_image_type" }, 415);
        if (file.size < 1 || file.size > MAX_FILE_BYTES) return json({ error: "file_too_large" }, 413);
        const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        const validJpeg = file.type === "image/jpeg" && signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff;
        const validPng = file.type === "image/png" && signature[0] === 0x89 && signature[1] === 0x50 && signature[2] === 0x4e && signature[3] === 0x47 && signature[4] === 0x0d && signature[5] === 0x0a && signature[6] === 0x1a && signature[7] === 0x0a;
        const validWebp = file.type === "image/webp" && new TextDecoder().decode(signature.slice(0, 4)) === "RIFF" && new TextDecoder().decode(signature.slice(8, 12)) === "WEBP";
        if (!validJpeg && !validPng && !validWebp) return json({ error: "invalid_image_content" }, 415);

        const rawId = form.get("id");
        const id = typeof rawId === "string" && rawId ? rawId : crypto.randomUUID();
        if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "invalid_poster_id" }, 400);
        const rawTitle = form.get("title");
        const requestedTitle = typeof rawTitle === "string" ? rawTitle.trim().slice(0, 100) : "";
        const existing = await DB.prepare(
          "SELECT id, title, object_key, content_type, size_bytes, is_active, created_at, updated_at FROM posters WHERE id = ?",
        ).bind(id).first<PosterRow>();
        if (rawId && !existing) return json({ error: "poster_not_found" }, 404);
        const title = requestedTitle || existing?.title || file.name.replace(/\.[^.]+$/, "").slice(0, 100) || "Locandina La Risata";

        const objectKey = "posters/" + id + "/" + Date.now() + "-" + crypto.randomUUID() + "." + MIME_EXTENSIONS[file.type];
        await STORAGE.put(objectKey, await file.arrayBuffer(), {
          httpMetadata: { contentType: file.type, cacheControl: "public, max-age=300" },
          customMetadata: { posterId: id, title },
        });

        try {
          if (existing) {
            await DB.prepare(
              "UPDATE posters SET title = ?, object_key = ?, content_type = ?, size_bytes = ?, updated_at = datetime('now') WHERE id = ?",
            ).bind(title, objectKey, file.type, file.size, id).run();
            await STORAGE.delete(existing.object_key).catch(() => undefined);
          } else {
            await DB.prepare(
              "INSERT INTO posters (id, title, object_key, content_type, size_bytes, is_active) VALUES (?, ?, ?, ?, ?, 0)",
            ).bind(id, title, objectKey, file.type, file.size).run();
          }
        } catch (error) {
          await STORAGE.delete(objectKey).catch(() => undefined);
          throw error;
        }

        const row = await DB.prepare(
          "SELECT id, title, object_key, content_type, size_bytes, is_active, created_at, updated_at FROM posters WHERE id = ?",
        ).bind(id).first<PosterRow>();
        return json({ ok: true, poster: row ? posterJson(row) : null }, existing ? 200 : 201);
      },

      PATCH: async ({ request }) => {
        if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
        const { DB, BOOKING_SESSION_SECRET } = bindings();
        if (!DB) return json({ error: "database_unavailable" }, 503);
        if (!BOOKING_SESSION_SECRET || !(await hasAdminSession(request, BOOKING_SESSION_SECRET))) {
          return json({ error: "unauthorized" }, 401);
        }

        const body = await request.json().catch(() => null) as { id?: unknown; active?: unknown } | null;
        if (!body || typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id) || typeof body.active !== "boolean") {
          return json({ error: "invalid_update" }, 400);
        }
        const exists = await DB.prepare("SELECT id FROM posters WHERE id = ?").bind(body.id).first<{ id: string }>();
        if (!exists) return json({ error: "poster_not_found" }, 404);

        if (body.active) {
          await DB.prepare("UPDATE posters SET is_active = 0 WHERE is_active = 1").run();
        }
        await DB.prepare("UPDATE posters SET is_active = ?, updated_at = datetime('now') WHERE id = ?")
          .bind(body.active ? 1 : 0, body.id).run();
        return json({ ok: true });
      },
    },
  },
});
