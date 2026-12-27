-- Archive completed bookings without deleting their history or changing their status constraints.
ALTER TABLE bookings ADD COLUMN archived_at TEXT;
CREATE INDEX IF NOT EXISTS bookings_archived_date_idx ON bookings (archived_at, booking_date, booking_time);
