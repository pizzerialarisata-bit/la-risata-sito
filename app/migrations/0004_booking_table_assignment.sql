-- Booking and table assignment schema baseline.
-- The production database already has these columns; this migration is recorded there.
-- Keep the complete schema here for clean database installations.
ALTER TABLE bookings ADD COLUMN table_id INTEGER REFERENCES room_tables(id);
ALTER TABLE bookings ADD COLUMN reservation_status TEXT NOT NULL DEFAULT 'pending' CHECK (reservation_status IN ('pending','confirmed','cancelled','arrived'));
ALTER TABLE bookings ADD COLUMN table_numbers TEXT;
ALTER TABLE bookings ADD COLUMN archived_at TEXT;

CREATE INDEX IF NOT EXISTS bookings_table_date_time_idx ON bookings (table_id, booking_date, booking_time);
CREATE INDEX IF NOT EXISTS bookings_reservation_date_status_idx ON bookings (booking_date, reservation_status, booking_time);
CREATE INDEX IF NOT EXISTS bookings_archived_date_idx ON bookings (archived_at, booking_date, booking_time);
