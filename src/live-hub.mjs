/**
 * LiveHub Durable Object — WebSocket Hibernation API hub for real-time push
 * updates and zero-D1 live viewer presence.
 *
 * Design notes (Cloudflare Workers / Durable Objects best practices):
 * - Uses `this.ctx.acceptWebSocket(server)` + `this.ctx.getWebSockets()` so
 *   idle connections hibernate with zero billable compute duration.
 * - Configures `setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"))`
 *   so client keepalives are answered at the edge without waking the DO.
 * - Online viewer count is simply `this.ctx.getWebSockets().length`: zero D1
 *   reads, zero D1 writes, zero cron cleanup.
 * - Presence count broadcasts are coalesced via an alarm (1.5s) so bursts of
 *   joins/leaves don't fan out redundant frames, while reset/thanks updates
 *   broadcast immediately.
 */

const PRESENCE_BROADCAST_DELAY_MS = 1500;
const LIVE_HUB_NAME = "global";

export class LiveHub {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.lastBroadcastCount = null;
    if (
      typeof this.ctx?.setWebSocketAutoResponse === "function" &&
      typeof WebSocketRequestResponsePair === "function"
    ) {
      this.ctx.setWebSocketAutoResponse(
        new WebSocketRequestResponsePair("ping", "pong"),
      );
    }
  }

  onlineCount() {
    return this.ctx.getWebSockets().length;
  }

  broadcastJson(payload) {
    const serialized = JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(serialized);
      } catch {
        // Ignore broken sockets; webSocketClose/webSocketError will clean up.
      }
    }
  }

  async schedulePresenceBroadcast() {
    if (typeof this.ctx?.storage?.setAlarm === "function") {
      const existing = await this.ctx.storage.getAlarm?.();
      if (!existing) {
        await this.ctx.storage.setAlarm(Date.now() + PRESENCE_BROADCAST_DELAY_MS);
      }
      return;
    }
    this.flushPresenceBroadcast();
  }

  flushPresenceBroadcast() {
    const count = this.onlineCount();
    if (count === this.lastBroadcastCount) return;
    this.lastBroadcastCount = count;
    this.broadcastJson({ type: "presence", onlineCount: count });
  }

  async alarm() {
    this.flushPresenceBroadcast();
  }

  async fetch(request) {
    const url = new URL(request.url);

    // WebSocket upgrade from browsers: GET /connect
    if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);

      const count = this.onlineCount();
      try {
        server.send(JSON.stringify({ type: "welcome", onlineCount: count }));
      } catch {
        // non-fatal
      }
      await this.schedulePresenceBroadcast();

      return new Response(null, { status: 101, webSocket: client });
    }

    // Internal read: current live viewer count (0 D1 queries)
    if (url.pathname === "/online" && request.method === "GET") {
      return Response.json({ onlineCount: this.onlineCount() });
    }

    // Internal push: broadcast a state change (reset, announcement, thanks)
    if (url.pathname === "/publish" && request.method === "POST") {
      let event;
      try {
        event = await request.json();
      } catch {
        return Response.json({ error: "Invalid JSON" }, { status: 400 });
      }
      if (!event || typeof event !== "object" || typeof event.type !== "string") {
        return Response.json({ error: "Missing event type" }, { status: 400 });
      }
      this.broadcastJson({
        ...event,
        onlineCount: this.onlineCount(),
        pushedAt: new Date().toISOString(),
      });
      return Response.json({ ok: true, deliveredTo: this.onlineCount() });
    }

    return new Response("Expected WebSocket upgrade", { status: 426 });
  }

  async webSocketMessage(_ws, _message) {
    // Routine "ping" frames are handled by setWebSocketAutoResponse without
    // waking the DO. Any other client message is intentionally ignored so the
    // hub stays a read-only broadcast channel.
  }

  async webSocketClose(ws, code, reason) {
    try {
      ws.close(code, reason);
    } catch {
      // already closed
    }
    await this.schedulePresenceBroadcast();
  }

  async webSocketError(ws) {
    try {
      ws.close(1011, "WebSocket error");
    } catch {
      // already closed
    }
    await this.schedulePresenceBroadcast();
  }
}

/**
 * Resolve the singleton LiveHub stub if the Durable Object binding is present.
 * @param {object} env
 */
export function getLiveHubStub(env) {
  const ns = env?.LIVE_HUB;
  if (!ns) return null;
  if (typeof ns.getByName === "function") {
    return ns.getByName(LIVE_HUB_NAME);
  }
  if (typeof ns.idFromName === "function" && typeof ns.get === "function") {
    return ns.get(ns.idFromName(LIVE_HUB_NAME));
  }
  return null;
}

/**
 * Query the live viewer count from LiveHub (zero D1 queries).
 * Returns null if LiveHub is not bound or unreachable.
 * @param {object} env
 * @returns {Promise<number|null>}
 */
export async function getLiveOnlineCount(env) {
  const stub = getLiveHubStub(env);
  if (!stub) return null;
  try {
    const res = await stub.fetch("https://live-hub.internal/online");
    if (!res.ok) return null;
    const data = await res.json();
    return Number.isInteger(data?.onlineCount) ? data.onlineCount : null;
  } catch {
    return null;
  }
}

const DEFAULT_PURGE_PATHS = [
  "/api/v1/status",
  "/api/v1/resets?type=&limit=",
  "/api/v1/badge.svg",
  "/feed.xml",
  "/rss.xml",
];

/**
 * Purge local colo cache entries for public read routes after a mutation.
 * @param {string} siteOrigin
 * @param {string[]} [paths]
 */
export async function purgeEdgeCache(siteOrigin, paths = DEFAULT_PURGE_PATHS) {
  if (typeof caches === "undefined" || !caches?.default?.delete) return;
  const origin = (siteOrigin || "https://antigravity-resets.com").replace(/\/+$/, "");
  await Promise.allSettled(
    paths.map((path) =>
      caches.default.delete(new Request(`${origin}${path}`, { method: "GET" })),
    ),
  );
}

/**
 * Notify connected browsers via LiveHub and purge local colo cache.
 * Designed to be passed to `ctx.waitUntil(...)` so mutations stay fast.
 * @param {object} env
 * @param {object} event
 * @param {{ purgePaths?: string[] }} [options]
 */
export async function publishLiveEvent(env, event, { purgePaths } = {}) {
  const tasks = [purgeEdgeCache(env?.SITE_URL, purgePaths)];
  const stub = getLiveHubStub(env);
  if (stub) {
    tasks.push(
      stub
        .fetch("https://live-hub.internal/publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(event),
        })
        .catch(() => {}),
    );
  }
  await Promise.allSettled(tasks);
}
