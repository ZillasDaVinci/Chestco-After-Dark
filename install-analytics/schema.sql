CREATE TABLE IF NOT EXISTS app_installations (
  id TEXT PRIMARY KEY,
  device TEXT NOT NULL CHECK(device IN ('phone','tablet','desktop','unknown')),
  os TEXT NOT NULL,
  first_seen INTEGER NOT NULL,
  last_launch INTEGER
);
CREATE INDEX IF NOT EXISTS app_installations_first_seen ON app_installations(first_seen);
CREATE INDEX IF NOT EXISTS app_installations_last_launch ON app_installations(last_launch);
CREATE TABLE IF NOT EXISTS app_install_activity (
  id TEXT NOT NULL,
  day INTEGER NOT NULL,
  os TEXT NOT NULL,
  PRIMARY KEY(id,day)
);
CREATE INDEX IF NOT EXISTS app_install_activity_day ON app_install_activity(day);

