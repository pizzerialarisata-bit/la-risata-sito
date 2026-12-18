-- La Risata table booking requests. Additive migration; existing data is untouched.
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  booking_date TEXT NOT NULL,
  booking_time TEXT NOT NULL,
  guests INTEGER NOT NULL CHECK (guests BETWEEN 1 AND 8),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS bookings_date_status_idx ON bookings (booking_date, status);
CREATE INDEX IF NOT EXISTS bookings_ip_created_idx ON bookings (ip_hash, created_at);

CREATE TABLE IF NOT EXISTS booking_admin_attempts (
  id TEXT PRIMARY KEY,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS booking_admin_attempts_ip_created_idx ON booking_admin_attempts (ip_hash, created_at);
