-- Optional table assignment for bookings. Existing rows remain unassigned.
ALTER TABLE bookings ADD COLUMN table_id INTEGER REFERENCES room_tables(id);
CREATE INDEX IF NOT EXISTS bookings_table_date_time_idx ON bookings (table_id, booking_date, booking_time);
