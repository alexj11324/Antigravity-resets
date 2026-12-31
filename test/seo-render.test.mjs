// Tests for the server-rendered HTML fragments. HTMLRewriter itself only exists
// in workerd, so the pure builders are exported and covered here; the rewriter
// wiring is exercised by the wrangler dev smoke check documented in tasks/todo.md.

import test from "node:test";
import assert from "node:assert/strict";
import { buildResetAnswer } from "../public/assets/live-answer.js";
import { buildHeadHtml, renderAnnouncementsHtml, renderFaqHtml } from "../src/seo-html.mjs";
import { buildAnnouncementsMarkdown } from "../src/seo-text.mjs";
import { buildJsonLd, buildLiveAnswer } from "../src/seo-jsonld.mjs";
import { LANG_CODES, escapeHtml } from "../src/seo-data.mjs";

const SITE = "https://antigravity-resets.com";

function sampleData() {
  const reset = {
    id: "x-1",
    timestamp: "2026-11-26T07:19:24Z",
    type: "regular",
    authorHandle: "@_mohansolo",
    authorName: "Varun Mohan",
    url: "https://x.com/_mohansolo/status/1",
    quoteText: "Original Thanksgiving post.\nAll users have a reset!",
    summary: { en: "Reset for Thanksgiving.", "zh-CN": "感恩节重置。" },
    thanksCount: 12,
  };
  return {
    resets: [reset],
    stats: {
      latest: reset,
      total: 17,
      avgIntervalDays: 11.8,
      longestWaitDays: 44,
    },
  };
}

test("buildHeadHtml emits canonical, six hreflang, JSON-LD and SSR locale", () => {
  const head = buildHeadHtml(sampleData(), "zh-CN");
  assert.match(head, new RegExp(`<link rel="canonical" href="${SITE}/zh-CN"`));
  assert.equal((head.match(/hreflang="/g) || []).length, 6, "five locales plus x-default");
  assert.match(head, /hreflang="x-default" href="https:\/\/antigravity-resets\.com\/"/);
  assert.match(head, /<meta property="og:locale" content="zh_CN" \/>/);
  assert.match(head, /window\.__SSR_LANG__="zh-CN"/);
  assert.match(head, /<meta name="robots" content="index,follow,max-image-preview:large" \/>/);
  assert.match(head, /application\/ld\+json/);
  assert.match(head, /rel="alternate" type="text\/markdown"[^>]*\/zh-CN\.md/);
  assert.match(head, /llms\.txt/);
});

test("buildHeadHtml leaves tags the static shell already owns to the shell", () => {
  // Duplicating these would put two <meta name="description"> in one document.
  const head = buildHeadHtml(sampleData(), "en");
  for (const owned of [
    'name="description"',
    'property="og:image"',
    'property="og:site_name"',
    'name="twitter:card"',
    'name="twitter:image"',
    'name="theme-color"',
  ]) {
    assert.ok(!head.includes(owned), `${owned} must not be injected twice`);
  }
});

test("buildHeadHtml keeps JSON-LD parseable when source text contains markup", () => {
  const data = sampleData();
  data.resets[0].quoteText = '</script><img src=x onerror="alert(1)">';
  data.stats.latest = data.resets[0];
  const head = buildHeadHtml(data, "en");
  const raw = head.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];

  // The literal </script> sequence must never survive into the document.
  assert.ok(!raw.includes("</script>"));
  const parsed = JSON.parse(raw);
  assert.equal(parsed["@context"], "https://schema.org");
  assert.ok(parsed["@graph"].some((node) => node["@type"] === "FAQPage"));
});

test("renderFaqHtml opens the first answer and escapes both sides", () => {
  const html = renderFaqHtml([
    { q: "Did <it> reset?", a: "Yes & yes." },
    { q: "Second?", a: "Also." },
  ]);
  // First item expanded so the answer is visible without JS.
  assert.equal((html.match(/aria-expanded="true"/g) || []).length, 1);
  assert.match(html, /aria-expanded="true">\s*<span>Did &lt;it&gt; reset\?/);
  assert.match(html, /Yes &amp; yes\./);
  assert.match(html, /class="faq-body is-open"/);
  assert.equal((html.match(/faq-item/g) || []).length, 2);
});

test("renderAnnouncementsHtml drops non-https links and escapes text", () => {
  const resets = [
    {
      id: "a",
      timestamp: "2026-11-26T00:00:00Z",
      type: "regular",
      authorHandle: "@a",
      authorName: "A",
      url: "javascript:alert(1)",
      quoteText: "<script>bad</script>",
      summary: { en: "<script>bad</script>" },
    },
    {
      id: "b",
      timestamp: "2026-11-25T00:00:00Z",
      type: "regular",
      authorHandle: "@b",
      authorName: "B",
      url: "https://x.com/b/status/1",
      quoteText: "fine",
      summary: { en: "fine" },
    },
  ];
  const html = renderAnnouncementsHtml(resets, "en");
  assert.ok(!html.includes("javascript:"), "unsafe scheme must not reach href");
  assert.ok(!html.includes("<script>bad"), "source text must be escaped");
  assert.match(html, /&lt;script&gt;bad&lt;\/script&gt;/);
  assert.match(html, /href="https:\/\/x\.com\/b\/status\/1"/);
  assert.equal((html.match(/class="bubble-row"/g) || []).length, 2);
});

test("all locales use the complete original post in HTML, Markdown, and live answers", () => {
  const data = sampleData();
  data.resets[0].quoteText += `\n${"Full original content. ".repeat(12)}`;
  const quote = data.resets[0].quoteText;
  for (const lang of LANG_CODES) {
    const html = renderAnnouncementsHtml(data.resets, lang);
    const markdown = buildAnnouncementsMarkdown(data.resets, lang);
    const answer = buildLiveAnswer(data, lang);
    assert.ok(html.includes(escapeHtml(quote)), lang);
    // The live answer is deliberately a short self-contained sentence now, so
    // it carries the author and time rather than the whole post.
    assert.ok(answer.includes(data.resets[0].authorHandle), lang);
    assert.ok(answer.length > 40, `${lang} answer must be a full sentence`);
    assert.match(markdown, /> Original Thanksgiving post\\\.\n> All users have a reset\\!/);
    assert.ok(markdown.includes("Full original content\\. ".repeat(12)), lang);
    for (const summary of Object.values(data.resets[0].summary)) {
      assert.ok(!html.includes(summary), lang);
      assert.ok(!markdown.includes(summary), lang);
      assert.ok(!answer.includes(summary), lang);
    }
  }
});

test("the live answer never says Yes for a reset outside today in UTC", () => {
  const now = new Date();
  const utcMidnight = (offsetDays) =>
    new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays, 1, 0, 0),
    ).toISOString();

  const yesterdayData = sampleData();
  yesterdayData.resets[0].timestamp = utcMidnight(-1);
  assert.match(
    buildLiveAnswer(yesterdayData, "en"),
    /^No reset today \(UTC\) yet/,
    "a reset yesterday must not be answered with Yes",
  );

  const todayData = sampleData();
  todayData.resets[0].timestamp = utcMidnight(0);
  assert.match(buildLiveAnswer(todayData, "en"), /^Yes\./);
});

test("the status answer changes at UTC midnight and uses the next reset in every locale", () => {
  const previous = {
    authorName: "First announcer",
    authorHandle: "@first",
    timestamp: "2026-12-05T23:58:00Z",
  };
  const current = {
    authorName: "Next announcer",
    authorHandle: "@next",
    timestamp: "2026-12-06T00:01:00Z",
  };
  const beforeMidnight = new Date("2026-12-05T23:59:59Z");
  const afterMidnight = new Date("2026-12-06T00:00:00Z");
  const afterNextReset = new Date("2026-12-06T00:02:00Z");
  const answers = {
    en: [/^Yes\./, /^No reset today/],
    "zh-CN": [/^是的。/, /尚未重置/],
    "zh-TW": [/^是的。/, /尚未重置/],
    ja: [/^はい。/, /まだリセットされていません/],
    ko: [/^네\./, /아직 리셋되지 않았습니다/],
  };

  for (const lang of LANG_CODES) {
    const [yes, no] = answers[lang];
    const initial = { latest: previous, oldest: previous.timestamp, total: 1 };
    assert.match(buildResetAnswer(initial, lang, beforeMidnight), yes, lang);
    const afterRollover = buildResetAnswer(initial, lang, afterMidnight);
    assert.match(afterRollover, no, lang);
    assert.match(afterRollover, /23:58 UTC/, lang);

    const next = { latest: current, oldest: previous.timestamp, total: 2 };
    const afterUpdate = buildResetAnswer(next, lang, afterNextReset);
    assert.match(afterUpdate, yes, lang);
    assert.match(afterUpdate, /00:01 UTC.*@next|@next.*00:01 UTC/, lang);
    assert.doesNotMatch(afterUpdate, /@first/, lang);
    assert.equal(afterUpdate, buildLiveAnswer({
      resets: [current, previous],
      stats: { latest: current, total: 2 },
      generatedAt: afterNextReset.toISOString(),
    }, lang));
  }
});

test("the organization entity never claims the tracked account", () => {
  const graph = buildJsonLd(sampleData(), "en")["@graph"];
  const org = graph.find((node) => node["@type"] === "Organization");
  assert.ok(org, "Organization node must exist");
  assert.ok(
    !org.sameAs.some((url) => url.includes("_mohansolo")),
    "sameAs asserts identity; the tracked account is not this site",
  );
  assert.ok(org.sameAs.includes("https://x.com/agy_resets"), "our own X account");
  assert.ok(org.sameAs.includes("https://t.me/antigravity_resets_alert"));
});

test("missing originals never turn generated summaries into author text", () => {
  const data = sampleData();
  for (const quoteText of [undefined, "", " \n "]) {
    data.resets[0].quoteText = quoteText;
    for (const lang of LANG_CODES) {
      const surfaces = [
        renderAnnouncementsHtml(data.resets, lang),
        buildAnnouncementsMarkdown(data.resets, lang),
        buildLiveAnswer(data, lang),
      ];
      for (const rendered of surfaces) {
        for (const summary of Object.values(data.resets[0].summary)) {
          assert.ok(!rendered.includes(summary), `${lang}: ${quoteText}`);
        }
      }
      assert.ok(surfaces[0].includes(data.resets[0].url), lang);
      assert.ok(surfaces[1].includes(data.resets[0].url), lang);
    }
  }
});

test("five localized policy FAQs share visible answers, citations and JSON-LD without changing the live answer", async () => {
  const { COPY, RESET_POLICY_SOURCES } = await import("../public/assets/i18n.js");
  const { buildFaqEntries } = await import("../src/seo-jsonld.mjs");
  const tokens = {
    en: [/expiry rules have not been announced/, /Thursday remains scheduled/],
    "zh-CN": [/失效规则尚未公布/, /周四仍按原计划刷新/],
    "zh-TW": [/失效規則尚未公布/, /週四仍按原計畫更新/],
    ja: [/有効期限のルールは未発表/, /木曜の予定は維持/],
    ko: [/만료 규칙은 발표되지 않았습니다/, /목요일 일정은 유지/],
  };
  for (const lang of LANG_CODES) {
    const data = sampleData();
    const entries = buildFaqEntries(data, lang);
    const html = renderFaqHtml(entries);
    const schema = buildJsonLd(data, lang, entries)["@graph"];
    const faq = schema.find((node) => node["@type"] === "FAQPage");
    const dataset = schema.find((node) => node["@type"] === "Dataset");
    assert.equal(entries[0].a, buildLiveAnswer(data, lang), lang);
    assert.equal(dataset.dateModified, data.stats.latest.timestamp.replace("Z", ".000Z"), lang);
    assert.match(entries[1].a, tokens[lang][0], lang);
    assert.match(entries[2].a, tokens[lang][1], lang);
    assert.equal(entries[1].sources[0].url, RESET_POLICY_SOURCES.banked, lang);
    assert.deepEqual(entries[2].sources.map(({ url }) => url), [RESET_POLICY_SOURCES.dec24, RESET_POLICY_SOURCES.dec28], lang);
    assert.match(COPY[lang].typeBankedTip, /not been announced|尚未公布|未発表|발표되지 않았습니다/, lang);
    assert.match(COPY[lang].legendBankedTip, /not been announced|尚未公布|未発表|발표되지 않았습니다/, lang);
    for (const [index, item] of entries.entries()) {
      assert.ok(html.includes(escapeHtml(item.q)), lang);
      assert.ok(html.includes(escapeHtml(item.a)), lang);
      assert.equal(faq.mainEntity[index].acceptedAnswer.text, item.a, lang);
      for (const source of item.sources || []) {
        assert.ok(html.includes(`href="${source.url}"`), lang);
      }
    }
    assert.equal((html.match(/class="faq-body" inert/g) || []).length, entries.length - 1, lang);
  }
});
