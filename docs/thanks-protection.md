# Thanks abuse protection and monitoring

The website's thanks button submits batched reactions to `POST /api/v1/thanks`.
The counter is an interaction tally, not a unique-user count. Historical values
include seeded and abusive increments; do not present them as verified people.

## Active production controls

- Cloudflare custom WAF rule `2da9fac0a42e4ab48fef11ee99ca2868` blocks
  POSTs to `/api/v1/thanks` unless `Origin` is exactly
  `https://antigravity-resets.com`. Browsers send this on same-origin POSTs.
  Origin can be forged by scripts; this is a cross-site filter, not proof of a human.
- The existing Cloudflare flood guard covers thanks and other public endpoints:
  30 requests per 10 seconds per IP and colo, followed by a 10-second block.
  The zone's Free plan has one rate-limiting rule; preserve the existing rule.
- The Worker checks actual reaction deltas (1–30) and atomically limits each IP
  to 30 reactions per 60-second window and 100 per 60-minute window, both
  anchored to the client's first accepted request in the respective window.
  These are fixed windows, not rolling windows. A shared IP shares the quota;
  rotating IPs can bypass per-IP limits. The stored key is a SHA-256 digest of
  the IP, not anonymous data; expired rows are removed by the hourly cron.
- Excess operations receive HTTP 429 and `Retry-After`. The page rolls back
  unsaved optimistic increments and temporarily disables the button.

## Alerts and investigation

Cloudflare account monitors are configured to email the account owner when more than 100 external
thanks requests occur in five minutes, or when more than five external 5xx
responses occur in five minutes. They evaluate every five minutes and repeat at
most hourly. The SQL queries explicitly select `requestSource = 'eyeball'` so
internal Cache API misses are not misclassified as visitor errors. Analytics
may be sampled and delayed. Workers Observability saved query **Antigravity
thanks outcomes** groups Worker responses by status; WAF blocks happen before
the Worker and are visible in Cloudflare Security Events / HTTP analytics.

As of 2026-11-29, SQL previews and a test notification were verified, but a
threshold-triggered notification did not appear during the synthetic test.
Do not rely on automatic alerting until a real threshold event is observed in
notification history and delivered.

Inspect both WAF and Worker outcomes when a monitor fires. A high request rate
alone does not prove compromise; a change in the counter is not necessarily
one human per reaction. Review rate and false positives before changing limits.
Do not permanently block an IP based only on country or a short spike.

After changing the edge rule or Worker, test a real same-origin browser click,
an originless and cross-origin POST (both should return 403), and an over-limit
request with a valid same-origin header (should return 429 without changing the
counter). Test alert delivery separately from a real threshold-triggered alert.
