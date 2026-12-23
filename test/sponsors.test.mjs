import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.mjs";
import { createMemoryD1 } from "./sqlite-d1.mjs";
import {
  SPONSORS,
  buildSponsorRedirectUrl,
  getSponsorBySlug,
  splitSponsorsForRails,
} from "../public/assets/sponsors.js";
import { LANG_CODES } from "../src/seo-data.mjs";
import {
  renderAdvertiseCardHtml,
  renderSponsorInlineHtml,
  renderSponsorRailHtml,
} from "../src/seo-html.mjs";
import { isChristmasSeason, resolveHolidayMode } from "../public/assets/holiday.js";

const SITE = "https://antigravity-resets.com";
const ADMIN_TOKEN = "sponsor-admin-secret";
const HUMAN_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

test("configured sponsors include Solem and ReaderPod with safe HTTPS URLs and all 5 locales", () => {
  const slugs = SPONSORS.map((s) => s.slug);
  assert.deepEqual(slugs, ["solem", "readerpod"]);

  for (const sponsor of SPONSORS) {
    assert.ok(sponsor.url.startsWith("https://"), sponsor.slug);
    assert.ok(sponsor.logoUrl.startsWith("/assets/"), sponsor.slug);
    for (const lang of LANG_CODES) {
      const line = sponsor.tagline[lang];
      assert.ok(typeof line === "string" && line.length > 10, `${sponsor.slug}:${lang}`);
      assert.ok(!line.includes("—"), `${sponsor.slug}:${lang} must not use em-dash`);
      assert.ok(!line.includes(" – "), `${sponsor.slug}:${lang} must not use spaced en-dash`);
    }
  }
});

test("buildSponsorRedirectUrl attaches standard UTM attribution and rejects unsafe URLs", () => {
  const solem = getSponsorBySlug("solem");
  const target = new URL(
    buildSponsorRedirectUrl(solem, { placement: "rail_left", locale: "zh-CN" }),
  );
  assert.equal(target.origin, "https://getsolem.com");
  assert.equal(target.searchParams.get("utm_source"), "antigravity-resets");
  assert.equal(target.searchParams.get("utm_medium"), "sponsorship");
  assert.equal(target.searchParams.get("utm_campaign"), "sponsor_card");
  assert.equal(target.searchParams.get("utm_content"), "rail_left");
  assert.equal(target.searchParams.get("utm_term"), "zh-CN");

  // Unknown placement/locale collapse cleanly to allowlisted defaults.
  const sanitized = new URL(
    buildSponsorRedirectUrl(solem, { placement: "evil_injection", locale: "xx-YY" }),
  );
  assert.equal(sanitized.searchParams.get("utm_content"), "unknown");
  assert.equal(sanitized.searchParams.get("utm_term"), "en");

  // Unsafe schemes are rejected.
  assert.equal(buildSponsorRedirectUrl({ url: "javascript:alert(1)" }), "");
  assert.equal(buildSponsorRedirectUrl({ url: "http://example.com" }), "");
});

test("GET /sponsor/:slug redirects with UTM params and records cookieless D1 clicks", async () => {
  const db = createMemoryD1();
  const env = { DB: db, ADMIN_API_TOKEN: ADMIN_TOKEN };

  const resSolem = await worker.fetch(
    new Request(`${SITE}/sponsor/solem?placement=rail_left&locale=zh-CN`, {
      headers: { "User-Agent": HUMAN_UA },
    }),
    env,
  );
  assert.equal(resSolem.status, 302);
  assert.equal(resSolem.headers.get("cache-control"), "private, no-store");
  assert.match(resSolem.headers.get("x-robots-tag") || "", /noindex/);
  assert.equal(resSolem.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(
    resSolem.headers.get("location"),
    "https://getsolem.com/?utm_source=antigravity-resets&utm_medium=sponsorship&utm_campaign=sponsor_card&utm_content=rail_left&utm_term=zh-CN",
  );

  const resReaderPod = await worker.fetch(
    new Request(`${SITE}/sponsor/readerpod?placement=inline_desktop&locale=en`, {
      headers: { "User-Agent": HUMAN_UA },
    }),
    env,
  );
  assert.equal(resReaderPod.status, 302);
  assert.equal(
    resReaderPod.headers.get("location"),
    "https://getreaderpod.app/?utm_source=antigravity-resets&utm_medium=sponsorship&utm_campaign=sponsor_card&utm_content=inline_desktop&utm_term=en",
  );

  // Repeat click increments aggregate counter atomically.
  await worker.fetch(
    new Request(`${SITE}/sponsor/solem?placement=rail_left&locale=zh-CN`, {
      headers: { "User-Agent": HUMAN_UA },
    }),
    env,
  );

  // Admin stats endpoint requires auth.
  const unauth = await worker.fetch(new Request(`${SITE}/api/v1/admin/sponsors/stats`), env);
  assert.equal(unauth.status, 401);

  const statsRes = await worker.fetch(
    new Request(`${SITE}/api/v1/admin/sponsors/stats?days=7`, {
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
    }),
    env,
  );
  assert.equal(statsRes.status, 200);
  const stats = await statsRes.json();
  assert.equal(stats.ok, true);
  assert.equal(stats.windowDays, 7);
  assert.equal(stats.totalClicks, 3);
  assert.equal(stats.bySponsor.solem.total, 2);
  assert.equal(stats.bySponsor.solem.byPlacement.rail_left, 2);
  assert.equal(stats.bySponsor.solem.byLocale["zh-CN"], 2);
  assert.equal(stats.bySponsor.readerpod.total, 1);
  assert.equal(stats.bySponsor.readerpod.byPlacement.inline_desktop, 1);
});

test("HEAD, prefetch, and bots still receive 302 redirect without inflating click counts", async () => {
  const db = createMemoryD1();
  const env = { DB: db, ADMIN_API_TOKEN: ADMIN_TOKEN };

  const headRes = await worker.fetch(
    new Request(`${SITE}/sponsor/solem?placement=rail_left&locale=en`, {
      method: "HEAD",
      headers: { "User-Agent": HUMAN_UA },
    }),
    env,
  );
  assert.equal(headRes.status, 302);
  assert.equal(await headRes.text(), "");

  const prefetchRes = await worker.fetch(
    new Request(`${SITE}/sponsor/solem?placement=inline&locale=en`, {
      headers: { "User-Agent": HUMAN_UA, "Sec-Purpose": "prefetch" },
    }),
    env,
  );
  assert.equal(prefetchRes.status, 302);

  const botRes = await worker.fetch(
    new Request(`${SITE}/sponsor/readerpod?placement=rail_right&locale=en`, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" },
    }),
    env,
  );
  assert.equal(botRes.status, 302);

  const curlRes = await worker.fetch(
    new Request(`${SITE}/sponsor/readerpod?placement=rail_right&locale=en`, {
      headers: { "User-Agent": "curl/8.7.1" },
    }),
    env,
  );
  assert.equal(curlRes.status, 302);

  const statsRes = await worker.fetch(
    new Request(`${SITE}/api/v1/admin/sponsors/stats`, {
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
    }),
    env,
  );
  const stats = await statsRes.json();
  assert.equal(stats.totalClicks, 0, "HEAD, prefetch, and bots must never increment click counts");
});

test("unknown sponsor slug returns 404 noindex and robots.txt disallows /sponsor/", async () => {
  const res = await worker.fetch(new Request(`${SITE}/sponsor/nonexistent`), {});
  assert.equal(res.status, 404);
  assert.match(res.headers.get("x-robots-tag") || "", /noindex/);

  const robots = await (await worker.fetch(new Request(`${SITE}/robots.txt`), {})).text();
  assert.match(robots, /Disallow: \/sponsor\//);
});

test("SSR sponsor builders render left/right rails, inline spotlight, and localized badges", () => {
  const { left, right, hasOpenSlot } = splitSponsorsForRails(SPONSORS);
  assert.equal(left.length, 1);
  assert.equal(left[0].slug, "solem");
  assert.equal(right.length, 1);
  assert.equal(right[0].slug, "readerpod");
  assert.equal(hasOpenSlot, true);

  for (const lang of LANG_CODES) {
    const inlineHtml = renderSponsorInlineHtml(lang);
    assert.match(inlineHtml, /href="\/sponsor\/solem\?placement=inline&amp;locale=/, lang);
    assert.match(inlineHtml, /href="\/sponsor\/readerpod\?placement=inline&amp;locale=/, lang);
    assert.match(inlineHtml, /rel="sponsored noopener"/, lang);
    assert.match(inlineHtml, /data-action="open-sponsor-dialog"/, lang);

    const leftHtml = renderSponsorRailHtml("left", lang);
    assert.match(leftHtml, /placement=rail_left/, lang);
    assert.ok(leftHtml.includes("Solem"), lang);
    assert.ok(!leftHtml.includes("ReaderPod"), lang);

    const rightHtml = renderSponsorRailHtml("right", lang);
    assert.match(rightHtml, /placement=rail_right/, lang);
    assert.ok(rightHtml.includes("ReaderPod"), lang);
    assert.match(rightHtml, /data-action="open-sponsor-dialog"/, lang);
  }

  const zhAdvertise = renderAdvertiseCardHtml("zh-CN", { compact: true });
  assert.ok(zhAdvertise.includes("在这里投放广告"));
});

test("Christmas holiday window is active from Dec 20 through Jan 3 inclusive and off afterwards", () => {
  assert.equal(isChristmasSeason(new Date(2026, 11, 19, 23, 59)), false, "Dec 19 is before window");
  assert.equal(isChristmasSeason(new Date(2026, 11, 20, 0, 0)), true, "Dec 20 starts window");
  assert.equal(isChristmasSeason(new Date(2026, 11, 22, 23, 5)), true, "Dec 22 is inside window");
  assert.equal(isChristmasSeason(new Date(2026, 11, 25, 12, 0)), true, "Christmas Day is inside window");
  assert.equal(isChristmasSeason(new Date(2026, 11, 31, 23, 59)), true, "New Year Eve is inside window");
  assert.equal(isChristmasSeason(new Date(2027, 0, 1, 0, 0)), true, "Jan 1 is inside window");
  assert.equal(isChristmasSeason(new Date(2027, 0, 3, 23, 59)), true, "Jan 3 is still inside window");
  assert.equal(isChristmasSeason(new Date(2027, 0, 4, 0, 0)), false, "Jan 4 ends window");

  // Preview query overrides work cleanly
  assert.equal(resolveHolidayMode(new Date(2026, 11, 25), "?holiday=off"), false);
  assert.equal(resolveHolidayMode(new Date(2027, 5, 15), "?holiday=christmas"), true);
});
