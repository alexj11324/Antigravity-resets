// HTTP caching contract for the read-only API: validators that actually hit,
// 304s that keep their freshness headers, and HEAD answering like GET without
// a body. Uptime checks and link validators use HEAD, so a 404 there is a lie.

import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.mjs";

const SITE = "https://antigravity-resets.com";

function get(path, headers = {}) {
  return worker.fetch(new Request(`${SITE}${path}`, { headers }), {});
}

test("status and resets carry ETags, max-age=0 for browsers, and aligned 30s edge TTLs", async () => {
  for (const path of ["/api/v1/status", "/api/v1/resets"]) {
    const res = await get(path);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("etag"), /^"[0-9a-f]{32}"$/);
    assert.match(res.headers.get("cache-control"), /\bmax-age=0\b/);
    assert.match(res.headers.get("cache-control"), /\bs-maxage=30\b/);
    assert.match(res.headers.get("cache-control"), /\bstale-while-revalidate=60\b/);
    assert.match(res.headers.get("cache-control"), /\bstale-if-error=86400\b/);
  }
});

test("a matching If-None-Match gets a bodiless 304 that keeps its cache headers", async () => {
  const first = await get("/api/v1/status");
  const etag = first.headers.get("etag");

  const second = await get("/api/v1/status", { "If-None-Match": `W/${etag}` });
  assert.equal(second.status, 304);
  assert.equal(second.body, null);
  assert.equal(second.headers.get("etag"), etag);
  assert.match(
    second.headers.get("cache-control"),
    /s-maxage=30/,
    "the 304 must not drop the freshness window the client was promised",
  );
});

test("the validator ignores generatedAt, so repeat polls can revalidate", async () => {
  const a = await get("/api/v1/status");
  const b = await get("/api/v1/status");
  assert.equal(a.headers.get("etag"), b.headers.get("etag"));
});

test("a different representation gets a different validator", async () => {
  const all = await get("/api/v1/resets");
  const limited = await get("/api/v1/resets?limit=2");
  assert.notEqual(all.headers.get("etag"), limited.headers.get("etag"));
});

test("a limited page still reports archive-wide statistics", async () => {
  const all = await (await get("/api/v1/resets")).json();
  const one = await (await get("/api/v1/resets?limit=1")).json();
  assert.equal(one.count, 1);
  assert.equal(
    one.stats.totalResets,
    all.stats.totalResets,
    "limit paginates the response, it does not shrink the archive",
  );
  assert.equal(one.stats.avgIntervalDays, all.stats.avgIntervalDays);
});

test("HEAD returns the GET headers with no body", async () => {
  const res = await worker.fetch(
    new Request(`${SITE}/api/v1/status`, { method: "HEAD" }),
    {},
  );
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "");
  assert.equal(res.headers.get("content-type"), "application/json; charset=utf-8");
  assert.ok(res.headers.get("etag"), "HEAD must expose the validator");
});

test("HEAD on a no-store page still says no-store", async () => {
  const res = await worker.fetch(
    new Request(`${SITE}/api/v1/confirm?email=a%40b.com&token=deadbeef`, { method: "HEAD" }),
    { EMAIL_UNSUBSCRIBE_SECRET: "test-secret" },
  );
  assert.equal(res.status, 403);
  assert.equal(await res.text(), "");
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("a second read is served from the colo cache", async (t) => {
  // A Cache Rule alone does not cache a Worker response, so the Worker puts it
  // in caches.default itself. This pins that it actually consults it.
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
    },
  };
  t.after(() => {
    delete globalThis.caches;
  });

  const first = await worker.fetch(new Request(`${SITE}/api/v1/status`), {});
  assert.equal(first.headers.get("x-edge-cache"), "MISS");
  assert.equal((await first.json()).service, "antigravity-resets");

  const second = await worker.fetch(new Request(`${SITE}/api/v1/status`), {});
  assert.equal(second.headers.get("x-edge-cache"), "HIT");
  assert.equal((await second.json()).service, "antigravity-resets");
});

test("write routes never consult the colo cache", async (t) => {
  const entries = new Map();
  let lookups = 0;
  globalThis.caches = {
    default: {
      async match(key) {
        lookups += 1;
        return entries.get(key.url);
      },
      async put(key, response) {
        entries.set(key.url, response);
      },
    },
  };
  t.after(() => {
    delete globalThis.caches;
  });

  await worker.fetch(
    new Request(`${SITE}/api/v1/thanks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delta: 1 }),
    }),
    {},
  );
  assert.equal(lookups, 0);
});

function installCache(entries) {
  globalThis.caches = {
    default: {
      async match(key) {
        const hit = entries.get(key.url);
        return hit ? hit.clone() : undefined;
      },
      async put(key, response) {
        entries.set(key.url, response.clone());
      },
    },
  };
}

test("junk query strings collapse onto one cache entry", async (t) => {
  // Keying on the raw URL would let anyone mint unbounded entries and evict
  // the real ones; the handler ignores these parameters anyway.
  const entries = new Map();
  installCache(entries);
  t.after(() => {
    delete globalThis.caches;
  });

  const first = await worker.fetch(new Request(`${SITE}/api/v1/status?utm_source=spam`), {});
  assert.equal(first.headers.get("x-edge-cache"), "MISS");

  const second = await worker.fetch(
    new Request(`${SITE}/api/v1/status?junk=${Math.random()}`),
    {},
  );
  assert.equal(second.headers.get("x-edge-cache"), "HIT");
  const primaryKeys = () => [...entries.keys()].filter((k) => !k.includes("__stale=1"));
  assert.equal(primaryKeys().length, 1, "both requests must share one entry");
});

test("valid query variants keep separate entries", async (t) => {
  const entries = new Map();
  installCache(entries);
  t.after(() => {
    delete globalThis.caches;
  });

  await worker.fetch(new Request(`${SITE}/api/v1/resets?limit=2`), {});
  await worker.fetch(new Request(`${SITE}/api/v1/resets?limit=3`), {});
  const primaryKeys = [...entries.keys()].filter((k) => !k.includes("__stale=1"));
  assert.equal(primaryKeys.length, 2);
});

test("out-of-range limits collapse onto the default representation", async (t) => {
  // The handler ignores limit=999, so it must not earn its own cache entry.
  const entries = new Map();
  installCache(entries);
  t.after(() => {
    delete globalThis.caches;
  });

  await worker.fetch(new Request(`${SITE}/api/v1/resets`), {});
  const second = await worker.fetch(new Request(`${SITE}/api/v1/resets?limit=999`), {});
  assert.equal(second.headers.get("x-edge-cache"), "HIT");
  const primaryKeys = [...entries.keys()].filter((k) => !k.includes("__stale=1"));
  assert.equal(primaryKeys.length, 1);
});

test("a fresh /api/v1/status read refreshes a stale cached /api/v1/resets in the same colo", async (t) => {
  const { createMemoryD1 } = await import("./sqlite-d1.mjs");
  const { ensureSeeded, createManualReset } = await import("../src/store.mjs");

  const entries = new Map();
  installCache(entries);
  t.after(() => {
    delete globalThis.caches;
  });

  const db = createMemoryD1();
  await ensureSeeded(db);
  const env = { DB: db };

  // 1) Warm /api/v1/resets in this colo before a new reset lands.
  const staleResetsRes = await worker.fetch(new Request(`${SITE}/api/v1/resets`), env);
  const staleResets = await staleResetsRes.json();
  const initialCount = staleResets.count;

  // 2) Insert a brand-new reset in D1 (simulating webhook handled in another colo
  //    that could not purge this colo's caches.default).
  const newReset = await createManualReset(db, {
    id: "x-2136233307503525904",
    tweetId: "2136233307503525904",
    timestamp: "2026-12-24T22:51:24.000Z",
    type: "regular",
    authorHandle: "@_mohansolo",
    authorName: "Varun Mohan",
    models: ["Gemini"],
    url: "https://x.com/_mohansolo/status/2136233307503525904",
    summary: { en: "Holiday Gemini quota reset." },
  });

  // 3) /api/v1/status misses in this colo and reads D1; it must atomically sync
  //    the stale cached /api/v1/resets entry in the same colo.
  const statusRes = await worker.fetch(new Request(`${SITE}/api/v1/status`), env);
  const statusBody = await statusRes.json();
  assert.equal(statusBody.latest.id, newReset.id);
  assert.equal(statusBody.stats.totalResets, initialCount + 1);

  // 4) Subsequent /api/v1/resets hits the refreshed colo cache immediately with
  //    the new reset included.
  const freshResetsRes = await worker.fetch(new Request(`${SITE}/api/v1/resets`), env);
  assert.equal(freshResetsRes.headers.get("x-edge-cache"), "HIT");
  const freshResets = await freshResetsRes.json();
  assert.equal(freshResets.count, initialCount + 1);
  assert.equal(freshResets.resets[0].id, newReset.id);
});
