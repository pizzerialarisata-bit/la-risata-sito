-- Additive order audit fields and table grouping; existing orders remain intact.
ALTER TABLE table_orders ADD COLUMN accepted_at TEXT;
ALTER TABLE table_orders ADD COLUMN table_numbers_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE table_orders ADD COLUMN status_history_json TEXT NOT NULL DEFAULT '[]';
UPDATE table_orders SET table_numbers_json = json_array(CAST(table_number AS INTEGER)) WHERE table_numbers_json = '[]';
UPDATE table_orders SET status_history_json = json_array(json_object('status', status, 'at', created_at)) WHERE status_history_json = '[]';
UPDATE table_orders SET accepted_at = updated_at WHERE status != 'new' AND accepted_at IS NULL;
