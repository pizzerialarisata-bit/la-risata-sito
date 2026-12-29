-- Archive completed bookings without deleting their history or changing their status constraints.
-- archived_at is included in the booking schema baseline for clean installs.
CREATE INDEX IF NOT EXISTS bookings_archived_date_idx
  ON bookings (archived_at, booking_date, booking_time);
