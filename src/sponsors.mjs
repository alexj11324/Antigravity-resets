// First-party sponsor redirect routing, UTM attribution, bot/prefetch filtering,
// and cookieless aggregate click analytics.

import {
  buildSponsorRedirectUrl,
  getSponsorBySlug,
  normalizePlacement,
  normalizeSponsorLocale,
  SPONSORS,
} from "../public/assets/sponsors.js";

const AUTOMATED_UA_RE =
  /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|facebot|whatsapp|telegrambot|slackbot|discordbot|twitterbot|linkedinbot|pinterest|preview|curl|wget|python|go-http-client|java\/|okhttp|axios|node-fetch|undici|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|statuscake|headlesschrome|playwright|puppeteer/i;

const PREFETCH_VALUE_RE = /\b(prefetch|prerender|preview)\b/i;

/**
 * Determine whether a /sponsor/:slug request represents a real human click
 * worth counting. Always fail toward not inflating stats on HEAD, prefetch,
 * or obvious automated crawlers/monitors while still serving the 302 redirect.
 * @param {Request} request
 * @param {{ isHead?: boolean }} [options]
 * @returns {{ countable: boolean, skipReason: string | null }}
 */
export function classifySponsorClick(request, { isHead = false } = {}) {
  if (isHead || request.method === "HEAD") {
    return { countable: false, skipReason: "head" };
  }

  for (const header of ["sec-purpose", "purpose", "x-purpose", "x-moz"]) {
    const val = request.headers.get(header);
    if (val && PREFETCH_VALUE_RE.test(val)) {
      return { countable: false, skipReason: "prefetch" };
    }
  }

  const ua = (request.headers.get("user-agent") || "").trim();
  if (!ua) {
    return { countable: false, skipReason: "missing_ua" };
  }
  if (AUTOMATED_UA_RE.test(ua)) {
    return { countable: false, skipReason: "bot" };
  }

  return { countable: true, skipReason: null };
}

/**
 * Atomically increment the cookieless daily click aggregate in D1.
 * Fails open on storage errors so user redirects are never disrupted.
 */
export async function recordSponsorClick(db, { slug, placement, locale, now = new Date() }) {
  if (!db) return false;
  const iso = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const day = iso.slice(0, 10);
  try {
    await db
      .prepare(
        `INSERT INTO sponsor_clicks_daily (day, slug, placement, locale, clicks, updated_at)
         VALUES (?1, ?2, ?3, ?4, 1, ?5)
         ON CONFLICT(day, slug, placement, locale) DO UPDATE SET
           clicks = clicks + 1,
           updated_at = excluded.updated_at`,
      )
      .bind(day, slug, placement, locale, iso)
      .run();
    return true;
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: "sponsor_click_record_failed",
        slug,
        placement,
        locale,
        reason: error?.name || "db_error",
      }),
    );
    return false;
  }
}

/**
 * Query aggregate click stats over the trailing `days` window (UTC calendar days).
 */
export async function getSponsorClickStats(db, { days = 30, now = new Date() } = {}) {
  const windowDays = Math.min(365, Math.max(1, Number.isInteger(days) ? days : 30));
  const nowDate = now instanceof Date ? now : new Date(now);
  const since = new Date(
    Date.UTC(
      nowDate.getUTCFullYear(),
      nowDate.getUTCMonth(),
      nowDate.getUTCDate() - (windowDays - 1),
    ),
  );
  const sinceDay = since.toISOString().slice(0, 10);

  const bySponsor = {};
  for (const sponsor of SPONSORS) {
    bySponsor[sponsor.slug] = {
      name: sponsor.name,
      url: sponsor.url,
      total: 0,
      byPlacement: {},
      byLocale: {},
    };
  }

  if (!db) {
    return { windowDays, sinceDay, totalClicks: 0, bySponsor, daily: [] };
  }

  const res = await db
    .prepare(
      `SELECT day, slug, placement, locale, clicks
       FROM sponsor_clicks_daily
       WHERE day >= ?1
       ORDER BY day DESC, clicks DESC, slug ASC`,
    )
    .bind(sinceDay)
    .all();

  const daily = (res?.results || []).map((row) => ({
    day: String(row.day),
    slug: String(row.slug),
    placement: String(row.placement),
    locale: String(row.locale),
    clicks: Number(row.clicks || 0),
  }));

  let totalClicks = 0;
  for (const row of daily) {
    totalClicks += row.clicks;
    if (!bySponsor[row.slug]) {
      bySponsor[row.slug] = {
        name: row.slug,
        url: null,
        total: 0,
        byPlacement: {},
        byLocale: {},
      };
    }
    const entry = bySponsor[row.slug];
    entry.total += row.clicks;
    entry.byPlacement[row.placement] = (entry.byPlacement[row.placement] || 0) + row.clicks;
    entry.byLocale[row.locale] = (entry.byLocale[row.locale] || 0) + row.clicks;
  }

  return { windowDays, sinceDay, totalClicks, bySponsor, daily };
}

/**
 * Handle GET/HEAD /sponsor/:slug.
 * Returns null when the slug is unknown so the caller can render its standard 404.
 */
export async function handleSponsorRedirect(request, env, ctx, rawSlug, { isHead = false } = {}) {
  let slug;
  try {
    slug = decodeURIComponent(rawSlug || "");
  } catch {
    return null;
  }
  const sponsor = getSponsorBySlug(slug);
  if (!sponsor) return null;

  const url = new URL(request.url);
  const placement = normalizePlacement(url.searchParams.get("placement"));
  const locale = normalizeSponsorLocale(url.searchParams.get("locale"));
  const destination = buildSponsorRedirectUrl(sponsor, { placement, locale });
  if (!destination) return null;

  const { countable, skipReason } = classifySponsorClick(request, { isHead });

  console.log(
    JSON.stringify({
      event: "sponsor_click",
      slug: sponsor.slug,
      placement,
      locale,
      counted: countable,
      skipReason,
      country: request.cf?.country || null,
    }),
  );

  if (countable && env?.DB) {
    const write = recordSponsorClick(env.DB, {
      slug: sponsor.slug,
      placement,
      locale,
    });
    if (ctx?.waitUntil) {
      ctx.waitUntil(write);
    } else {
      await write;
    }
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: destination,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  });
}
