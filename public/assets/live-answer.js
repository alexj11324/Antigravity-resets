import { COPY, MONTHS_SHORT } from "./i18n.js";

// Public archive evidence only: a rendered response is not a new check of X or
// a statement about an individual's account. Keep these strings shared by SSR,
// hydration, FAQ/JSON-LD and Markdown.
const ANSWERS = {
  en: {
    confirmed: date => `Yes. A regular Antigravity reset is confirmed in the public archive for ${date}.`,
    none: date => `No confirmed public Antigravity reset is recorded for ${date} in this archive yet.`,
    uncertain: date => `This archive snapshot does not establish whether a regular Antigravity reset occurred on ${date}.`,
    latest: ({type, exact, author, models}) => `Latest recorded reset: ${type}, ${exact}; announced by ${author}. Affected models: ${models}.`,
    noLatest: "No latest confirmed reset is recorded.",
    invalid: "The latest record has an unavailable or future timestamp.",
    unknown: "not specified",
    snapshot: time => `Archive response generated ${time}; announcements and push updates may be delayed.`,
    snapshotUnknown: "Archive response time is unavailable; announcements and push updates may be delayed.",
    next: "Next reset time is not confirmed by this archive. See any announced plan in the upcoming notice; past intervals are not a forecast.",
  },
  "zh-CN": {
    confirmed: date => `是的。公开档案已确认 ${date} 的一次 Antigravity 常规重置。`,
    none: date => `截至本档案的记录，${date} 尚无已确认的公开 Antigravity 重置。`,
    uncertain: date => `这份档案快照不能确定 ${date} 是否发生了 Antigravity 常规重置。`,
    latest: ({type, exact, author, models}) => `最新重置记录：${type}，${exact}；公告发布者：${author}。受影响模型：${models}。`,
    noLatest: "档案暂无最新已确认重置记录。",
    invalid: "最新记录的时间无效或在未来。",
    unknown: "未说明",
    snapshot: time => `档案响应生成于 ${time}；公告和推送更新可能有延迟。`,
    snapshotUnknown: "档案响应时间未知；公告和推送更新可能有延迟。",
    next: "档案无法确认下次重置的具体时间。若有官方已宣布的计划，请查看上方提示；过去的间隔不能预测下一次。",
  },
  "zh-TW": {
    confirmed: date => `是的。公開檔案已確認 ${date} 的一次 Antigravity 一般重置。`,
    none: date => `截至本檔案的紀錄，${date} 尚無已確認的公開 Antigravity 重置。`,
    uncertain: date => `這份檔案快照無法確定 ${date} 是否發生了 Antigravity 一般重置。`,
    latest: ({type, exact, author, models}) => `最新重置紀錄：${type}，${exact}；公告發布者：${author}。受影響模型：${models}。`,
    noLatest: "檔案目前無最新已確認重置紀錄。",
    invalid: "最新紀錄的時間無效或在未來。",
    unknown: "未說明",
    snapshot: time => `檔案回應產生於 ${time}；公告及推播更新可能有延遲。`,
    snapshotUnknown: "檔案回應時間未知；公告及推播更新可能有延遲。",
    next: "檔案無法確認下次重置的確切時間。若有官方已宣布的計畫，請查看上方提示；過去的間隔不能預測下一次。",
  },
  ja: {
    confirmed: date => `はい。${date} の Antigravity 通常リセットが公開記録で確認されています。`,
    none: date => `${date} の Antigravity リセットは、この公開記録ではまだ確認されていません。`,
    uncertain: date => `この記録のスナップショットでは ${date} に Antigravity の通常リセットがあったか確認できません。`,
    latest: ({type, exact, author, models}) => `最新の記録：${type}、${exact}。発表者：${author}。対象モデル：${models}。`,
    noLatest: "確認済みの最新リセットは記録されていません。",
    invalid: "最新記録の時刻が無効、または未来の時刻です。",
    unknown: "記載なし",
    snapshot: time => `記録の応答生成時刻：${time}。告知やプッシュ更新には遅延が生じることがあります。`,
    snapshotUnknown: "記録の応答生成時刻は不明です。告知やプッシュ更新には遅延が生じることがあります。",
    next: "次のリセット時刻は記録から確認できません。公式の予定があれば上部の告知を確認してください。過去の間隔は予測ではありません。",
  },
  ko: {
    confirmed: date => `네. ${date} Antigravity 일반 리셋이 공개 기록에서 확인되었습니다.`,
    none: date => `${date} Antigravity 리셋은 이 공개 기록에서 아직 확인되지 않았습니다.`,
    uncertain: date => `이 기록의 스냅샷으로는 ${date} Antigravity 일반 리셋 여부를 확인할 수 없습니다.`,
    latest: ({type, exact, author, models}) => `최신 기록: ${type}, ${exact}. 발표자: ${author}. 대상 모델: ${models}.`,
    noLatest: "확인된 최신 리셋 기록이 없습니다.",
    invalid: "최신 기록의 시각이 잘못되었거나 미래 시각입니다.",
    unknown: "명시되지 않음",
    snapshot: time => `기록 응답 생성 시각: ${time}. 공지 및 푸시 갱신은 지연될 수 있습니다.`,
    snapshotUnknown: "기록 응답 생성 시각을 알 수 없습니다. 공지 및 푸시 갱신은 지연될 수 있습니다.",
    next: "다음 리셋 시각은 기록으로 확인할 수 없습니다. 공식 일정이 있으면 상단 안내를 확인하세요. 과거 간격은 예측이 아닙니다.",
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
  const date = `${day} (UTC)`;
  const snapshotMs = timestampMillis(snapshotAt);
  const snapshotValid = Number.isFinite(snapshotMs) && snapshotMs <= reference;
  const snapshotToday = snapshotValid && new Date(snapshotMs).toISOString().slice(0, 10) === day;
  const valid = validResetTimestamp(latest, reference, snapshotAt);
  const sameDay = valid && new Date(latest.timestamp).toISOString().slice(0, 10) === day;
  const regular = latest?.type === "regular";
  let status = answer.uncertain(date);
  if (regular && sameDay) status = answer.confirmed(date);
  else if (snapshotToday && (!latest || (regular && valid))) status = answer.none(date);

  const name = typeof latest?.authorName === "string" ? latest.authorName.trim() : "";
  const handle = typeof latest?.authorHandle === "string" ? latest.authorHandle.trim() : "";
  const author = [name, handle && (name ? `(${handle})` : handle)].filter(Boolean).join(" ") || answer.unknown;
  const models = Array.isArray(latest?.models) ? latest.models.filter(model => typeof model === "string" && model.trim()).map(model => model.trim()).join(", ") : "";
  const details = !latest ? answer.noLatest : !valid ? answer.invalid : answer.latest({
    type: copy[resetTypeKey(latest)],
    exact: formatExact(latest.timestamp, lang),
    author,
    models: models || answer.unknown,
  });
  const freshness = snapshotValid ? answer.snapshot(new Date(snapshotMs).toISOString().replace(/\.\d{3}Z$/, "Z")) : answer.snapshotUnknown;
  return [status, details, answer.next, freshness].join(" ");
}
