import { COPY, MONTHS_SHORT } from "./i18n.js";

const ANSWERS = {
  en: {
    noResetYet: "No official Antigravity reset has been announced yet.",
    archive: (total, since) => since ? `${total} resets tracked since ${since}.` : `${total} verified resets tracked.`,
    liveAnswer: ({ sameDay, author, when, exact, archive, asOf }) =>
      sameDay
        ? `Yes. Antigravity reset today (UTC): ${author} announced an official reset at ${exact} (${when}). ${archive} Status as of ${asOf}.`
        : `No reset today (UTC) yet. The last official Antigravity reset was ${exact} (${when}), announced by ${author}. ${archive} Status as of ${asOf}.`,
  },
  "zh-CN": {
    noResetYet: "目前还没有官方 Antigravity 重置公告。",
    archive: (total, since) => since ? `自 ${since} 起共记录 ${total} 次重置。` : `已核实并记录 ${total} 次重置。`,
    liveAnswer: ({ sameDay, author, when, exact, archive, asOf }) =>
      sameDay
        ? `是的。今天（UTC）Antigravity 已重置：${author} 于 ${exact}（${when}）发布了官方重置公告。${archive}数据截至 ${asOf}。`
        : `今天（UTC）尚未重置。最近一次官方重置是 ${exact}（${when}），由 ${author} 公布。${archive}数据截至 ${asOf}。`,
  },
  "zh-TW": {
    noResetYet: "目前還沒有官方 Antigravity 重置公告。",
    archive: (total, since) => since ? `自 ${since} 起共記錄 ${total} 次重置。` : `已核實並記錄 ${total} 次重置。`,
    liveAnswer: ({ sameDay, author, when, exact, archive, asOf }) =>
      sameDay
        ? `是的。今天（UTC）Antigravity 已重置：${author} 於 ${exact}（${when}）發布了官方重置公告。${archive}資料截至 ${asOf}。`
        : `今天（UTC）尚未重置。最近一次官方重置是 ${exact}（${when}），由 ${author} 公布。${archive}資料截至 ${asOf}。`,
  },
  ja: {
    noResetYet: "公式の Antigravity リセットはまだ発表されていません。",
    archive: (total, since) => since ? `${since} 以降 ${total} 件を記録しています。` : `確認済みのリセットを ${total} 件記録しています。`,
    liveAnswer: ({ sameDay, author, when, exact, archive, asOf }) =>
      sameDay
        ? `はい。本日（UTC）Antigravity はリセットされました。${author} が ${exact}（${when}）に公式リセットを発表しました。${archive}データ基準時刻: ${asOf}。`
        : `本日（UTC）はまだリセットされていません。最後の公式リセットは ${exact}（${when}）、${author} による発表です。${archive}データ基準時刻: ${asOf}。`,
  },
  ko: {
    noResetYet: "아직 공식 Antigravity 리셋 발표가 없습니다.",
    archive: (total, since) => since ? `${since} 이후 총 ${total}건을 기록했습니다.` : `확인된 리셋을 총 ${total}건 기록했습니다.`,
    liveAnswer: ({ sameDay, author, when, exact, archive, asOf }) =>
      sameDay
        ? `네. 오늘(UTC) Antigravity 가 리셋되었습니다. ${author} 님이 ${exact}(${when})에 공식 리셋을 발표했습니다. ${archive} 데이터 기준 시각: ${asOf}.`
        : `오늘(UTC)은 아직 리셋되지 않았습니다. 마지막 공식 리셋은 ${exact}(${when})에 ${author} 님이 발표했습니다. ${archive} 데이터 기준 시각: ${asOf}.`,
  },
};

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

// Both the initial document and status polling answer "today" in UTC.
export function buildResetAnswer({ latest, oldest, total }, lang, now = new Date()) {
  const answer = ANSWERS[lang] || ANSWERS.en;
  if (!latest) return answer.noResetYet;

  const asOf = now.toISOString().replace(/\.\d{3}Z$/, "Z");
  const sameDay = new Date(latest.timestamp).toISOString().slice(0, 10) === asOf.slice(0, 10);
  return answer.liveAnswer({
    sameDay,
    author: latest.authorName ? `${latest.authorName} (${latest.authorHandle})` : latest.authorHandle,
    when: formatRelative(latest.timestamp, lang, now.getTime()),
    exact: formatExact(latest.timestamp, lang),
    archive: answer.archive(total, oldest ? formatExact(oldest, lang) : ""),
    asOf,
  });
}
