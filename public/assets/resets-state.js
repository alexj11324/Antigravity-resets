// Pure reset-history reconciliation and heatmap calendar helpers shared by
// public/app.js and Node unit tests.

export function getDateKeyInZone(date, tzMode, localTimeZone) {
  const timeZone =
    tzMode === "pt"
      ? "America/Los_Angeles"
      : localTimeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year").value;
  const m = parts.find((p) => p.type === "month").value;
  const d = parts.find((p) => p.type === "day").value;
  return `${y}-${m}-${d}`;
}

function mergeResetEntry(existing, incoming) {
  if (!existing) return incoming;
  if (!incoming) return existing;
  const merged = { ...existing, ...incoming };
  if (!incoming.quoteText && existing.quoteText) {
    merged.quoteText = existing.quoteText;
  }
  if (!incoming.textI18n && existing.textI18n) {
    merged.textI18n = existing.textI18n;
  }
  if (!incoming.summary && existing.summary) {
    merged.summary = existing.summary;
  }
  if (
    Number.isFinite(existing.thanksCount) &&
    Number.isFinite(incoming.thanksCount)
  ) {
    merged.thanksCount = Math.max(existing.thanksCount, incoming.thanksCount);
  }
  return merged;
}

/**
 * Reconcile the cached `/api/v1/resets` archive against `/api/v1/status`'s
 * `latest` reset so the heatmap and announcements never lag behind the hero
 * card when `/api/v1/resets` briefly returns an older snapshot.
 *
 * Returns `null` if `resets` has not been loaded yet (we avoid synthesizing a
 * 1-item archive before `/api/v1/resets` arrives so the heatmap never flashes).
 */
export function reconcileResetsWithLatest(resets, latest) {
  if (!Array.isArray(resets)) return null;
  if (!latest || typeof latest !== "object" || !latest.id) {
    return resets;
  }

  const byId = new Map();
  for (const item of resets) {
    if (!item || typeof item !== "object" || !item.id) continue;
    byId.set(item.id, item);
  }
  byId.set(latest.id, mergeResetEntry(byId.get(latest.id), latest));

  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp),
  );
}

/**
 * Detect whether the raw `/api/v1/resets` response is older than `/api/v1/status`.
 */
export function isHistoryBehindStatus(fetchedResets, status) {
  if (!Array.isArray(fetchedResets) || !status) return false;
  const latestId = status.latest?.id;
  if (latestId && !fetchedResets.some((item) => item?.id === latestId)) {
    return true;
  }
  if (Number.isInteger(status.totalResets) && fetchedResets.length < status.totalResets) {
    return true;
  }
  return false;
}

/**
 * Build a trailing `weeksCount`-week Sunday-to-Saturday heatmap grid anchored
 * to the active timezone's calendar date (not UTC), so Saturday/Sunday UTC
 * rollovers never clip today's cell or add a phantom future week.
 */
export function buildHeatmapWeeks(
  resets,
  { tzMode = "local", now = new Date(), localTimeZone, weeksCount = 28 } = {},
) {
  const resetMap = new Map();
  let maxResetKey = "";
  for (const r of resets) {
    const dt = new Date(r.timestamp);
    if (Number.isNaN(dt.getTime())) continue;
    const key = getDateKeyInZone(dt, tzMode, localTimeZone);
    if (key > maxResetKey) maxResetKey = key;
    const list = resetMap.get(key) || [];
    list.push(r);
    resetMap.set(key, list);
  }

  const todayKey = getDateKeyInZone(now, tzMode, localTimeZone);
  // If client clock trails server clock across midnight when a reset just
  // landed, anchor to the reset's day so the verified reset is never clipped.
  const anchorKey = maxResetKey > todayKey ? maxResetKey : todayKey;
  const [anchorYear, anchorMonth, anchorDay] = anchorKey.split("-").map(Number);
  const endDate = new Date(Date.UTC(anchorYear, anchorMonth - 1, anchorDay));
  endDate.setUTCDate(endDate.getUTCDate() + (6 - endDate.getUTCDay()));

  // 28 trailing weeks fits edge-to-edge at 23px squares on 960px desktop
  const startDate = new Date(endDate);
  startDate.setUTCDate(startDate.getUTCDate() - (weeksCount * 7 - 1));

  const weeks = [];
  const cursor = new Date(startDate);
  while (cursor <= endDate) {
    const week = [];
    for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
      const y = cursor.getUTCFullYear();
      const m = String(cursor.getUTCMonth() + 1).padStart(2, "0");
      const day = String(cursor.getUTCDate()).padStart(2, "0");
      const key = `${y}-${m}-${day}`;
      const dayResets = resetMap.get(key) || [];
      const isFuture = key > todayKey && dayResets.length === 0;
      week.push({
        key,
        month: cursor.getUTCMonth(),
        dayOfMonth: cursor.getUTCDate(),
        isFuture,
        isToday: key === todayKey,
        resets: dayResets,
        reset: dayResets[0] || null,
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    weeks.push(week);
  }
  return weeks;
}
