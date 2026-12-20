CREATE TABLE IF NOT EXISTS visitor_metrics_hourly (
  hour INTEGER NOT NULL, event TEXT NOT NULL, dimension TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(hour,event,dimension)
);
CREATE TABLE IF NOT EXISTS visitor_metric_budget (
  day INTEGER PRIMARY KEY, units INTEGER NOT NULL
);
