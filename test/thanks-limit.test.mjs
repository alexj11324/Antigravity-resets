import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.mjs";
import { createMemoryD1 } from "./sqlite-d1.mjs";

test("thanks limits actual reactions per IP across batches and windows", async () => {
  const db = createMemoryD1();
  const env = { DB: db };
  const send = (delta, ip = "192.0.2.1") => worker.fetch(new Request("https://antigravity-resets.com/api/v1/thanks", {
    method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
    body: JSON.stringify({ delta }),
  }), env);
  assert.equal((await send(31)).status, 400);
  assert.equal((await send(-1)).status, 400);
  assert.equal((await send(30)).status, 200);
  const blocked = await send(1);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("Retry-After")) > 0);
  assert.equal((await send(1, "192.0.2.2")).status, 200);
  db.sql.exec("UPDATE thanks_rate_limits SET minute_start = minute_start - 61, hour_count = 100 WHERE minute_count = 30");
  assert.equal((await send(1)).status, 429);
  db.sql.exec("UPDATE thanks_rate_limits SET hour_start = hour_start - 3601 WHERE hour_count = 100");
  assert.equal((await send(1)).status, 200);
  const value = db.sql.prepare("SELECT thanks_count FROM resets ORDER BY timestamp DESC LIMIT 1").get().thanks_count;
  assert.equal(value, 4821 + 32);
});
