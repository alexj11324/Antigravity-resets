import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export function createMemoryD1() {
  const sql = new DatabaseSync(':memory:');
  for (const file of ['0001_init.sql', '0002_telegram_outbox.sql', '0003_confirm_existing_subscriptions.sql', '0004_email_send_throttle.sql', '0005_reset_translations.sql', '0006_translation_backoff.sql', '0007_site_state.sql', '0008_x_post_deliveries.sql', '0009_thanks_rate_limits.sql', '0010_sponsor_clicks.sql']) {
    sql.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), 'utf8'));
  }
  function prepare(query) {
    const stmt = sql.prepare(query);
    const isRead = /^\s*SELECT\b/i.test(query) || /\bRETURNING\b/i.test(query);
    function makeBound(args) {
      return {
        bind(...values) { return makeBound(values); },
        async run() { const res = stmt.run(...args); return { meta: { changes: Number(res.changes) } }; },
        async first() { return stmt.get(...args) || null; },
        async all() { return { results: stmt.all(...args) }; },
        _execForBatch() {
          if (isRead) return { results: stmt.all(...args), success: true };
          const res = stmt.run(...args);
          return { results: [], success: true, meta: { changes: Number(res.changes) } };
        },
      };
    }
    return makeBound([]);
  }
  return { sql, prepare, get _tables() { return { webhookEvents: new Map(sql.prepare('SELECT * FROM x_webhook_events').all().map(row => [row.event_hash, row])) }; }, async batch(statements) {
    sql.exec('BEGIN');
    try { const result = []; for (const stmt of statements) result.push(typeof stmt._execForBatch === 'function' ? stmt._execForBatch() : await stmt.run()); sql.exec('COMMIT'); return result; }
    catch (error) { sql.exec('ROLLBACK'); throw error; }
  } };
}
