import { OFFICIAL_ACCOUNTS, computeStats } from "./seed-data.mjs";
import {
  addEmailSubscription,
  addPushSubscription,
  confirmEmailSubscription,
  createManualReset,
  getOnlineCount,
  getStatusData,
  incrementThanks,
  listResets,
  listReviewEvents,
  recordPresence,
  removeEmailSubscription,
  resolveReviewEvent,
} from "./store.mjs";
import { translatePendingResets } from "./translate.mjs";
import { getLiveOnlineCount, publishLiveEvent } from "./live-hub.mjs";
import { getSponsorClickStats } from "./sponsors.mjs";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(body, status = 200, extraHeaders = {}) {
  return Response.json(body, {
    status,
    headers: {
      ...CORS_HEADERS,
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

/**
 * Validator over the stable part of a payload. `generatedAt` is dropped first:
 * it changes on every request, so hashing it would make every ETag unique and
 * revalidation could never hit.
 * @param {object} payload
 */
async function payloadEtag(payload) {
  const { generatedAt: _volatile, ...stable } = payload;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(stable)),
  );
  let hex = "";
  for (const byte of new Uint8Array(digest).subarray(0, 16)) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return `"${hex}"`;
}

function normalizeEtag(tag) {
  return String(tag || "").trim().replace(/^W\//i, "");
}

function etagMatches(ifNoneMatch, etag) {
  if (!ifNoneMatch || !etag) return false;
  const target = normalizeEtag(etag);
  return ifNoneMatch
    .split(",")
    .some((candidate) => {
      const trimmed = candidate.trim();
      return trimmed === "*" || normalizeEtag(trimmed) === target;
    });
}

/**
 * A cacheable JSON response that honours If-None-Match, so repeat polls cost a
 * 304 instead of a body. Cache headers must still be sent on the 304, or the
 * client loses the freshness window it was told about.
 * @param {Request} request
 * @param {object} payload
 * @param {number} status
 * @param {Record<string, string>} headers
 */
async function cachedJson(request, payload, status, headers) {
  const etag = await payloadEtag(payload);
  const common = { ...CORS_HEADERS, ...headers, ETag: etag };
  if (etagMatches(request.headers.get("if-none-match"), etag)) {
    return new Response(null, { status: 304, headers: common });
  }
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...common, "Content-Type": "application/json; charset=utf-8" },
  });
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Bearer-token gate shared by every admin route. Returns a Response when the
 * caller may not proceed, null when they may.
 * @param {Request} request
 * @param {object} env
 * @returns {Response|null}
 */
function requireAdmin(request, env) {
  const token = env?.ADMIN_API_TOKEN;
  if (!token) return json({ error: "Admin API token is not configured" }, 503);
  const authHeader = request.headers.get("Authorization") || "";
  const provided = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!timingSafeEqual(provided, token)) return json({ error: "Unauthorized" }, 401);
  if (!env?.DB) return json({ error: "Durable storage is not configured" }, 503);
  return null;
}

/**
 * Dedicated secret for email link tokens.
 *
 * Deliberately does NOT fall back to X_OAUTH2_CLIENT_SECRET. Reusing the
 * webhook signing key here would turn the subscribe endpoint into an HMAC
 * oracle over that key: a caller controls the message (the address) and reads
 * the signature back. No secret means the feature is unavailable, not
 * silently weaker.
 */
export function unsubscribeSecret(env) {
  return env?.EMAIL_UNSUBSCRIBE_SECRET || "";
}

/**
 * Deterministic per-address token. Derived, never stored, so existing
 * subscribers get a working link without a migration.
 * @param {string} secret
 * @param {string} email already normalized to lowercase
 */
export async function hmacToken(secret, message) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function unsubscribeToken(secret, email) {
  return hmacToken(secret, `unsubscribe:\n${email}`);
}

/**
 * Confirmation tokens carry a prefix so a confirmation link can never be
 * replayed as an unsubscribe link, or the reverse.
 */
async function confirmEmailToken(secret, email) {
  return hmacToken(secret, `confirm:${email}`);
}

function htmlPage(status, message) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Antigravity Resets</title></head><body style="font-family:system-ui,-apple-system,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1.25rem;line-height:1.6"><h1 style="font-size:1.35rem">Antigravity Resets</h1><p>${message}</p><p><a href="https://antigravity-resets.com/">Back to the tracker</a></p></body></html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
      },
    },
  );
}

async function sendConfirmationEmail(env, email, token) {
  const site = (env?.SITE_URL || "https://antigravity-resets.com").replace(/\/+$/, "");
  const confirmUrl = `${site}/api/v1/confirm?email=${encodeURIComponent(email)}&token=${token}`;
  await deliverEmail(env, {
    to: email,
    subject: "Confirm your Antigravity reset alerts",
    html:
      "<p>Someone (hopefully you) asked Antigravity Resets to email reset alerts to this address.</p>" +
      `<p><a href="${confirmUrl}">Confirm subscription</a></p>` +
      "<p>If this was not you, ignore this email and nothing will be sent.</p>",
  });
}

function confirmFormPage(email, token) {
  const action = `/api/v1/confirm?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`;
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Confirm your subscription</title></head><body style="font-family:system-ui,-apple-system,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1.25rem;line-height:1.6"><h1 style="font-size:1.35rem">Antigravity Resets</h1><p>Confirm that you want reset alerts sent to <strong>${escapeXml(email)}</strong>.</p><form method="post" action="${action}"><button type="submit" style="font:inherit;font-weight:700;padding:10px 18px;border:2px solid #26201a;border-radius:10px;background:#ffd84d;cursor:pointer">Confirm subscription</button></form><p style="color:#5c5347">If this was not you, close this page and nothing will be sent.</p></body></html>`,
    {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}

async function verifyConfirmLink(url, env) {
  const secret = unsubscribeSecret(env);
  if (!secret) {
    return { status: 503, error: "Email confirmation is not configured on this deployment." };
  }
  const email = (url.searchParams.get("email") || "").trim();
  const token = (url.searchParams.get("token") || "").trim();
  if (!email || !EMAIL_RE.test(email) || email.length > 254) {
    return { status: 400, error: "This confirmation link is incomplete." };
  }
  const expected = await confirmEmailToken(secret, email.toLowerCase());
  if (!token || !timingSafeEqual(token, expected)) {
    return { status: 403, error: "This confirmation link is invalid. Please subscribe again." };
  }
  return { email, token };
}

/**
 * Validate an unsubscribe token from either the query string or a JSON body.
 * @param {string} email
 * @param {string} token
 * @param {object} env
 * @returns {Promise<{email?: string, token?: string, status?: number, error?: string}>}
 */
async function verifyUnsubscribe(email, token, env) {
  const secret = unsubscribeSecret(env);
  if (!secret) {
    return { status: 503, error: "Unsubscribe is not configured" };
  }
  const normalized = String(email || "").trim();
  if (!normalized || !EMAIL_RE.test(normalized) || normalized.length > 254) {
    return { status: 400, error: "Invalid email address" };
  }
  const expected = await unsubscribeToken(secret, normalized.toLowerCase());
  if (!token || !timingSafeEqual(token, expected)) {
    return { status: 403, error: "Invalid or missing unsubscribe token" };
  }
  return { email: normalized.toLowerCase(), token };
}

/**
 * GET on the unsubscribe link only renders this form. Removing the address is
 * a POST: mail clients and link scanners prefetch GET links, and a HEAD request
 * is served by the GET path, so a state-changing GET would unsubscribe people
 * who never clicked anything.
 * @param {string} email
 * @param {string} token
 */
function unsubscribeFormPage(email, token) {
  const action = `/api/v1/unsubscribe?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`;
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Unsubscribe</title></head><body style="font-family:system-ui,-apple-system,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1.25rem;line-height:1.6"><h1 style="font-size:1.35rem">Antigravity Resets</h1><p>Stop reset alerts to <strong>${escapeXml(email)}</strong>?</p><form method="post" action="${action}"><button type="submit" style="font:inherit;font-weight:700;padding:10px 18px;border:2px solid #26201a;border-radius:10px;background:#ffd84d;cursor:pointer">Unsubscribe</button></form><p style="color:#5c5347">If you did not request this, close this page; nothing has changed.</p></body></html>`,
    {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}

/** Which outbound transport this deployment has, if any. */
export function emailTransport(env) {
  if (env?.EMAIL && typeof env.EMAIL.send === "function") return "cloudflare";
  if (env?.RESEND_API_KEY && env?.RESEND_FROM_EMAIL) return "resend";
  return "";
}

/**
 * Send one message through whichever transport is configured.
 *
 * Cloudflare Email Sending (the `send_email` binding) is preferred when
 * present: on Workers Paid it is 3,000/month with no daily cap. Resend stays as
 * the fallback for deployments that have not onboarded that binding.
 *
 * @param {object} env
 * @param {{to: string, subject: string, html?: string, text?: string, from?: string}} message
 * @param {typeof fetch} [fetchImpl] injectable for tests
 */
export async function deliverEmail(env, message, fetchImpl = fetch) {
  const transport = emailTransport(env);
  if (transport === "cloudflare") {
    await env.EMAIL.send({
      to: message.to,
      from:
        message.from ||
        env.EMAIL_FROM ||
        env.RESEND_FROM_EMAIL ||
        "alerts@antigravity-resets.com",
      subject: message.subject,
      ...(message.html ? { html: message.html } : {}),
      ...(message.text ? { text: message.text } : {}),
    });
    return;
  }
  if (transport === "resend") {
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: message.from || env.RESEND_FROM_EMAIL,
        to: [message.to],
        subject: message.subject,
        ...(message.html ? { html: message.html } : {}),
        ...(message.text ? { text: message.text } : {}),
      }),
    });
    if (!res.ok) throw new Error(`resend ${res.status}`);
    return;
  }
  throw new Error("No email transport configured");
}

export function unsubscribeUrl(env, email, token) {
  const site = (env?.SITE_URL || "https://antigravity-resets.com").replace(/\/+$/, "");
  return `${site}/api/v1/unsubscribe?email=${encodeURIComponent(email)}&token=${token}`;
}

function concatChunks(chunks, total) {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Enforce the size cap while reading, not after. `request.text()` buffers the
 * whole body first, so a client could force arbitrary memory use before the
 * 413. Content-Length is checked up front and the stream is abandoned the
 * moment the byte budget is exceeded.
 */
async function readJsonBody(request, maxBytes = 64 * 1024) {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { error: "Payload too large", status: 413 };
  }
  if (!request.body) return { data: {} };

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { error: "Payload too large", status: 413 };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }

  if (total === 0) return { data: {} };
  const text = new TextDecoder().decode(concatChunks(chunks, total));
  try {
    return { data: JSON.parse(text) };
  } catch {
    return { error: "Invalid JSON body", status: 400 };
  }
}

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatCompactAge(isoTimestamp) {
  if (!isoTimestamp) return "unknown";
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(isoTimestamp).getTime()) / 60000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

// Read-only paths worth caching in the colo cache. A Cache Rule alone does not
// cache a Worker's response, so the Worker has to put it there itself.
// JSON endpoints use browser max-age=0 so browsers always revalidate via ETag
// (getting a zero-D1 304 from the colo cache when unchanged) instead of holding
// stale history across a new reset.
const EDGE_CACHE_POLICY = Object.freeze({
  "/api/v1/status": Object.freeze({ browserMaxAge: 0, edgeTtl: 30, swr: 60 }),
  "/api/v1/resets": Object.freeze({ browserMaxAge: 0, edgeTtl: 30, swr: 60 }),
  "/api/v1/badge.svg": Object.freeze({ browserMaxAge: 60, edgeTtl: 300, swr: 600 }),
  "/feed.xml": Object.freeze({ browserMaxAge: 60, edgeTtl: 300, swr: 600 }),
  "/rss.xml": Object.freeze({ browserMaxAge: 60, edgeTtl: 300, swr: 600 }),
});

const STALE_FALLBACK_TTL = 86400;

function formatCacheControl(policy) {
  return `public, max-age=${policy.browserMaxAge}, s-maxage=${policy.edgeTtl}, stale-while-revalidate=${policy.swr}, stale-if-error=${STALE_FALLBACK_TTL}`;
}

function buildResetsPayload(resets, stats) {
  return {
    count: resets.length,
    stats: {
      totalResets: stats.total,
      avgIntervalDays: stats.avgIntervalDays,
      longestWaitDays: stats.longestWaitDays,
    },
    resets,
  };
}

/**
 * Keep the colo's cached default `/api/v1/resets` snapshot aligned with a fresh
 * `/api/v1/status` read. Because `/api/v1/status` already fetches the full
 * resets table from D1, updating an older cached `/api/v1/resets` entry costs
 * zero extra D1 queries and prevents status/heatmap desync within a PoP.
 */
async function syncStaleResetsCache(origin, resets, stats) {
  if (typeof caches === "undefined" || !caches?.default?.match || !caches?.default?.put) return;
  const cache = caches.default;
  const canonical = `${origin}/api/v1/resets?type=&limit=`;
  const key = new Request(canonical, { method: "GET" });

  let existing;
  try {
    existing = await cache.match(key);
  } catch {
    return;
  }
  if (!existing) return;

  const payload = buildResetsPayload(resets, stats);
  const freshEtag = await payloadEtag(payload);
  if (normalizeEtag(existing.headers.get("etag")) === normalizeEtag(freshEtag)) return;

  const headers = new Headers({
    ...CORS_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": formatCacheControl(EDGE_CACHE_POLICY["/api/v1/resets"]),
    ETag: freshEtag,
    "X-Edge-Cache": "MISS",
  });
  const body = new TextEncoder().encode(JSON.stringify(payload));
  const staleHeaders = new Headers(headers);
  staleHeaders.set("Cache-Control", `public, max-age=${STALE_FALLBACK_TTL}`);
  await Promise.allSettled([
    cache.put(key, new Response(body, { status: 200, headers })),
    cache.put(
      new Request(staleCacheUrl(canonical), { method: "GET" }),
      new Response(body, { status: 200, headers: staleHeaders }),
    ),
  ]);
}

function staleCacheUrl(canonicalUrl) {
  return `${canonicalUrl}${canonicalUrl.includes("?") ? "&" : "?"}__stale=1`;
}

function scheduleBackground(ctx, promise) {
  if (ctx?.waitUntil) {
    ctx.waitUntil(promise.catch(() => {}));
    return null;
  }
  return promise.catch(() => {});
}

/**
 * Canonical cache key: only the parameters the handler actually reads, after
 * the same validation the handler applies. Keying on the raw URL would let
 * anyone mint unbounded distinct entries with junk query strings and evict the
 * real ones from the shared cache.
 * @param {URL} url
 * @returns {string}
 */
function canonicalCacheUrl(url) {
  if (url.pathname === "/api/v1/resets") {
    const typeParam = url.searchParams.get("type");
    const type = typeParam === "regular" || typeParam === "banked" ? typeParam : "";
    const limitParam = Number(url.searchParams.get("limit"));
    const limit =
      Number.isInteger(limitParam) && limitParam > 0 && limitParam <= 200
        ? String(limitParam)
        : "";
    return `${url.origin}${url.pathname}?type=${type}&limit=${limit}`;
  }
  return `${url.origin}${url.pathname}`;
}

/**
 * Serve a GET from the colo cache when possible. Keys on the canonical URL, so
 * junk parameters collapse onto one entry and valid query variants (type,
 * limit) still cache separately. Failures here must never take the route down:
 * any cache error falls through to the live handler.
 * @param {Request} request
 * @param {{ browserMaxAge: number, edgeTtl: number, swr: number }} policy
 * @param {() => Promise<Response>} build
 * @returns {Promise<Response>}
 */
async function edgeCached(request, policy, build, ctx) {
  if (typeof caches === "undefined" || request.method !== "GET") return build();
  const cache = caches.default;
  const canonical = canonicalCacheUrl(new URL(request.url));
  const key = new Request(canonical, { method: "GET" });
  const staleKey = new Request(staleCacheUrl(canonical), { method: "GET" });
  const ifNoneMatch = request.headers.get("if-none-match");

  try {
    const hit = await cache.match(key);
    if (hit) {
      const headers = new Headers(hit.headers);
      headers.set("X-Edge-Cache", "HIT");
      const hitEtag = headers.get("etag");
      if (etagMatches(ifNoneMatch, hitEtag)) {
        return new Response(null, { status: 304, headers });
      }
      return new Response(hit.body, { status: hit.status, headers });
    }
  } catch {
    // fall through to the live handler
  }

  let response;
  try {
    response = await build();
  } catch (error) {
    // Fault tolerance: serve the last-known-good snapshot instead of 500 if D1
    // or upstream storage is transiently unavailable.
    try {
      const stale = await cache.match(staleKey);
      if (stale) {
        console.warn(
          JSON.stringify({
            event: "edge_cache_stale_fallback",
            path: new URL(request.url).pathname,
            reason: String(error),
          }),
        );
        const headers = new Headers(stale.headers);
        headers.set("X-Edge-Cache", "STALE");
        headers.set("Cache-Control", `public, max-age=15, stale-if-error=${STALE_FALLBACK_TTL}`);
        return new Response(stale.body, { status: stale.status, headers });
      }
    } catch {
      // fall through to rethrow original error
    }
    throw error;
  }

  if (response.status !== 200) return response;

  const headers = new Headers(response.headers);
  headers.set("Cache-Control", formatCacheControl(policy));
  headers.set("X-Edge-Cache", "MISS");
  const body = await response.arrayBuffer();
  const cacheable = new Response(body, { status: 200, headers });

  const staleHeaders = new Headers(headers);
  staleHeaders.set("Cache-Control", `public, max-age=${STALE_FALLBACK_TTL}`);
  const writePromise = Promise.allSettled([
    cache.put(key, new Response(body, { status: 200, headers })),
    cache.put(staleKey, new Response(body, { status: 200, headers: staleHeaders })),
  ]);
  const pending = scheduleBackground(ctx, writePromise);
  if (pending) await pending;

  return cacheable;
}

export async function handleApiRequest(request, env, ctx) {
  const url = new URL(request.url);
  const { pathname } = url;

  const policy = EDGE_CACHE_POLICY[pathname];
  if (policy && request.method === "GET") {
    return edgeCached(request, policy, () => handleApiRequestUncached(request, env, ctx), ctx);
  }

  return handleApiRequestUncached(request, env, ctx);
}

async function handleApiRequestUncached(request, env, ctx) {
  const url = new URL(request.url);
  const { pathname } = url;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  // GET /feed.xml | /rss.xml | /api/v1/feed.xml — public RSS 2.0 feed of verified resets
  if (
    (pathname === "/feed.xml" || pathname === "/rss.xml" || pathname === "/api/v1/feed.xml") &&
    request.method === "GET"
  ) {
    const siteUrl = (env?.SITE_URL || "https://antigravity-resets.com").replace(/\/+$/, "");
    const resets = await listResets(env?.DB, { limit: 30 });
    const itemsXml = resets
      .map((r) => {
        const label = r.type === "banked" ? "Banked Reset" : "Regular Reset";
        const pubDate = new Date(r.timestamp).toUTCString();
        return [
          "    <item>",
          `      <title>${escapeXml(`Antigravity ${label} (${r.authorHandle})`)}</title>`,
          `      <link>${escapeXml(r.url)}</link>`,
          `      <guid isPermaLink="false">${escapeXml(r.id)}</guid>`,
          `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
          `      <description>${escapeXml(r.quoteText || "")}</description>`,
          "    </item>",
        ].join("\n");
      })
      .join("\n");

    const rss = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<rss version="2.0">',
      "  <channel>",
      "    <title>Antigravity Resets</title>",
      `    <link>${escapeXml(siteUrl)}</link>`,
      "    <description>Official Google Antigravity Gemini quota reset announcements.</description>",
      "    <language>en</language>",
      itemsXml,
      "  </channel>",
      "</rss>",
    ].join("\n");

    return new Response(rss, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300",
      },
    });
  }

  // GET /api/v1/badge.svg — embeddable live SVG status badge
  if (pathname === "/api/v1/badge.svg" && request.method === "GET") {
    const resets = await listResets(env?.DB, { limit: 1 });
    const latest = resets[0] || null;
    const valueText = latest ? formatCompactAge(latest.timestamp) : "none";
    const labelText = "antigravity reset";
    const labelW = 114;
    const valueW = Math.max(66, valueText.length * 8 + 18);
    const totalW = labelW + valueW;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="22" role="img" aria-label="${escapeXml(labelText)}: ${escapeXml(valueText)}"><rect width="${totalW}" height="22" rx="6" fill="#26201a"/><rect x="1.5" y="1.5" width="${labelW - 1.5}" height="19" rx="4.5" fill="#fffdf7"/><rect x="${labelW}" y="1.5" width="${valueW - 1.5}" height="19" rx="4.5" fill="#ffd94a"/><text x="${labelW / 2}" y="14.5" fill="#26201a" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="10.5" font-weight="700" text-anchor="middle">${escapeXml(labelText)}</text><text x="${labelW + valueW / 2}" y="14.5" fill="#26201a" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="10.5" font-weight="700" text-anchor="middle">${escapeXml(valueText)}</text></svg>`;
    return new Response(svg, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300",
      },
    });
  }

  // GET /api/v1/status — public keyless live reset status
  if (pathname === "/api/v1/status" && request.method === "GET") {
    const [{ resets, upcomingReset }, online] = await Promise.all([
      getStatusData(env?.DB),
      env?.LIVE_HUB ? getLiveOnlineCount(env) : getOnlineCount(env?.DB),
    ]);
    const stats = computeStats(resets);
    const syncPending = scheduleBackground(
      ctx,
      syncStaleResetsCache(url.origin, resets, stats),
    );
    if (syncPending) await syncPending;
    return cachedJson(
      request,
      {
        service: "antigravity-resets",
        watchedAccounts: [OFFICIAL_ACCOUNTS.leadHandle, OFFICIAL_ACCOUNTS.teamHandle],
        latest: stats.latest,
        upcomingReset,
        stats: {
          totalResets: stats.total,
          avgIntervalDays: stats.avgIntervalDays,
          longestWaitDays: stats.longestWaitDays,
          regularCount: stats.regularCount,
          bankedCount: stats.bankedCount,
        },
        thanksCount: stats.latest?.thanksCount ?? 0,
        onlineCount: online,
        storage: env?.DB ? "d1" : "seed",
        generatedAt: new Date().toISOString(),
      },
      200,
      { "Cache-Control": formatCacheControl(EDGE_CACHE_POLICY["/api/v1/status"]) },
    );
  }

  // GET /api/v1/resets — full reset history
  if (pathname === "/api/v1/resets" && request.method === "GET") {
    const typeParam = url.searchParams.get("type");
    const limitParam = Number(url.searchParams.get("limit"));
    const limit =
      Number.isInteger(limitParam) && limitParam > 0 && limitParam <= 200
        ? limitParam
        : null;
    const type = typeParam === "regular" || typeParam === "banked" ? typeParam : null;
    // Statistics describe the archive, not the slice this request asked for:
    // ?limit=1 must not claim the tracker has recorded a single reset. Fetch
    // the full (optionally type-filtered) list and slice it for the response.
    const archive = await listResets(env?.DB, { type });
    const resets = limit ? archive.slice(0, limit) : archive;
    const stats = computeStats(archive);
    return cachedJson(
      request,
      buildResetsPayload(resets, stats),
      200,
      { "Cache-Control": formatCacheControl(EDGE_CACHE_POLICY["/api/v1/resets"]) },
    );
  }

  // POST /api/v1/thanks — increment reaction count (supports rapid multi-tap batches)
  if (pathname === "/api/v1/thanks" && request.method === "POST") {
    const parsed = await readJsonBody(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const { resetId = null, delta = 1 } = parsed.data;
    if (!Number.isInteger(delta) || delta < 1 || delta > 30) {
      return json({ error: "Invalid reaction count" }, 400);
    }
    const ip = request.headers.get("CF-Connecting-IP");
    if (!env?.DB || !ip) return json({ error: "Reaction service unavailable" }, 503);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
    const key = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
    const now = Math.floor(Date.now() / 1000);
    // A single conditional upsert makes concurrent requests share the same limits.
    const accepted = await env.DB.prepare(`
      INSERT INTO thanks_rate_limits (client_key, minute_start, minute_count, hour_start, hour_count)
      VALUES (?1, ?2, ?3, ?2, ?3)
      ON CONFLICT(client_key) DO UPDATE SET
        minute_start = CASE WHEN ?2 - minute_start >= 60 THEN ?2 ELSE minute_start END,
        minute_count = CASE WHEN ?2 - minute_start >= 60 THEN ?3 ELSE minute_count + ?3 END,
        hour_start = CASE WHEN ?2 - hour_start >= 3600 THEN ?2 ELSE hour_start END,
        hour_count = CASE WHEN ?2 - hour_start >= 3600 THEN ?3 ELSE hour_count + ?3 END
      WHERE (CASE WHEN ?2 - minute_start >= 60 THEN 0 ELSE minute_count END) + ?3 <= 30
        AND (CASE WHEN ?2 - hour_start >= 3600 THEN 0 ELSE hour_count END) + ?3 <= 100
      RETURNING client_key
    `).bind(key, now, delta).first();
    if (!accepted) {
      const limits = await env.DB.prepare("SELECT minute_start, minute_count, hour_start, hour_count FROM thanks_rate_limits WHERE client_key = ?").bind(key).first();
      const minuteWait = limits && now - limits.minute_start < 60 && limits.minute_count + delta > 30 ? limits.minute_start + 60 - now : 0;
      const hourWait = limits && now - limits.hour_start < 3600 && limits.hour_count + delta > 100 ? limits.hour_start + 3600 - now : 0;
      console.warn(JSON.stringify({ event: "thanks_rate_limited", delta }));
      return json({ error: "Too many reactions" }, 429, { "Retry-After": String(Math.max(1, minuteWait, hourWait)) });
    }
    const updated = await incrementThanks(env.DB, resetId, delta);
    if (!updated) return json({ error: "Reset not found" }, 404);
    const push = publishLiveEvent(
      env,
      { type: "thanks_update", resetId: updated.id, thanksCount: updated.thanksCount },
      { purgePaths: ["/api/v1/status"] },
    );
    const pending = scheduleBackground(ctx, push);
    if (pending) await pending;
    return json({ ok: true, ...updated });
  }

  // POST /api/v1/presence — legacy heartbeat fallback; served from LiveHub
  // (0 D1 queries) whenever the Durable Object binding is configured.
  if (pathname === "/api/v1/presence" && request.method === "POST") {
    const parsed = await readJsonBody(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    if (env?.LIVE_HUB) {
      const online = await getLiveOnlineCount(env);
      return json({ ok: true, onlineCount: online });
    }
    const result = await recordPresence(env?.DB, parsed.data.sessionId);
    return json({ ok: true, onlineCount: result.online });
  }

  // POST /api/v1/subscribe/email — subscribe to reset alerts
  if (pathname === "/api/v1/subscribe/email" && request.method === "POST") {
    const parsed = await readJsonBody(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const email = typeof parsed.data.email === "string" ? parsed.data.email.trim() : "";
    const locale = typeof parsed.data.locale === "string" ? parsed.data.locale.slice(0, 10) : "en";
    if (!email || !EMAIL_RE.test(email) || email.length > 254) {
      return json({ error: "Invalid email address" }, 400);
    }

    const normalized = email.trim().toLowerCase();
    const secret = unsubscribeSecret(env);
    const transport = emailTransport(env);

    // Fail closed. No dedicated secret means no signed links; no transport means
    // nothing can ever be delivered. Either way an address stored here could
    // never be verified or served, so do not accept it.
    if (!secret || !transport) {
      return json({ error: "Email alerts are not available right now" }, 503);
    }

    // Abuse controls. Without these the endpoint is an open relay that will
    // mail any address a stranger types in.
    if (env?.DB) {
      const existing = await env.DB.prepare(
        "SELECT confirmed, confirmation_sent_at FROM email_subscriptions WHERE email = ?",
      )
        .bind(normalized)
        .first();

      if (Number(existing?.confirmed) === 1) {
        // Already active. Sending another confirmation would only be noise.
        return json({ ok: true, pendingConfirmation: false }, 200);
      }

      // Fast reject for a repeat submit, before any write. It keeps the common
      // abuse path -- posting one address over and over -- at zero cost and
      // zero rows. Advisory only: the conditional UPDATE below decides.
      const cooldownCutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      if (existing?.confirmation_sent_at && existing.confirmation_sent_at >= cooldownCutoff) {
        return json({ ok: true, pendingConfirmation: true }, 202);
      }
    }

    // Spend the shared hourly budget before creating any state. A request
    // refused here mails nothing, so it must leave no trace: no pending row and
    // no cooldown. Creating the row first let an exhausted hour keep growing
    // email_subscriptions without bound, since only before-the-budget writes
    // create rows and the reservation is what caps them.
    let windowStart = "";
    if (env?.DB) {
      // Conditional increment, not a row count: repeat submits used to slip past
      // a count, and the increment stays correct under concurrency.
      windowStart = new Date(Math.floor(Date.now() / 3600000) * 3600000).toISOString();
      await env.DB.prepare(
        "INSERT OR IGNORE INTO email_send_log (window_start, sent) VALUES (?, 0)",
      )
        .bind(windowStart)
        .run();
      const reservation = await env.DB.prepare(
        "UPDATE email_send_log SET sent = sent + 1 WHERE window_start = ? AND sent < 100",
      )
        .bind(windowStart)
        .run();
      if (Number(reservation?.meta?.changes || 0) === 0) {
        return json({ error: "Too many subscription attempts right now" }, 429);
      }
    }

    // The row must exist before the claim below; a first-time address has none.
    await addEmailSubscription(env?.DB, { email: normalized, locale, confirmed: 0 });

    if (env?.DB) {
      // The claim is the authority, not the advisory read above: two concurrent
      // requests can both pass the read and both reach here. Only the request
      // that wins the row dispatches mail.
      const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const claim = await env.DB.prepare(
        "UPDATE email_subscriptions SET confirmation_sent_at = ? " +
          "WHERE email = ? AND (confirmation_sent_at IS NULL OR confirmation_sent_at < ?)",
      )
        .bind(new Date().toISOString(), normalized, cutoff)
        .run();
      if (Number(claim?.meta?.changes || 0) === 0) {
        // Lost a race with a request for the same address. This one mails
        // nothing, so it must not spend shared budget: refund the slot.
        await env.DB.prepare(
          "UPDATE email_send_log SET sent = sent - 1 WHERE window_start = ? AND sent > 0",
        )
          .bind(windowStart)
          .run();
        return json({ ok: true, pendingConfirmation: true }, 202);
      }
    }

    const token = await confirmEmailToken(secret, normalized);
    try {
      await sendConfirmationEmail(env, normalized, token);
    } catch {
      // The row stays pending; the visitor can submit again once the cooldown
      // lapses. We keep the claim so a failing mailer cannot be hammered.
      return json({ error: "Could not send the confirmation email" }, 502);
    }

    // 202: accepted, not active. The signed links live only in the mail, so this
    // endpoint never hands a token to an unauthenticated caller.
    return json({ ok: true, pendingConfirmation: true }, 202);
  }

  // GET /api/v1/confirm — renders the confirmation page. Deliberately does NOT
  // change state: mail clients and security scanners prefetch links, and a
  // state-changing GET would let them complete the opt-in on the user's behalf.
  if (pathname === "/api/v1/confirm" && request.method === "GET") {
    const check = await verifyConfirmLink(url, env);
    if (check.error) return htmlPage(check.status, check.error);
    return confirmFormPage(check.email, check.token);
  }

  // POST /api/v1/confirm — the only place a subscription becomes active.
  if (pathname === "/api/v1/confirm" && request.method === "POST") {
    const check = await verifyConfirmLink(url, env);
    if (check.error) return htmlPage(check.status, check.error);
    await confirmEmailSubscription(env?.DB, check.email);
    return htmlPage(
      200,
      "You are subscribed. Antigravity reset alerts will arrive at this address, and every alert email includes a one-click unsubscribe link.",
    );
  }

  // POST /api/v1/subscribe/push — store Web Push subscription
  if (pathname === "/api/v1/subscribe/push" && request.method === "POST") {
    const parsed = await readJsonBody(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const { endpoint, keys, locale = "en" } = parsed.data;
    if (
      typeof endpoint !== "string" ||
      !endpoint.startsWith("https://") ||
      typeof keys?.p256dh !== "string" ||
      typeof keys?.auth !== "string"
    ) {
      return json({ error: "Invalid push subscription payload" }, 400);
    }
    const result = await addPushSubscription(env?.DB, {
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      locale: typeof locale === "string" ? locale.slice(0, 10) : "en",
    });
    return json({ ok: true, ...result }, 201);
  }

  // GET /api/v1/unsubscribe — renders a confirmation form only. Removing the
  // row here would let a mail scanner or link prefetcher unsubscribe someone
  // who never clicked: it is a GET, and HEAD is served by this same path.
  if (pathname === "/api/v1/unsubscribe" && request.method === "GET") {
    const check = await verifyUnsubscribe(
      url.searchParams.get("email"),
      url.searchParams.get("token"),
      env,
    );
    if (check.error) return htmlPage(check.status, check.error);
    return unsubscribeFormPage(check.email, check.token);
  }

  // POST /api/v1/unsubscribe — the only place a subscription is removed.
  // Requires the per-address HMAC token issued at subscribe time: without it a
  // plain form post could unsubscribe any address, and the response must not
  // disclose whether that address was subscribed at all.
  if (pathname === "/api/v1/unsubscribe" && request.method === "POST") {
    const wantsJson = String(request.headers.get("content-type") || "").includes(
      "application/json",
    );
    let email = url.searchParams.get("email") || "";
    let token = url.searchParams.get("token") || "";
    if (wantsJson) {
      const parsed = await readJsonBody(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      email = typeof parsed.data.email === "string" ? parsed.data.email : "";
      token = typeof parsed.data.token === "string" ? parsed.data.token : "";
    }

    const check = await verifyUnsubscribe(email, token, env);
    if (check.error) {
      return wantsJson
        ? json({ error: check.error }, check.status)
        : htmlPage(check.status, check.error);
    }

    await removeEmailSubscription(env?.DB, check.email);
    // Generic response on purpose: revealing `removed` would let anyone probe
    // whether a given address is subscribed.
    return wantsJson
      ? json({ ok: true })
      : htmlPage(200, "You have been unsubscribed. No further reset alerts will be sent.");
  }

  // POST /api/v1/admin/review/resolve — approve or dismiss a pending needs_review item
  if (pathname === "/api/v1/admin/review/resolve" && request.method === "POST") {
    const denied = requireAdmin(request, env);
    if (denied) return denied;
    const parsed = await readJsonBody(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const { eventHash, tweetId = null, action, type = "regular", summary = null, models = null } =
      parsed.data;
    if (!eventHash || (action !== "approve" && action !== "dismiss")) {
      return json({ error: "Provide eventHash and action (approve|dismiss)" }, 400);
    }
    if (action === "approve" && type !== "regular" && type !== "banked") {
      return json({ error: "Provide valid type (regular|banked)" }, 400);
    }
    const resolved = await resolveReviewEvent(env.DB, {
      eventHash,
      tweetId,
      action,
      type,
      summary,
      models,
    });
    if (!resolved || resolved.notFoundPending) {
      return json({ error: "Pending review item not found" }, 404);
    }
    if (resolved.reset) {
      const push = publishLiveEvent(env, {
        type: "status_update",
        resetsChanged: true,
        latestId: resolved.reset.id,
      });
      const pending = scheduleBackground(ctx, push);
      if (pending) await pending;
    }
    return json({ ok: true, ...resolved });
  }

  // GET /api/v1/admin/review — list webhook disagreements held for human review
  if (pathname === "/api/v1/admin/review" && request.method === "GET") {
    const denied = requireAdmin(request, env);
    if (denied) return denied;
    const items = await listReviewEvents(env?.DB, 25);
    return json({ count: items.length, items });
  }

  // POST /api/v1/admin/resets — authenticated manual announcement entry
  if (pathname === "/api/v1/admin/resets" && request.method === "POST") {
    const denied = requireAdmin(request, env);
    if (denied) return denied;
    const parsed = await readJsonBody(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const {
      id,
      tweetId = null,
      timestamp = new Date().toISOString(),
      type = "regular",
      authorHandle = OFFICIAL_ACCOUNTS.leadHandle,
      authorName = OFFICIAL_ACCOUNTS.leadName,
      models = ["Gemini"],
      url: postUrl = OFFICIAL_ACCOUNTS.leadUrl,
      summary,
    } = parsed.data;

    if ((type !== "regular" && type !== "banked") || !summary?.en) {
      return json({ error: "Provide valid type (regular|banked) and summary.en" }, 400);
    }

    const record = await createManualReset(env.DB, {
      id: id || `manual-${Date.now()}`,
      tweetId,
      timestamp: new Date(timestamp).toISOString(),
      type,
      authorHandle,
      authorName,
      models,
      url: postUrl,
      summary,
    });
    const push = publishLiveEvent(env, {
      type: "status_update",
      resetsChanged: true,
      latestId: record.id,
    });
    const pending = scheduleBackground(ctx, push);
    if (pending) await pending;
    return json({ ok: true, reset: record }, 201);
  }

  // GET /api/v1/admin/sponsors/stats — cookieless aggregate outbound sponsor click counts
  if (pathname === "/api/v1/admin/sponsors/stats" && request.method === "GET") {
    const denied = requireAdmin(request, env);
    if (denied) return denied;
    const rawDays = Number(url.searchParams.get("days"));
    const days = Number.isInteger(rawDays) ? rawDays : 30;
    const stats = await getSponsorClickStats(env.DB, { days });
    return json({ ok: true, ...stats });
  }

  // POST /api/v1/admin/translate — run the translation backfill immediately
  // instead of waiting for the next cron tick.
  if (pathname === "/api/v1/admin/translate" && request.method === "POST") {
    const denied = requireAdmin(request, env);
    if (denied) return denied;
    const parsed = await readJsonBody(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const limit = Number.isInteger(parsed.data?.limit) ? parsed.data.limit : 10;
    const result = await translatePendingResets(env, limit);
    return json({ ok: true, ...result });
  }

  return json({ error: "Not found" }, 404);
}
