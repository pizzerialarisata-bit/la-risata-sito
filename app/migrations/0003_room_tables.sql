-- Persistent room table states for La Risata. Additive: does not touch booking data.
CREATE TABLE IF NOT EXISTS room_tables (
  id INTEGER PRIMARY KEY CHECK (id BETWEEN 1 AND 15),
  status TEXT NOT NULL DEFAULT 'free' CHECK (status IN ('free', 'occupied', 'reserved', 'cleaning')),
  guests INTEGER NOT NULL DEFAULT 0 CHECK (guests BETWEEN 0 AND 4),
  started_at TEXT,
  group_id TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO room_tables (id) VALUES
  (1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11),(12),(13),(14),(15);
CREATE INDEX IF NOT EXISTS room_tables_group_idx ON room_tables (group_id);
