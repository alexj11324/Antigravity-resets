// Presentation of the same server-computed archive snapshot in HTML and Markdown.
// No client hydration, partial archive, schedule estimation or new data fetch.
import { escapeHtml, SITE_ORIGIN } from "./seo-data.mjs";

export const HISTORY_COPY_MODIFIED = "2026-12-31";

const COPY = {
  en: {
    heading: "Confirmed regular reset statistics",
    count: n => `Last 30 days (30 × 24 hours): ${n} confirmed regular announcements.`,
    interval: (start, end) => `UTC window: after ${start}, through ${end} (inclusive).`,
    median: (days, gaps, n) => `Median interval: ${days} days across ${gaps} consecutive gaps (${n} announcements in the full archive).`,
    unavailable: n => `Median interval: unavailable (${n} announcements; fewer than two).`,
    snapshot: "Archive response snapshot; reload for newer data. Observed announcements only, not a personal quota schedule or forecast.",
    history: "See UTC hourly counts and full history",
    hours: n => `Announcements by UTC hour (full archive: ${n})`,
    explanation: "Each bucket is the UTC hour beginning at the listed time. A zero means no archived regular announcement in that hour, not that no reset happened.",
    hour: "Hour (UTC)", countLabel: "Count",
  },
  "zh-CN": {
    heading: "已确认的常规重置统计",
    count: n => `最近 30 天（30 × 24 小时）：${n} 次已确认的常规重置公告。`,
    interval: (start, end) => `UTC 时间区间：晚于 ${start}，截至 ${end}（含）。`,
    median: (days, gaps, n) => `间隔中位数：${days} 天，基于相邻公告的 ${gaps} 个间隔（完整档案共 ${n} 条公告）。`,
    unavailable: n => `间隔中位数：暂无（${n} 条公告，不足两条）。`,
    snapshot: "档案响应快照；重新加载可查看更新的数据。仅统计已观测到的公告，不是个人配额刷新计划或预测。",
    history: "查看 UTC 小时分布和完整历史",
    hours: n => `按 UTC 小时统计公告（完整档案：${n} 条）`,
    explanation: "每个区间从所列 UTC 小时起算。零表示该小时在档案中没有常规重置公告，并不代表没有发生重置。",
    hour: "小时（UTC）", countLabel: "数量",
  },
  "zh-TW": {
    heading: "已確認的一般重置統計",
    count: n => `最近 30 天（30 × 24 小時）：${n} 次已確認的一般重置公告。`,
    interval: (start, end) => `UTC 時間區間：晚於 ${start}，截至 ${end}（含）。`,
    median: (days, gaps, n) => `間隔中位數：${days} 天，依相鄰公告的 ${gaps} 個間隔計算（完整檔案共 ${n} 則公告）。`,
    unavailable: n => `間隔中位數：暫無（${n} 則公告，不足兩則）。`,
    snapshot: "檔案回應快照；重新載入可查看更新的資料。僅統計已觀測的公告，不是個人配額更新計畫或預測。",
    history: "查看 UTC 小時分布與完整歷史",
    hours: n => `依 UTC 小時統計公告（完整檔案：${n} 則）`,
    explanation: "每個區間從所列 UTC 小時起算。零表示該小時在檔案中沒有一般重置公告，並不代表沒有發生重置。",
    hour: "小時（UTC）", countLabel: "數量",
  },
  ja: {
    heading: "確認済みの通常リセット統計",
    count: n => `直近30日間（30 × 24時間）：確認済みの通常リセット告知 ${n} 件。`,
    interval: (start, end) => `UTC 集計期間：${start} より後から ${end} まで（終点を含む）。`,
    median: (days, gaps, n) => `間隔の中央値：${days} 日、連続する告知間の ${gaps} 個の間隔（全記録 ${n} 件）。`,
    unavailable: n => `間隔の中央値：算出不可（告知 ${n} 件、2件未満）。`,
    snapshot: "記録の応答スナップショットです。再読み込みで新しいデータを取得できます。観測済みの告知のみで、個人のクォータ更新予定や予測ではありません。",
    history: "UTC 時間帯別の件数と全履歴を見る",
    hours: n => `UTC 時間帯別の告知件数（全記録：${n} 件）`,
    explanation: "各区間は記載の UTC 時刻から始まる1時間です。0件はその時間帯に通常リセット告知の記録がないことを示し、リセットがなかったという意味ではありません。",
    hour: "時刻（UTC）", countLabel: "件数",
  },
  ko: {
    heading: "확인된 일반 리셋 통계",
    count: n => `최근 30일(30 × 24시간): 확인된 일반 리셋 공지 ${n}건.`,
    interval: (start, end) => `UTC 집계 기간: ${start} 이후부터 ${end} 까지(끝 시각 포함).`,
    median: (days, gaps, n) => `간격 중앙값: ${days}일, 연속 공지 사이의 간격 ${gaps}개(전체 기록 ${n}건).`,
    unavailable: n => `간격 중앙값: 계산 불가(공지 ${n}건, 2건 미만).`,
    snapshot: "기록 응답 스냅샷입니다. 새로고침하면 더 최근 데이터를 볼 수 있습니다. 관측된 공지만 집계하며 개인 할당량 갱신 일정이나 예측이 아닙니다.",
    history: "UTC 시간대별 건수와 전체 기록 보기",
    hours: n => `UTC 시간대별 공지 건수(전체 기록: ${n}건)`,
    explanation: "각 구간은 표시된 UTC 시각부터 시작하는 한 시간입니다. 0건은 해당 시간대에 일반 리셋 공지 기록이 없음을 뜻하며 실제 리셋이 없었다는 뜻은 아닙니다.",
    hour: "시간(UTC)", countLabel: "건수",
  },
};

export function regularHistoryPresentation(stats, lang) {
  const copy = COPY[lang] || COPY.en;
  const median = stats.medianGapDays === null
    ? copy.unavailable(stats.sampleCount)
    : copy.median(stats.medianGapDays.toFixed(1), stats.gapCount, stats.sampleCount);
  return {
    heading: copy.heading,
    count: copy.count(stats.count30d),
    interval: copy.interval(stats.windowStart, stats.asOf),
    median,
    snapshot: copy.snapshot,
    history: copy.history,
    historyPath: lang === "en" || !COPY[lang] ? "/history" : `/${lang}/history`,
    hours: copy.hours(stats.sampleCount),
    explanation: copy.explanation,
    hour: copy.hour,
    countLabel: copy.countLabel,
    buckets: stats.hourCounts.map((count, hour) => ({ hour: `${String(hour).padStart(2, "0")}:00`, count })),
  };
}

export function renderRegularHistorySummary(stats, lang, { full = false } = {}) {
  const p = regularHistoryPresentation(stats, lang);
  const paragraph = (text, cls = "section-sub") => `<p class="${cls}">${escapeHtml(text)}</p>`;
  const table = (rows, caption) => [
    '<table class="docs-table regular-hour-table">',
    `<caption>${escapeHtml(caption)}</caption>`,
    `<thead><tr><th scope="col">${escapeHtml(p.hour)}</th><th scope="col">${escapeHtml(p.countLabel)}</th></tr></thead><tbody>`,
    ...rows.map(row => `<tr><th scope="row">${escapeHtml(row.hour)}</th><td>${row.count}</td></tr>`),
    '</tbody></table>',
  ].join("");
  return [
    `<h2 id="regularHistoryHeading" class="section-title">${escapeHtml(p.heading)}</h2>`,
    paragraph(p.count, "regular-stat-value"),
    paragraph(p.interval),
    paragraph(p.median, "regular-stat-value"),
    paragraph(p.snapshot),
    full
      ? `<h3 class="regular-hours-heading">${escapeHtml(p.hours)}</h3>${paragraph(p.explanation)}<div class="regular-hour-grid">${table(p.buckets.slice(0, 12), "00:00–11:59 UTC")}${table(p.buckets.slice(12), "12:00–23:59 UTC")}</div>`
      : `<p><a class="text-link" href="${p.historyPath}">${escapeHtml(p.history)}</a></p>`,
  ].join("");
}

export function renderRegularHistoryMarkdown(stats, lang, { full = false } = {}) {
  const p = regularHistoryPresentation(stats, lang);
  return [
    `## ${p.heading}`, "", p.count, "", p.interval, "", p.median, "", p.snapshot, "",
    ...(full ? [
      `### ${p.hours}`, "", p.explanation, "",
      `| ${p.hour} | ${p.countLabel} |`, "| --- | ---: |",
      ...p.buckets.map(row => `| ${row.hour} | ${row.count} |`),
    ] : [`[${p.history}](${SITE_ORIGIN}${p.historyPath})`]),
    "",
  ].join("\n");
}
