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

CREATE TABLE IF NOT EXISTS broadcast_control (
  id INTEGER PRIMARY KEY CHECK(id=1),
  blackout INTEGER NOT NULL CHECK(blackout IN (0,1)),
  disabled_mask INTEGER NOT NULL CHECK(disabled_mask BETWEEN 0 AND 32767),
  updated INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS broadcast_control_log (
  revision INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('suspend-all','restore-all','suspend-camera','restore-camera')),
  camera_id TEXT,
  blackout INTEGER NOT NULL CHECK(blackout IN (0,1)),
  disabled_mask INTEGER NOT NULL CHECK(disabled_mask BETWEEN 0 AND 32767)
);
CREATE INDEX IF NOT EXISTS broadcast_control_log_at ON broadcast_control_log(at);

