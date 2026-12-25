CREATE TABLE IF NOT EXISTS staff_push_devices (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  device_label TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);
