-- Cookieless, aggregate-only daily click counters for outbound sponsor redirects.
-- Stores zero PII, zero IP addresses, and zero user identifiers.

CREATE TABLE IF NOT EXISTS sponsor_clicks_daily (
  day TEXT NOT NULL,
  slug TEXT NOT NULL,
  placement TEXT NOT NULL,
  locale TEXT NOT NULL,
  clicks INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (day, slug, placement, locale)
);

CREATE INDEX IF NOT EXISTS idx_sponsor_clicks_slug_day
  ON sponsor_clicks_daily (slug, day DESC);
