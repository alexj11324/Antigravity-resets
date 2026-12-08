import test from "node:test";
import assert from "node:assert/strict";
import worker, { LiveHub } from "../src/index.mjs";
import { createMemoryD1 } from "./sqlite-d1.mjs";
import { cleanupExpiredPresence, ensureSeeded, listResets, recordPresence } from "../src/store.mjs";

const SITE = "https://antigravity-resets.com";

function createSpyD1() {
  const base = createMemoryD1();
  const queries = [];
  let batchCalls = 0;

  return {
    queries,
    get batchCalls() {
      return batchCalls;
    },
    resetCounters() {
      queries.length = 0;
      batchCalls = 0;
    },
    sql: base.sql,
    prepare(sql) {
      queries.push(sql);
      return base.prepare(sql);
    },
    async batch(statements) {
      batchCalls += 1;
      return base.batch(statements);
    },
  };
}

function createMockLiveHubEnv(onlineCount = 7) {
  const published = [];
  const stub = {
    async fetch(input, init) {
      const url = typeof input === "string" ? new URL(input) : new URL(input.url);
      if (url.pathname === "/online") {
        return Response.json({ onlineCount });
      }
      if (url.pathname === "/publish") {
        const body = init?.body ? JSON.parse(init.body) : await input.json();
        published.push(body);
        return Response.json({ ok: true, deliveredTo: onlineCount });
      }
      return new Response("ok", { status: 200 });
    },
  };
  return {
    published,
    LIVE_HUB: {
      getByName() {
        return stub;
      },
    },
  };
}

test("LiveHub configures WebSocket auto-response, tracks online count, and broadcasts events", async () => {
  const sockets = [];
  const autoResponses = [];
  let alarmAt = null;
  const ctx = {
    setWebSocketAutoResponse(pair) {
      autoResponses.push(pair);
    },
    acceptWebSocket(ws) {
      sockets.push(ws);
    },
    getWebSockets() {
      return [...sockets];
    },
    storage: {
      async getAlarm() {
        return alarmAt;
      },
      async setAlarm(ts) {
        alarmAt = ts;
      },
    },
  };

  // Provide minimal WebSocketRequestResponsePair for Node test runtime
  const prevPair = globalThis.WebSocketRequestResponsePair;
  globalThis.WebSocketRequestResponsePair = class {
    constructor(req, res) {
      this.request = req;
      this.response = res;
    }
  };

  try {
    const hub = new LiveHub(ctx, {});
    assert.equal(autoResponses.length, 1);
    assert.equal(autoResponses[0].request, "ping");
    assert.equal(autoResponses[0].response, "pong");

    // Simulate two connected hibernatable sockets
    const receivedA = [];
    const receivedB = [];
    const wsA = { send: (m) => receivedA.push(JSON.parse(m)), close: () => {} };
    const wsB = { send: (m) => receivedB.push(JSON.parse(m)), close: () => {} };
    sockets.push(wsA, wsB);

    const onlineRes = await hub.fetch(new Request("https://live-hub.internal/online"));
    assert.deepEqual(await onlineRes.json(), { onlineCount: 2 });

    const pubRes = await hub.fetch(
      new Request("https://live-hub.internal/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "status_update", resetsChanged: true, latestId: "x-1" }),
      }),
    );
    assert.equal(pubRes.status, 200);
    assert.equal(receivedA.length, 1);
    assert.equal(receivedA[0].type, "status_update");
    assert.equal(receivedA[0].onlineCount, 2);
    assert.equal(receivedB[0].latestId, "x-1");

    // Closing one socket schedules a coalesced presence broadcast
    sockets.pop();
    await hub.webSocketClose(wsB, 1000, "bye");
    assert.ok(alarmAt, "disconnect should schedule coalesced presence alarm");
    await hub.alarm();
    assert.equal(receivedA.at(-1).type, "presence");
    assert.equal(receivedA.at(-1).onlineCount, 1);
  } finally {
    if (prevPair === undefined) delete globalThis.WebSocketRequestResponsePair;
    else globalThis.WebSocketRequestResponsePair = prevPair;
  }
});

test("GET /api/v1/live requires WebSocket upgrade and routes to LIVE_HUB", async () => {
  const nonUpgrade = await worker.fetch(new Request(`${SITE}/api/v1/live`), {});
  assert.equal(nonUpgrade.status, 426);

  let routed = false;
  const env = {
    LIVE_HUB: {
      getByName(name) {
        assert.equal(name, "global");
        return {
          async fetch() {
            routed = true;
            return new Response(null, { status: 200 });
          },
        };
      },
    },
  };
  await worker.fetch(
    new Request(`${SITE}/api/v1/live`, { headers: { Upgrade: "websocket" } }),
    env,
  );
  assert.equal(routed, true);
});

test("populated DB never runs SELECT COUNT(*) FROM resets and batches /status reads with zero D1 presence queries", async () => {
  const db = createSpyD1();
  await ensureSeeded(db);
  db.resetCounters();

  const { LIVE_HUB } = createMockLiveHubEnv(12);
  const env = { DB: db, LIVE_HUB };

  const statusRes = await worker.fetch(new Request(`${SITE}/api/v1/status`), env);
  assert.equal(statusRes.status, 200);
  const payload = await statusRes.json();
  assert.equal(payload.onlineCount, 12);

  assert.equal(db.batchCalls, 1, "status should batch resets + announcements into 1 D1 round-trip");
  assert.equal(
    db.queries.some((q) => /SELECT COUNT\(\*\).*FROM resets/i.test(q)),
    false,
    "populated DB must not run ensureSeeded COUNT(*) on reads",
  );
  assert.equal(
    db.queries.some((q) => /presence_sessions/i.test(q)),
    false,
    "status must not query presence_sessions in D1 when LIVE_HUB is bound",
  );

  // Legacy POST /api/v1/presence also uses LIVE_HUB with zero D1 queries
  db.queries.length = 0;
  const presenceRes = await worker.fetch(
    new Request(`${SITE}/api/v1/presence`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: "legacy-tab" }),
    }),
    env,
  );
  assert.equal(presenceRes.status, 200);
  assert.equal((await presenceRes.json()).onlineCount, 12);
  assert.equal(db.queries.length, 0, "POST /presence must run 0 D1 queries when LIVE_HUB is bound");

  // listResets on populated DB never runs SELECT COUNT(*)
  await listResets(db);
  assert.equal(
    db.queries.some((q) => /SELECT COUNT\(\*\).*FROM resets/i.test(q)),
    false,
  );
});

test("legacy D1 recordPresence does not run DELETE on every heartbeat; cron cleanupExpiredPresence prunes stale rows", async () => {
  const db = createSpyD1();
  await recordPresence(db, "sess-1");
  assert.equal(
    db.queries.some((q) => /DELETE FROM presence_sessions/i.test(q)),
    false,
    "heartbeat must not run DELETE on every call",
  );

  // Insert an expired session and verify cron cleanup deletes only expired rows
  db.sql.prepare("INSERT INTO presence_sessions (session_id, last_seen) VALUES (?, ?)").run("stale-1", 1000);
  await cleanupExpiredPresence(db, Date.now());
  const remaining = db.sql.prepare("SELECT session_id FROM presence_sessions").all();
  assert.deepEqual(remaining.map((r) => r.session_id), ["sess-1"]);
});

test("edge cache returns 304 on HIT with matching If-None-Match without calling D1", async (t) => {
  const entries = new Map();
  globalThis.caches = {
    default: {
      async match(key) {
        const hit = entries.get(key.url);
        return hit ? hit.clone() : undefined;
      },
      async put(key, response) {
        entries.set(key.url, response.clone());
      },
      async delete(key) {
        return entries.delete(key.url);
      },
    },
  };
  t.after(() => {
    delete globalThis.caches;
  });

  const db = createSpyD1();
  await ensureSeeded(db);
  const { LIVE_HUB } = createMockLiveHubEnv(3);
  const env = { DB: db, LIVE_HUB };

  const first = await worker.fetch(new Request(`${SITE}/api/v1/status`), env);
  const etag = first.headers.get("etag");
  db.queries.length = 0;

  const second = await worker.fetch(
    new Request(`${SITE}/api/v1/status`, { headers: { "If-None-Match": etag } }),
    env,
  );
  assert.equal(second.status, 304);
  assert.equal(second.body, null);
  assert.equal(second.headers.get("x-edge-cache"), "HIT");
  assert.equal(db.queries.length, 0, "304 on edge cache HIT must not query D1");
});

test("stale-if-error serves last-known-good snapshot when D1 fails instead of returning 500", async (t) => {
  const entries = new Map();
  globalThis.caches = {
    default: {
      async match(key) {
        const hit = entries.get(key.url);
        return hit ? hit.clone() : undefined;
      },
      async put(key, response) {
        entries.set(key.url, response.clone());
      },
      async delete(key) {
        return entries.delete(key.url);
      },
    },
  };
  t.after(() => {
    delete globalThis.caches;
  });

  // 1) Warm cache with a healthy response
  const warm = await worker.fetch(new Request(`${SITE}/api/v1/status`), {});
  assert.equal(warm.status, 200);
  const warmBody = await warm.json();

  // 2) Expire the primary cache entry while keeping the stale fallback entry
  entries.delete(`${SITE}/api/v1/status`);

  // 3) Simulate a D1 outage
  const brokenDb = {
    prepare() {
      throw new Error("D1_ERROR: database overloaded");
    },
    async batch() {
      throw new Error("D1_ERROR: database overloaded");
    },
  };

  const degraded = await worker.fetch(new Request(`${SITE}/api/v1/status`), { DB: brokenDb });
  assert.equal(degraded.status, 200);
  assert.equal(degraded.headers.get("x-edge-cache"), "STALE");
  const degradedBody = await degraded.json();
  assert.equal(degradedBody.latest.id, warmBody.latest.id);
});

test("POST /api/v1/thanks pushes thanks_update to LIVE_HUB and purges /api/v1/status cache", async (t) => {
  const entries = new Map();
  globalThis.caches = {
    default: {
      async match(key) {
        const hit = entries.get(key.url);
        return hit ? hit.clone() : undefined;
      },
      async put(key, response) {
        entries.set(key.url, response.clone());
      },
      async delete(key) {
        return entries.delete(key.url);
      },
    },
  };
  t.after(() => {
    delete globalThis.caches;
  });

  const db = createMemoryD1();
  await ensureSeeded(db);
  const { LIVE_HUB, published } = createMockLiveHubEnv(5);
  const env = { DB: db, LIVE_HUB, SITE_URL: SITE };

  await worker.fetch(new Request(`${SITE}/api/v1/status`), env);
  assert.ok(entries.has(`${SITE}/api/v1/status`), "status should be cached");

  const thanksRes = await worker.fetch(
    new Request(`${SITE}/api/v1/thanks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "203.0.113.10",
      },
      body: JSON.stringify({ delta: 1 }),
    }),
    env,
  );
  assert.equal(thanksRes.status, 200);
  assert.equal(entries.has(`${SITE}/api/v1/status`), false, "status cache should be purged");
  assert.equal(published.length, 1);
  assert.equal(published[0].type, "thanks_update");
});
