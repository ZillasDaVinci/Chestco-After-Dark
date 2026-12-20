CREATE TABLE IF NOT EXISTS app_installations (
  id TEXT PRIMARY KEY,
  device TEXT NOT NULL CHECK(device IN ('phone','tablet','desktop','unknown')),
  os TEXT NOT NULL,
  first_seen INTEGER NOT NULL,
  last_launch INTEGER
);
CREATE INDEX IF NOT EXISTS app_installations_first_seen ON app_installations(first_seen);
CREATE INDEX IF NOT EXISTS app_installations_last_launch ON app_installations(last_launch);
