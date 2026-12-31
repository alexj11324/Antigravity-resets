// Shared SEO data layer: constants, escaping, locale helpers, and one
// deduplicated data fetch for every server-rendered surface (HTML, Markdown,
// llms.txt, sitemap).

import { computeStats, computeRegularHistoryStats, validatedRegularEventTimes } from "./seed-data.mjs";
import { memoizedForecast } from "./reset-forecast.mjs";
import { listResets } from "./store.mjs";
import { COPY, LANGUAGES, LANG_PATHS } from "../public/assets/i18n.js";

export const SITE_ORIGIN = "https://antigravity-resets.com";
export const SITE_NAME = "Antigravity Resets";

// Single source of truth lives in public/assets/i18n.js so the Worker and the
// browser bundle can never drift apart.
export { LANG_PATHS };
export { formatExact, formatRelative, safeHttpsUrl } from "../public/assets/live-answer.js";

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
  const generatedAt = new Date().toISOString();
  return {
    resets,
    stats: computeStats(resets),
    regularHistoryStats: computeRegularHistoryStats(resets, generatedAt),
    generatedAt,
    // Only home/history HTML and Markdown access the fit; sitemap/API/MCP do not.
    get resetForecast() { return memoizedForecast(validatedRegularEventTimes(resets, generatedAt), generatedAt); },
  };
}

/**
 * Public search and Open Graph copy per locale, with a consistent site name.
 * @param {string} lang
 */
export function pageMeta(lang) {
  const meta = {
    en: {
      title: "Antigravity Reset Today? Quota Tracker & History",
      description:
        "Check today's confirmed public Antigravity quota reset in UTC, affected models, original announcements, reset history and free alerts.",
    },
    "zh-CN": {
      title: "Antigravity 今天重置了吗？额度重置追踪与历史",
      description:
        "查看 UTC 今日已确认的 Antigravity 公开配额重置、受影响模型、公告原帖、历史及免费提醒。",
    },
    "zh-TW": {
      title: "Antigravity 今天重置了嗎？額度重置追蹤與歷史",
      description:
        "查看 UTC 今日已確認的 Antigravity 公開配額重置、受影響模型、公告原始貼文、歷史及免費提醒。",
    },
    ja: {
      title: "Antigravity は今日リセットされた？クォータ追跡・履歴",
      description:
        "UTC 本日の確認済み Antigravity クォータリセット、対象モデル、公式告知、履歴と無料通知を確認できます。",
    },
    ko: {
      title: "오늘 Antigravity가 리셋됐나요? 할당량 리셋 추적 및 기록",
      description:
        "UTC 오늘 확인된 공개 Antigravity 할당량 리셋, 대상 모델, 원문 공지, 기록과 무료 알림을 확인하세요.",
    },
  };
  return meta[lang] || meta.en;
}
