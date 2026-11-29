CREATE TABLE IF NOT EXISTS thanks_rate_limits (
  client_key TEXT PRIMARY KEY,
  minute_start INTEGER NOT NULL,
  minute_count INTEGER NOT NULL,
  hour_start INTEGER NOT NULL,
  hour_count INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_thanks_rate_hour ON thanks_rate_limits(hour_start);
