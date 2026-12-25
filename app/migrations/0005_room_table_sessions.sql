CREATE TABLE IF NOT EXISTS room_table_sessions (
  booking_date TEXT NOT NULL,
  booking_time TEXT NOT NULL CHECK (booking_time IN ('19:30','21:00')),
  table_id INTEGER NOT NULL REFERENCES room_tables(id),
  status TEXT NOT NULL CHECK (status IN ('free','occupied','reserved','cleaning')),
  guests INTEGER NOT NULL DEFAULT 0 CHECK (guests BETWEEN 0 AND 4),
  started_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (booking_date, booking_time, table_id)
);
CREATE TABLE IF NOT EXISTS booking_service_status (
  booking_date TEXT NOT NULL,
  booking_time TEXT NOT NULL CHECK (booking_time IN ('19:30','21:00')),
  is_open INTEGER NOT NULL DEFAULT 0 CHECK (is_open IN (0,1)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (booking_date, booking_time)
);
