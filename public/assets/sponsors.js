// Single source of truth for active sponsors on Antigravity Resets.
// Shared by both the Cloudflare Worker (SSR + /sponsor/:slug redirect + click stats)
// and the browser (client hydration + placement refinement).

export const MAX_SPONSOR_SLOTS = 4;

export const SPONSOR_PLACEMENTS = Object.freeze([
  "inline",
  "inline_desktop",
  "inline_mobile",
  "rail_left",
  "rail_right",
]);

const VALID_PLACEMENTS = new Set(SPONSOR_PLACEMENTS);
const VALID_LOCALES = new Set(["en", "zh-CN", "zh-TW", "ja", "ko"]);

/**
 * Active sponsor cards.
 * - Even indices (0, 2) appear in the desktop left rail.
 * - Odd indices (1, 3) appear in the desktop right rail (below "Advertise here" while < 4 slots).
 * - All active sponsors rotate fairly in the inline spotlight slot below the stat cards.
 *
 * Add, reorder, or remove entries here; every surface updates automatically.
 */
export const SPONSORS = Object.freeze([
  Object.freeze({
    slug: "solem",
    name: "Solem",
    url: "https://getsolem.com/",
    logoUrl: "/assets/sponsor-solem.webp",
    tagline: Object.freeze({
      en: "Quiet iPhone & iPad focus timer with living ambient themes and 15 offline soundscapes.",
      "zh-CN": "静谧的 iPhone 与 iPad 专注计时器，内置动态光影主题与 15 首离线声景。",
      "zh-TW": "靜謐的 iPhone 與 iPad 專注計時器，內建動態光影主題與 15 首離線聲景。",
      ja: "動く光テーマと 15 種のオフライン環境音を備えた iPhone・iPad 向け集中タイマー。",
      ko: "라이브 앰비언트 테마와 15가지 오프라인 사운드스케이프를 갖춘 iPhone·iPad 집중 타이머.",
    }),
  }),
  Object.freeze({
    slug: "readerpod",
    name: "ReaderPod",
    url: "https://getreaderpod.app/",
    logoUrl: "/assets/sponsor-readerpod.webp",
    tagline: Object.freeze({
      en: "Read-it-later app for iPhone & iPad with AI narration, bilingual translation, and offline library.",
      "zh-CN": "为 iPhone 与 iPad 打造的稍后阅读应用，支持语音朗读、双语对照翻译与离线收藏。",
      "zh-TW": "為 iPhone 與 iPad 打造的稍後閱讀應用，支援語音朗讀、雙語對照翻譯與離線收藏。",
      ja: "音声読み上げ・対訳表示・オフライン保存に対応した iPhone・iPad 向けあとで読むアプリ。",
      ko: "음성 낭독, 병렬 번역, 오프라인 보관을 지원하는 iPhone·iPad용 나중에 읽기 앱.",
    }),
  }),
]);

const SPONSORS_BY_SLUG = new Map(SPONSORS.map((item) => [item.slug, item]));

export function getSponsorBySlug(slug) {
  if (typeof slug !== "string") return null;
  return SPONSORS_BY_SLUG.get(slug.trim().toLowerCase()) || null;
}

export function normalizePlacement(placement) {
  if (typeof placement !== "string") return "unknown";
  const normalized = placement.trim().toLowerCase();
  return VALID_PLACEMENTS.has(normalized) ? normalized : "unknown";
}

export function normalizeSponsorLocale(locale) {
  if (typeof locale !== "string") return "en";
  const trimmed = locale.trim();
  return VALID_LOCALES.has(trimmed) ? trimmed : "en";
}

export function sponsorTagline(sponsor, locale = "en") {
  if (!sponsor?.tagline) return "";
  return sponsor.tagline[locale] || sponsor.tagline.en || "";
}

/**
 * First-party redirect path used on sponsor anchor tags so clicks are routed
 * consistently with UTM attribution and cookieless aggregate counting.
 */
export function sponsorHref(sponsor, { placement = "inline", locale = "en" } = {}) {
  const safePlacement = normalizePlacement(placement);
  const safeLocale = normalizeSponsorLocale(locale);
  const params = new URLSearchParams();
  if (safePlacement !== "unknown") params.set("placement", safePlacement);
  params.set("locale", safeLocale);
  return `/sponsor/${encodeURIComponent(sponsor.slug)}?${params.toString()}`;
}

/**
 * Build the validated HTTPS destination URL with standard UTM parameters.
 * Preserves any UTM parameters already present on the sponsor's configured URL.
 */
export function buildSponsorRedirectUrl(sponsor, { placement = "unknown", locale = "en" } = {}) {
  let target;
  try {
    target = new URL(String(sponsor?.url || ""));
  } catch {
    return "";
  }
  if (target.protocol !== "https:") return "";

  const safePlacement = normalizePlacement(placement);
  const safeLocale = normalizeSponsorLocale(locale);

  if (!target.searchParams.has("utm_source")) {
    target.searchParams.set("utm_source", "antigravity-resets");
  }
  if (!target.searchParams.has("utm_medium")) {
    target.searchParams.set("utm_medium", "sponsorship");
  }
  if (!target.searchParams.has("utm_campaign")) {
    target.searchParams.set("utm_campaign", "sponsor_card");
  }
  if (!target.searchParams.has("utm_content")) {
    target.searchParams.set("utm_content", safePlacement);
  }
  if (!target.searchParams.has("utm_term")) {
    target.searchParams.set("utm_term", safeLocale);
  }
  return target.toString();
}

export function splitSponsorsForRails(sponsors = SPONSORS) {
  const list = Array.isArray(sponsors) ? sponsors : [];
  return {
    left: list.filter((_, idx) => idx % 2 === 0),
    right: list.filter((_, idx) => idx % 2 === 1),
    hasOpenSlot: list.length < MAX_SPONSOR_SLOTS,
  };
}
