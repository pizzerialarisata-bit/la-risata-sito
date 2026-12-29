-- Digital table orders received from the La Risata QR menu.
-- Additive only: preserve reservations, room tables, sessions and archive history.
CREATE TABLE IF NOT EXISTS room_orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  table_number INTEGER NOT NULL CHECK (table_number BETWEEN 1 AND 15),
  covers INTEGER NOT NULL CHECK (covers BETWEEN 1 AND 30),
  items_json TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new','accepted','preparing','ready','completed','rejected')),
  source TEXT NOT NULL DEFAULT 'qr',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS room_orders_status_created_idx
  ON room_orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS room_orders_table_created_idx
  ON room_orders(table_number, created_at DESC);

CREATE TABLE IF NOT EXISTS room_order_rate_limits (
  request_key TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS room_order_rate_window_idx
  ON room_order_rate_limits(window_started_at);
