import { COPY, MONTHS_SHORT } from "./i18n.js";

// Public archive evidence only: a rendered response is not a new check of X or
// a statement about an individual's account. Keep these strings shared by SSR,
// hydration, FAQ/JSON-LD and Markdown.
const ANSWERS = {
  en: {
    confirmed: date => `Official reset confirmed for ${date}.`,
    none: date => `No new official reset recorded for ${date}.`,
    uncertain: date => `Regular reset status for ${date} is unconfirmed.`,
    latest: ({type, exact, models}) => `Latest: ${exact}${type ? ` · ${type}` : ""} · ${models}.`,
    noLatest: "No confirmed reset recorded yet.",
    invalid: "Latest reset time unavailable.",
    unknown: "Models not specified",
    separator: ", ",
  },
  "zh-CN": {
    confirmed: date => `${date}已确认官方重置。`,
    none: date => `${date}暂无新的官方重置记录。`,
    uncertain: date => `${date}常规重置状态暂未确认。`,
    latest: ({type, exact, models}) => `最近一次：${exact}${type ? ` · ${type}` : ""} · ${models}。`,
    noLatest: "暂无已确认的重置记录。",
    invalid: "最近一次重置时间暂不明确。",
    unknown: "模型未说明",
    separator: "、",
  },
  "zh-TW": {
    confirmed: date => `${date}已確認官方重置。`,
    none: date => `${date}暫無新的官方重置紀錄。`,
    uncertain: date => `${date}一般重置狀態暫未確認。`,
    latest: ({type, exact, models}) => `最近一次：${exact}${type ? ` · ${type}` : ""} · ${models}。`,
    noLatest: "暫無已確認的重置紀錄。",
    invalid: "最近一次重置時間暫不明確。",
    unknown: "模型未說明",
    separator: "、",
  },
  ja: {
    confirmed: date => `${date}の公式リセットを確認しました。`,
    none: date => `${date}の新しい公式リセットはまだ確認されていません。`,
    uncertain: date => `${date}の通常リセットは未確認です。`,
    latest: ({type, exact, models}) => `最新：${exact}${type ? ` · ${type}` : ""} · ${models}。`,
    noLatest: "確認済みリセットはまだありません。",
    invalid: "最新リセットの時刻は不明です。",
    unknown: "対象モデル不明",
    separator: "、",
  },
  ko: {
    confirmed: date => `${date} 공식 리셋이 확인되었습니다.`,
    none: date => `${date} 새로운 공식 리셋 기록이 아직 없습니다.`,
    uncertain: date => `${date} 일반 리셋 여부는 확인되지 않았습니다.`,
    latest: ({type, exact, models}) => `최신: ${exact}${type ? ` · ${type}` : ""} · ${models}.`,
    noLatest: "아직 확인된 리셋 기록이 없습니다.",
    invalid: "최신 리셋 시각을 확인할 수 없습니다.",
    unknown: "모델 미공개",
    separator: ", ",
  },
};

// Shared with SSR and the browser; never turn an untrusted URL into a link.
export function safeHttpsUrl(value) {
  try {
    const url = new URL(String(value ?? ""));
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

export function resetTypeKey(latest) {
  return latest?.type === "regular" ? "typeRegular" : latest?.type === "banked" ? "typeBanked" : "typeUnknown";
}

function timestampMillis(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return NaN;
  return new Date(value).getTime();
}

export function validResetTimestamp(latest, now = Date.now(), snapshotAt) {
  const time = timestampMillis(latest?.timestamp);
  const snapshot = timestampMillis(snapshotAt);
  return Number.isFinite(time) && time <= now && (!Number.isFinite(snapshot) || time <= snapshot);
}

/**
 * Human-readable absolute timestamp, localized per language.
 * en: "Nov 26, 2026, 07:19 UTC" · zh: "2026年11月26日 07:19 UTC"
 * ja: "2026年11月26日 07:19 UTC" · ko: "2026년 11월 26일 07:19 UTC"
 * @param {string} isoTimestamp
 * @param {string} lang
 */
export function formatExact(isoTimestamp, lang) {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "";
  const months = MONTHS_SHORT[lang] || MONTHS_SHORT.en;
  const month = months[date.getUTCMonth()];
  const day = date.getUTCDate();
  const year = date.getUTCFullYear();
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  const clock = `${hh}:${mm} UTC`;

  if (lang === "en") return `${month} ${day}, ${year}, ${clock}`;
  if (lang === "ko") return `${year}년 ${month} ${day}일 ${clock}`;
  // zh-CN, zh-TW and ja share the same order; MONTHS_SHORT already ends in 月.
  return `${year}年${month}${day}日 ${clock}`;
}

/**
 * Localized relative age, e.g. "13 hours ago" / "13 小时前".
 * @param {string} isoTimestamp
 * @param {string} lang
 */
export function formatRelative(isoTimestamp, lang, now = Date.now()) {
  const copy = COPY[lang] || COPY.en;
  const diffMs = now - new Date(isoTimestamp).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return copy.relative?.justNow || "just now";
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return copy.relative?.justNow || "just now";
  if (minutes < 60) return copy.relative?.minute?.(minutes) || `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return copy.relative?.hour?.(hours) || `${hours} hours ago`;
  return copy.relative?.day?.(Math.floor(hours / 24)) || `${Math.floor(hours / 24)} days ago`;
}

// Evaluate the UTC day against the actual archive response timestamp. When a
// cached response crosses midnight, it cannot confirm absence on the new day.
export function buildResetAnswer({ latest, snapshotAt }, lang, now = new Date()) {
  const answer = ANSWERS[lang] || ANSWERS.en;
  const copy = COPY[lang] || COPY.en;
  const reference = now instanceof Date && Number.isFinite(now.getTime()) ? now.getTime() : Date.now();
  const day = new Date(reference).toISOString().slice(0, 10);
  const date = formatExact(new Date(reference).toISOString(), lang).replace(/,? \d{2}:\d{2} UTC$/, "") + (["zh-CN", "zh-TW", "ja"].includes(lang) ? "（UTC）" : " (UTC)");
  const snapshotMs = timestampMillis(snapshotAt);
  const snapshotValid = Number.isFinite(snapshotMs) && snapshotMs <= reference;
  const snapshotToday = snapshotValid && new Date(snapshotMs).toISOString().slice(0, 10) === day;
  const valid = validResetTimestamp(latest, reference, snapshotAt);
  const sameDay = valid && new Date(latest.timestamp).toISOString().slice(0, 10) === day;
  const regular = latest?.type === "regular";
  let status = answer.uncertain(date);
  if (regular && sameDay) status = answer.confirmed(date);
  else if (snapshotToday && (!latest || (regular && valid))) status = answer.none(date);

  const models = Array.isArray(latest?.models) ? latest.models.filter(model => typeof model === "string" && model.trim()).map(model => model.trim()).join(answer.separator) : "";
  const details = !latest ? answer.noLatest : !valid ? answer.invalid : answer.latest({
    type: latest.type === "regular" ? "" : copy[resetTypeKey(latest)],
    exact: formatExact(latest.timestamp, lang),
    models: models || answer.unknown,
  });
  // The snapshot time remains part of the evidence logic, not user-facing prose.
  // The original announcement link and full author/provenance remain separate.
  return [status, details].join(" ");
}
