ALTER TABLE bookings ADD COLUMN reservation_status TEXT NOT NULL DEFAULT 'pending' CHECK (reservation_status IN ('pending','confirmed','cancelled','arrived'));
ALTER TABLE bookings ADD COLUMN table_numbers TEXT;
UPDATE bookings SET reservation_status = CASE status WHEN 'approved' THEN 'confirmed' WHEN 'rejected' THEN 'cancelled' ELSE 'pending' END;
CREATE INDEX IF NOT EXISTS bookings_reservation_date_status_idx ON bookings (booking_date, reservation_status, booking_time);
