-- Allow table-order cover counts to be reflected in the room session.
-- Preserve all existing table sessions.
CREATE TABLE room_table_sessions_new (
  booking_date TEXT NOT NULL,
  booking_time TEXT NOT NULL CHECK (booking_time IN ('19:30','21:00')),
  table_id INTEGER NOT NULL REFERENCES room_tables(id),
  status TEXT NOT NULL CHECK (status IN ('free','occupied','reserved','cleaning')),
  guests INTEGER NOT NULL DEFAULT 0 CHECK (guests BETWEEN 0 AND 30),
  started_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (booking_date, booking_time, table_id)
);
INSERT INTO room_table_sessions_new (booking_date, booking_time, table_id, status, guests, started_at, updated_at)
SELECT booking_date, booking_time, table_id, status, guests, started_at, updated_at FROM room_table_sessions;
DROP TABLE room_table_sessions;
ALTER TABLE room_table_sessions_new RENAME TO room_table_sessions;
