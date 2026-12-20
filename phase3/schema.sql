CREATE TABLE IF NOT EXISTS admin_activity (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  previous_status TEXT NOT NULL DEFAULT '',
  next_status TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS admin_activity_recent ON admin_activity(at DESC);
