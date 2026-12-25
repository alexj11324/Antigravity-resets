import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildHeatmapWeeks,
  isHistoryBehindStatus,
  reconcileResetsWithLatest,
} from "../public/assets/resets-state.js";

const OLD_RESET = {
  id: "x-2129336314948681895",
  timestamp: "2026-12-05T22:05:13.000Z",
  type: "regular",
  authorHandle: "@_mohansolo",
  authorName: "Varun Mohan",
  url: "https://x.com/_mohansolo/status/2129336314948681895",
  quoteText: "Resetting quota",
  thanksCount: 120,
};

const NEW_RESET = {
  id: "x-2136233307503525904",
  timestamp: "2026-12-24T22:51:24.000Z",
  type: "regular",
  authorHandle: "@_mohansolo",
  authorName: "Varun Mohan",
  url: "https://x.com/_mohansolo/status/2136233307503525904",
  quoteText: "Santa is in town with gifts, resetting Gemini quota on Antigravity",
  thanksCount: 4,
};

test("reconcileResetsWithLatest prepends a newer reset when /api/v1/resets lags behind /api/v1/status", () => {
  const reconciled = reconcileResetsWithLatest([OLD_RESET], NEW_RESET);
  assert.equal(reconciled.length, 2);
  assert.equal(reconciled[0].id, NEW_RESET.id);
  assert.equal(reconciled[1].id, OLD_RESET.id);
});

test("reconcileResetsWithLatest merges fresher fields without duplicating existing entries", () => {
  const existing = { ...NEW_RESET, thanksCount: 2, textI18n: null };
  const fresher = {
    ...NEW_RESET,
    thanksCount: 9,
    textI18n: { "zh-CN": "圣诞老人带着礼物进城了" },
  };
  const reconciled = reconcileResetsWithLatest([existing, OLD_RESET], fresher);
  assert.equal(reconciled.length, 2);
  assert.equal(reconciled[0].thanksCount, 9);
  assert.equal(reconciled[0].textI18n["zh-CN"], "圣诞老人带着礼物进城了");
});

test("reconcileResetsWithLatest returns null before history has loaded", () => {
  assert.equal(reconcileResetsWithLatest(null, NEW_RESET), null);
});

test("isHistoryBehindStatus detects missing latest id or smaller archive length", () => {
  assert.equal(
    isHistoryBehindStatus([OLD_RESET], { latest: NEW_RESET, totalResets: 2 }),
    true,
  );
  assert.equal(
    isHistoryBehindStatus([NEW_RESET], { latest: NEW_RESET, totalResets: 2 }),
    true,
  );
  assert.equal(
    isHistoryBehindStatus([NEW_RESET, OLD_RESET], { latest: NEW_RESET, totalResets: 2 }),
    false,
  );
});

test("buildHeatmapWeeks lights up today's Dec 24 reset cell in both local and PT zones", () => {
  const now = new Date("2026-12-24T22:56:25Z");
  for (const opts of [
    { tzMode: "local", localTimeZone: "America/New_York", now },
    { tzMode: "pt", localTimeZone: "America/New_York", now },
  ]) {
    const weeks = buildHeatmapWeeks([NEW_RESET, OLD_RESET], opts);
    const cells = weeks.flat();
    const dec24 = cells.find((c) => c.key === "2026-12-24");
    assert.ok(dec24, "2026-12-24 cell must exist");
    assert.equal(dec24.isToday, true);
    assert.equal(dec24.isFuture, false);
    assert.equal(dec24.reset?.id, NEW_RESET.id);
  }
});

test("buildHeatmapWeeks keeps Sunday visible on Saturday evening UTC for UTC+8 users", () => {
  // 2026-12-26T20:00:00Z is already Sunday 2026-12-27 04:00 in Asia/Shanghai.
  const now = new Date("2026-12-26T20:00:00Z");
  const sundayReset = {
    ...NEW_RESET,
    id: "x-sunday-cn",
    timestamp: "2026-12-26T18:30:00Z", // 2026-12-27 02:30 CST
  };
  const weeks = buildHeatmapWeeks([sundayReset], {
    tzMode: "local",
    localTimeZone: "Asia/Shanghai",
    now,
  });
  const cells = weeks.flat();
  const dec27 = cells.find((c) => c.key === "2026-12-27");
  assert.ok(dec27, "Sunday 2026-12-27 must not fall off the right edge");
  assert.equal(dec27.isToday, true);
  assert.equal(dec27.isFuture, false);
  assert.equal(dec27.reset?.id, "x-sunday-cn");
});

test("buildHeatmapWeeks avoids adding an empty future week on Sunday morning UTC for UTC-5 users", () => {
  // 2026-12-27T01:00:00Z is still Saturday 2026-12-26 20:00 in America/New_York.
  const now = new Date("2026-12-27T01:00:00Z");
  const weeks = buildHeatmapWeeks([NEW_RESET], {
    tzMode: "local",
    localTimeZone: "America/New_York",
    now,
  });
  const lastWeek = weeks.at(-1);
  assert.equal(lastWeek[6].key, "2026-12-26");
  assert.equal(lastWeek[6].isToday, true);
  assert.equal(lastWeek.every((c) => !c.isFuture), true);
});

test("buildHeatmapWeeks still shows a verified reset if client clock trails slightly across midnight", () => {
  // Client clock says Dec 24 23:59:30 UTC while server recorded reset at Dec 25 00:00:10 UTC.
  const now = new Date("2026-12-24T23:59:30Z");
  const skewedReset = {
    ...NEW_RESET,
    id: "x-clock-skew",
    timestamp: "2026-12-25T00:00:10Z",
  };
  const weeks = buildHeatmapWeeks([skewedReset], {
    tzMode: "local",
    localTimeZone: "UTC",
    now,
  });
  const dec25 = weeks.flat().find((c) => c.key === "2026-12-25");
  assert.ok(dec25);
  assert.equal(dec25.isFuture, false);
  assert.equal(dec25.reset?.id, "x-clock-skew");
});

test("public/app.js uses cache: no-cache when fetching live status and reset history", () => {
  const appPath = path.resolve(import.meta.dirname, "../public/app.js");
  const source = fs.readFileSync(appPath, "utf8");
  assert.match(
    source,
    /fetch\("\/api\/v1\/status",\s*\{[\s\S]*?cache:\s*"no-cache"/,
    "/api/v1/status fetch must revalidate with cache: no-cache",
  );
  assert.match(
    source,
    /fetch\("\/api\/v1\/resets",\s*\{[\s\S]*?cache:\s*"no-cache"/,
    "/api/v1/resets fetch must revalidate with cache: no-cache",
  );
});
