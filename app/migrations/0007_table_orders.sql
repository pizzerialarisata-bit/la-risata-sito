-- Orders submitted from the online menu. Separate from bookings and room sessions.
-- Additive migration: preserve every existing booking, reservation and table record.
CREATE TABLE IF NOT EXISTS table_orders (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','accepted','preparing','ready','completed','rejected')),
  table_number TEXT NOT NULL,
  covers INTEGER NOT NULL CHECK (covers BETWEEN 1 AND 30),
  items_json TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  service_cents INTEGER NOT NULL DEFAULT 0 CHECK (service_cents >= 0),
  total_cents INTEGER NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS table_orders_status_created_idx ON table_orders(status, created_at);
CREATE INDEX IF NOT EXISTS table_orders_table_created_idx ON table_orders(table_number, created_at);

CREATE TABLE IF NOT EXISTS table_order_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL DEFAULT (datetime('now'))
);
