// Machine-readable surfaces: Markdown mirrors, llms.txt, sitemap, robots.
// These exist so LLM crawlers and agents can read the tracker without executing
// JavaScript.

import {
  copyFor,
  formatExact,
  formatRelative,
  LANG_CODES,
  LANG_LABEL,
  langUrl,
  loadSeoData,
  originalPostText,
  pageMeta,
  safeHttpsUrl,
  SITE_ORIGIN,
  SITE_NAME,
} from "./seo-data.mjs";
import { renderResetForecastMarkdown } from "./reset-forecast-view.mjs";
import { HISTORY_COPY_MODIFIED, renderRegularHistoryMarkdown } from "./regular-history-view.mjs";
import { resetTypeKey, validResetTimestamp } from "../public/assets/live-answer.js";
import { buildFaqEntries, buildLiveAnswer } from "./seo-jsonld.mjs";
import { GUIDE_MODIFIED, GUIDE_PATH } from "./guide.mjs";
import { HOME_COPY_MODIFIED, RESET_POLICY_SOURCES } from "../public/assets/i18n.js";
import { HISTORY_PATH } from "./history.mjs";

function mdPath(lang) {
  return lang === "en" ? "/index.md" : `/${lang}.md`;
}

function mdUrl(lang) {
  return `${SITE_ORIGIN}${mdPath(lang)}`;
}

/** Preserve full post text while keeping each line inside the Markdown quote. */
function mdQuote(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/([\\`*_[\]{}()#+.!|~-])/g, "\\$1")
    .split(/\r\n?|\n/)
    .map((line) => `> ${line}`)
    .join("\n");
}

/** Markdown link line, or an empty string when the URL is not safe. */
function mdLink(label, url) {
  const href = safeHttpsUrl(url);
  return href ? `[${label}](${href})` : "";
}


/**
 * Markdown for the announcement log. Pure so it can be unit-tested without D1.
 * @param {Array<object>} resets
 * @param {string} lang
 */
export function buildAnnouncementsMarkdown(resets, lang) {
  const copy = copyFor(lang);
  return resets
    .map((item) =>
      [
        `### \`${item.timestamp}\` · ${
          item.type === "banked"
            ? copy.typeBanked || "Banked reset"
            : copy.typeRegular || "Regular reset"
        }`,
        "",
        originalPostText(item) ? mdQuote(originalPostText(item)) : "",
        "",
        mdLink(copy.viewOnX || "View on X", item.url),
        "",
      ].join("\n"),
    )
    .join("\n");
}

/**
 * Full plain-Markdown rendering of the tracker, mirroring the HTML page.
 * @param {object} env
 * @param {string} lang
 */
export async function renderMarkdown(env, lang) {
  const data = await loadSeoData(env);
  const meta = pageMeta(lang);
  const copy = copyFor(lang);
  const latest = data.stats.latest;
  const latestValid = validResetTimestamp(latest, new Date(data.generatedAt).getTime(), data.generatedAt);

  const langRow = LANG_CODES.map((code) =>
    code === lang ? `**${LANG_LABEL[code]}**` : `[${LANG_LABEL[code]}](${mdUrl(code)})`,
  ).join(" · ");

  const latestBlock = latestValid
    ? [
        "## Latest Antigravity reset",
        "",
        `**${formatRelative(latest.timestamp, lang)}** · \`${latest.timestamp}\` · ${
          copy[resetTypeKey(latest)]
        }`,
        "",
        originalPostText(latest) ? mdQuote(originalPostText(latest)) : "",
        "",
        mdLink(copy.viewOnX || "View on X", latest.url),
        "",
        `${Number(latest.thanksCount ?? 0).toLocaleString("en-US")} people have said thanks.`,
        "",
      ].join("\n")
    : "";

  const announcements = buildAnnouncementsMarkdown(data.resets || [], lang);

  const faq = buildFaqEntries(data, lang)
    .map((item) => [`### ${item.q}\n\n${item.a}\n`, ...(item.sources || []).map(({ label, url }) => mdLink(label, url))].join("\n"))
    .join("\n");

  return [
    `# ${copy.homeHeading}`,
    "",
    buildLiveAnswer(data, lang),
    latestValid ? mdLink(copy.latestSource, latest.url) : "",
    mdLink(copy.guideLink, SITE_ORIGIN + GUIDE_PATH[lang]),
    mdLink(copy.historyLink, SITE_ORIGIN + HISTORY_PATH[lang]),
    "",
    meta.description,
    "",
    langRow,
    "",
    latestBlock,
    "## Current status",
    "",
    `- **${copy.statResets || "RESETS"}:** ${data.stats.total}`,
    `- **${copy.statAvg || "AVG. RESET INTERVAL"}:** ${data.stats.avgIntervalDays.toFixed(1)}${copy.daysSuffix || "d"}`,
    `- **${copy.statLongest || "LONGEST WAIT"}:** ${data.stats.longestWaitDays.toFixed(1)}${copy.daysSuffix || "d"}`,
    "",
    renderRegularHistoryMarkdown(data.regularHistoryStats, lang),
    "",
    renderResetForecastMarkdown(data.resetForecast, lang),
    "",
    "## Antigravity reset announcements",
    "",
    announcements || "_No verified announcements yet._",
    "",
    "## FAQ",
    "",
    faq,
    "## Public API",
    "",
    `- [Live reset status JSON](${SITE_ORIGIN}/api/v1/status)`,
    `- [Reset history JSON](${SITE_ORIGIN}/api/v1/resets)`,
    `- [RSS feed](${SITE_ORIGIN}/feed.xml)`,
    `- [Interactive API documentation](${SITE_ORIGIN}/api-docs)`,
    "",
    "## About",
    "",
    copy.footerDisclaimer || "",
    "",
    `Last generated: ${data.generatedAt}`,
    "",
  ]
    .join("\n")
    .replace(/\n{4,}/g, "\n\n\n");
}

/**
 * llms.txt following the emerging convention: title, one-line summary,
 * grouped links, and terminology.
 * @param {object} env
 */
export async function renderLlmsTxt(env) {
  const data = await loadSeoData(env);
  const latest = data.stats.latest;

  const statusLine = latest
    ? `Latest verified reset: ${formatExact(latest.timestamp, "en")} (${formatRelative(
        latest.timestamp,
        "en",
      )}), announced by ${latest.authorName} (${latest.authorHandle}). ${data.stats.total} resets tracked in total.`
    : "No verified reset announcements recorded yet.";

  return [
    `# ${SITE_NAME}`,
    "",
    "> Live Google Antigravity quota reset tracker. Monitors the X accounts that announce official resets, keeps the complete verified history, and exposes a free keyless JSON API plus an RSS feed.",
    "",
    statusLine,
    "",
    "## Live status & pages",
    "",
    `- [Homepage](${SITE_ORIGIN}/): live "Did Antigravity reset today?" status, reset calendar, announcement log, and FAQ.`,
    ...LANG_CODES.filter((code) => code !== "en").map(
      (code) =>
        `- [${LANG_LABEL[code]} (${code})](${langUrl(code)}): localized tracker and history.`,
    ),
    `- [API documentation](${SITE_ORIGIN}/api-docs): request and response reference for the public endpoints.`,
    `- [How Antigravity quota works](${SITE_ORIGIN}/guide): the 5-hour window, weekly cap, and what an official reset is.`,
    `- [Reset history](${SITE_ORIGIN}/history): every verified reset as a table with dates, accounts, and source links.`,
    `- [About](${SITE_ORIGIN}/about): who runs the tracker and how announcements are verified.`,
    `- [Privacy](${SITE_ORIGIN}/privacy): what an email subscription stores and how to remove it.`,
    "",
    "## Markdown versions (LLM friendly)",
    "",
    ...LANG_CODES.map((code) => `- [${LANG_LABEL[code]} Markdown](${mdUrl(code)})`),
    `- [Guide Markdown](${SITE_ORIGIN}/guide.md)`,
    `- [History Markdown](${SITE_ORIGIN}/history.md)`,
    ...LANG_CODES.filter((code) => code !== "en").map(
      (code) => `- [${LANG_LABEL[code]} guide Markdown](${SITE_ORIGIN}/${code}/guide.md)`,
    ),
    ...LANG_CODES.filter((code) => code !== "en").map(
      (code) => `- [${LANG_LABEL[code]} history Markdown](${SITE_ORIGIN}${HISTORY_PATH[code]}.md)`,
    ),
    "",
    "## Public API",
    "",
    `- [Live reset status JSON](${SITE_ORIGIN}/api/v1/status): latest reset timestamp, reset type, statistics, and viewer count.`,
    `- [Reset history JSON](${SITE_ORIGIN}/api/v1/resets): every verified reset with timestamps, announcing account, affected models, and source X links.`,
    `- [Badge SVG](${SITE_ORIGIN}/api/v1/badge.svg): embeddable live status badge.`,
    `- [RSS feed](${SITE_ORIGIN}/feed.xml): verified announcements as RSS 2.0.`,
    `- [OpenAPI 3.1 specification](${SITE_ORIGIN}/api/openapi.json): machine-readable description of every endpoint.`,
    `- [Remote MCP server](${SITE_ORIGIN}/mcp): Streamable HTTP Model Context Protocol endpoint with get_status and list_resets tools.`,
    "",
    "## Terminology",
    "",
    "- **Reset announcement**: A confirmed X post from an official Antigravity account (`@_mohansolo`, `@antigravity`) that grants a quota reset.",
    `- **Regular reset**: An extra reset that immediately refills affected Antigravity limits. The December 24 and 28, 2026 Gemini announcements explicitly preserved the existing weekly refresh time: [December 24](${RESET_POLICY_SOURCES.dec24}), [December 28](${RESET_POLICY_SOURCES.dec28}).`,
    `- **Banked reset**: A proposal to save a reset for later, confirmed in development on [November 23, 2026](${RESET_POLICY_SOURCES.banked}). Release date, claim process, eligibility and expiry rules have not been announced. The December regular resets did not establish launch.`,
    "- **Weekly cap**: A ceiling layered above the automatic 5-hour rolling window that pauses routine refreshes once exhausted.",
    "",
    "## Notes",
    "",
    "- Independent community tracker. Not affiliated with Google DeepMind or Google Antigravity.",
    "- All data is derived from public X announcements; no user account access is involved.",
    "",
  ].join("\n");
}

/**
 * @param {object} env
 */
export async function renderSitemap(env) {
  const data = await loadSeoData(env);
  // The home cluster really does change when a reset lands. The guide and the
  // API reference do not: giving them the reset date claims freshness they do
  // not have, so each carries its own last content edit.
  const latestResetDate = validResetTimestamp(data.stats.latest, new Date(data.generatedAt).getTime(), data.generatedAt)
    ? new Date(data.stats.latest.timestamp).toISOString().slice(0, 10)
    : null;
  const historyLastmod = latestResetDate && latestResetDate > HISTORY_COPY_MODIFIED ? latestResetDate : HISTORY_COPY_MODIFIED;
  const homeLastmod = latestResetDate && latestResetDate > HOME_COPY_MODIFIED ? latestResetDate : HOME_COPY_MODIFIED;
  const API_DOCS_LASTMOD = "2026-11-26";

  const alternates = LANG_CODES.map(
    (code) => `<xhtml:link rel="alternate" hreflang="${code}" href="${langUrl(code)}" />`,
  )
    .concat(`<xhtml:link rel="alternate" hreflang="x-default" href="${SITE_ORIGIN}/" />`)
    .join("\n    ");

  // The guide cluster declares the same reciprocal set in its HTML, so the
  // sitemap must carry it too or the signal is only half published.
  const guideAlternates = LANG_CODES.map(
    (code) =>
      `<xhtml:link rel="alternate" hreflang="${code}" href="${SITE_ORIGIN}${GUIDE_PATH[code]}" />`,
  )
    .concat(`<xhtml:link rel="alternate" hreflang="x-default" href="${SITE_ORIGIN}/guide" />`)
    .join("\n    ");

  const homeEntries = LANG_CODES.map((code) => {
    return [
      "  <url>",
      `    <loc>${langUrl(code)}</loc>`,
      `    ${alternates}`,
      `    <lastmod>${homeLastmod}</lastmod>`,
      "    <changefreq>hourly</changefreq>",
      `    <priority>${code === "en" ? "1.0" : "0.9"}</priority>`,
      "  </url>",
    ].join("\n");
  }).join("\n");

  const historyAlternates = LANG_CODES.map(
    (code) =>
      `<xhtml:link rel="alternate" hreflang="${code}" href="${SITE_ORIGIN}${HISTORY_PATH[code]}" />`,
  )
    .concat(`<xhtml:link rel="alternate" hreflang="x-default" href="${SITE_ORIGIN}/history" />`)
    .join("\n    ");

  const historyEntries = Object.entries(HISTORY_PATH)
    .map(
      ([code, path]) =>
        [
          "  <url>",
          `    <loc>${SITE_ORIGIN}${path}</loc>`,
          `    ${historyAlternates}`,
          `    <lastmod>${historyLastmod}</lastmod>`,
          "    <changefreq>daily</changefreq>",
          "    <priority>0.8</priority>",
          "  </url>",
        ].join("\n"),
    )
    .join("\n");

  const guideEntries = Object.entries(GUIDE_PATH)
    .map(
      ([code, path]) =>
        [
          "  <url>",
          `    <loc>${SITE_ORIGIN}${path}</loc>`,
          `    ${guideAlternates}`,
          `    <lastmod>${GUIDE_MODIFIED}</lastmod>`,
          "    <changefreq>monthly</changefreq>",
          `    <priority>0.7</priority>`,
          "  </url>",
        ].join("\n"),
    )
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    homeEntries,
    historyEntries,
    guideEntries,
    "  <url>",
    `    <loc>${SITE_ORIGIN}/api-docs</loc>`,
    `    <lastmod>${API_DOCS_LASTMOD}</lastmod>`,
    "    <changefreq>monthly</changefreq>",
    "    <priority>0.5</priority>",
    "  </url>",
    "  <url>",
    `    <loc>${SITE_ORIGIN}/about</loc>`,
    `    <lastmod>${API_DOCS_LASTMOD}</lastmod>`,
    "    <changefreq>yearly</changefreq>",
    "    <priority>0.3</priority>",
    "  </url>",
    "  <url>",
    `    <loc>${SITE_ORIGIN}/privacy</loc>`,
    `    <lastmod>${API_DOCS_LASTMOD}</lastmod>`,
    "    <changefreq>yearly</changefreq>",
    "    <priority>0.3</priority>",
    "  </url>",
    "</urlset>",
    "",
  ].join("\n");
}

/**
 * robots.txt. `User-agent: *` already permits everything, but naming the major
 * AI crawlers removes any ambiguity about whether this site welcomes them.
 */
export function renderRobots() {
  const aiAgents = [
    "OAI-SearchBot",
    "ChatGPT-User",
    "GPTBot",
    "Claude-SearchBot",
    "Claude-User",
    "ClaudeBot",
    "PerplexityBot",
    "Google-Extended",
  ];
  // Cloudflare's Content Signals policy. Every crawler this file names is
  // already allowed to read the site, so the signal states the same policy in
  // machine-readable form: citation, AI input, and training are all permitted.
  const contentSignal = "Content-Signal: search=yes, ai-input=yes, ai-train=yes";
  return [
    "# Antigravity Resets",
    `# AI and search discovery document: ${SITE_ORIGIN}/llms.txt`,
    "",
    ...aiAgents.map((agent) => `User-agent: ${agent}\n${contentSignal}\nAllow: /`),
    "",
    "User-agent: *",
    contentSignal,
    "Allow: /",
    "Disallow: /api/v1/admin/",
    "Disallow: /sponsor/",
    "",
    `Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
    "",
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

/**
 * @param {object} env
 * @param {string} lang
 */
export async function renderMarkdownResponse(env, lang) {
  const body = await renderMarkdown(env, lang);
  return new Response(body, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Language": lang,
      // Alternate representation, not a second indexable page.
      "X-Robots-Tag": "noindex",
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    },
  });
}

