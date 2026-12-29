-- Legacy compatibility migration.
-- The booking columns are part of 0004_booking_table_assignment.sql for clean installs.
-- Keep this migration additive and safe when the columns already exist.
CREATE INDEX IF NOT EXISTS bookings_reservation_date_status_idx
  ON bookings (booking_date, reservation_status, booking_time);
