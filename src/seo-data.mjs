// Shared SEO data layer: constants, escaping, locale helpers, and one
// deduplicated data fetch for every server-rendered surface (HTML, Markdown,
// llms.txt, sitemap).

import { computeStats } from "./seed-data.mjs";
import { listResets } from "./store.mjs";
import { COPY, LANGUAGES, LANG_PATHS } from "../public/assets/i18n.js";

export const SITE_ORIGIN = "https://antigravity-resets.com";
export const SITE_NAME = "Antigravity Resets";

// Single source of truth lives in public/assets/i18n.js so the Worker and the
// browser bundle can never drift apart.
export { LANG_PATHS };
export { formatExact, formatRelative } from "../public/assets/live-answer.js";

export const LANG_CODES = Object.freeze(LANGUAGES.map((entry) => entry.code));

export const LANG_LABEL = Object.freeze(
  Object.fromEntries(LANGUAGES.map((entry) => [entry.code, entry.label])),
);

const PATH_TO_LANG = new Map(
  Object.entries(LANG_PATHS).map(([code, path]) => [path.replace(/\/$/, ""), code]),
);

/**
 * Map a request pathname to a supported locale.
 * Both the English root ("/") and a bare path normalize to the same key.
 * @param {string} pathname
 * @returns {string|null} locale code, or null when the path is not a home page
 */
export function langFromPath(pathname) {
  return PATH_TO_LANG.get(pathname.replace(/\/+$/, "")) ?? null;
}

/**
 * @param {string} lang
 * @returns {typeof COPY[string]}
 */
export function copyFor(lang) {
  return COPY[lang] || COPY.en;
}

/**
 * @param {string} lang
 * @returns {string} canonical URL for a locale home page
 */
export function langUrl(lang) {
  return `${SITE_ORIGIN}${LANG_PATHS[lang] || "/"}`;
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Only absolute https URLs may become an href or a Markdown link target.
 * `escapeHtml` stops attribute breakout but says nothing about the scheme.
 * @param {unknown} value
 * @returns {string} the normalized URL, or "" when it is not safe
 */
export function safeHttpsUrl(value) {
  try {
    const url = new URL(String(value ?? ""));
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

/** Strip characters that would break inline `<script>` JSON embedding. */
export function jsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Return source post text in its original language, without generated summaries.
 * @param {{quoteText?: string}} item
 */
export function originalPostText(item) {
  return typeof item?.quoteText === "string" && item.quoteText.trim() ? item.quoteText : "";
}

/**
 * One database read shared by every SEO surface.
 * Falls back to seed data when D1 is not bound (local preview / tests).
 * @param {object} env
 */
export async function loadSeoData(env) {
  // Only the reset list is needed: every SEO surface derives stats from it, and
  // the online counter / upcoming-reset banner stay client-side.
  const resets = await listResets(env?.DB);
  return {
    resets,
    stats: computeStats(resets),
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Public search and Open Graph copy per locale, with a consistent site name.
 * @param {string} lang
 */
export function pageMeta(lang) {
  const meta = {
    en: {
      title: "Antigravity Resets — Live Quota Reset Tracker & History",
      description:
        "Did Antigravity reset today? Check the latest official quota reset, original announcements and history, or get free reset alerts.",
    },
    "zh-CN": {
      title: "Antigravity Resets — 额度重置追踪、历史与提醒",
      description:
        "今天 Antigravity 重置了吗？实时追踪 @_mohansolo 与 @antigravity 发布的 Google Antigravity 官方配额重置公告，提供完整历史、提醒与免费 JSON API。",
    },
    "zh-TW": {
      title: "Antigravity Resets — 額度重置追蹤、歷史與提醒",
      description:
        "今天 Antigravity 重置了嗎？即時追蹤 @_mohansolo 與 @antigravity 發布的 Google Antigravity 官方配額重置公告，提供完整歷史、提醒與免費 JSON API。",
    },
    ja: {
      title: "Antigravity Resets — クォータリセットの追跡・履歴・通知",
      description:
        "今日 Antigravity はリセットされた？@_mohansolo と @antigravity が発表する Google Antigravity の公式クォータリセットをリアルタイムで追跡。履歴、通知、無料 JSON API を提供します。",
    },
    ko: {
      title: "Antigravity Resets — 할당량 리셋 추적, 기록 및 알림",
      description:
        "오늘 Antigravity 가 리셋되었나요? @_mohansolo 와 @antigravity 가 발표하는 Google Antigravity 공식 할당량 리셋을 실시간으로 추적합니다. 전체 기록, 알림, 무료 JSON API 제공.",
    },
  };
  return meta[lang] || meta.en;
}
