// Seasonal Christmas effects (Dec 20 through Jan 3 inclusive, local time).
// Atmospheric depth-of-field bokeh snowfall rendered behind content cards,
// zero external dependencies, honors prefers-reduced-motion, and stays
// completely dormant outside the holiday window.

const STORAGE_KEY = "ag_holiday_snow";

/**
 * Active from December 20 through January 3 (inclusive) in the given Date's
 * local calendar.
 * @param {Date} [now]
 */
export function isChristmasSeason(now = new Date()) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) return false;
  const month = now.getMonth(); // 0 = Jan, 11 = Dec
  const day = now.getDate();
  return (month === 11 && day >= 20) || (month === 0 && day <= 3);
}

/**
 * Resolve whether Christmas mode should be enabled in the browser, honoring
 * optional ?holiday=christmas|off preview overrides.
 */
export function resolveHolidayMode(now = new Date(), search = "") {
  try {
    const params = new URLSearchParams(search);
    const override = (params.get("holiday") || "").trim().toLowerCase();
    if (override === "off" || override === "0" || override === "false") return false;
    if (override === "christmas" || override === "xmas" || override === "1") return true;
  } catch {
    // ignore malformed query string
  }
  return isChristmasSeason(now);
}

/**
 * Realistic, soft-bokeh depth-of-field falling snow controller.
 * Uses pre-rendered offscreen soft-glow sprites so every frame is GPU-light
 * and looks naturally atmospheric instead of harsh hard-edged dots or asterisks.
 */
export function createSnowController(canvas, { reducedMotionQuery } = {}) {
  if (!canvas) {
    return {
      isRunning: () => false,
      start: () => {},
      stop: () => {},
      toggle: () => false,
      setTheme: () => {},
      destroy: () => {},
    };
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return {
      isRunning: () => false,
      start: () => {},
      stop: () => {},
      toggle: () => false,
      setTheme: () => {},
      destroy: () => {},
    };
  }

  let width = 0;
  let height = 0;
  let dpr = 1;
  let flakes = [];
  let rafId = null;
  let running = false;
  let lastTs = 0;
  let theme = document.documentElement.getAttribute("data-theme") || "light";

  // Pre-rendered soft radial bokeh sprites (far / mid / foreground soft glow)
  let sprites = [];

  function buildSprites() {
    sprites = [0, 1, 2].map((layer) => {
      const size = layer === 2 ? 40 : layer === 1 ? 26 : 16;
      const off = document.createElement("canvas");
      off.width = size;
      off.height = size;
      const octx = off.getContext("2d");
      if (!octx) return off;
      const half = size / 2;
      const grad = octx.createRadialGradient(half, half, 0, half, half, half);

      if (theme === "dark") {
        // Warm moonlit snow glow on dark background
        if (layer === 2) {
          grad.addColorStop(0, "rgba(255, 250, 240, 0.55)");
          grad.addColorStop(0.45, "rgba(246, 240, 228, 0.22)");
          grad.addColorStop(1, "rgba(246, 240, 228, 0)");
        } else {
          grad.addColorStop(0, "rgba(255, 252, 245, 0.95)");
          grad.addColorStop(0.45, "rgba(246, 240, 228, 0.45)");
          grad.addColorStop(1, "rgba(246, 240, 228, 0)");
        }
      } else {
        // Delicate frosted white core with soft cool winter-blue halo on warm cream
        if (layer === 2) {
          grad.addColorStop(0, "rgba(255, 255, 255, 0.85)");
          grad.addColorStop(0.5, "rgba(186, 214, 232, 0.32)");
          grad.addColorStop(1, "rgba(186, 214, 232, 0)");
        } else {
          grad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
          grad.addColorStop(0.55, "rgba(162, 196, 220, 0.42)");
          grad.addColorStop(1, "rgba(162, 196, 220, 0)");
        }
      }

      octx.fillStyle = grad;
      octx.fillRect(0, 0, size, size);
      return off;
    });
  }

  function targetFlakeCount() {
    if (width <= 640) return 34;
    if (width <= 1200) return 56;
    return 78;
  }

  function makeFlake(randomY = false) {
    // 55% distant fine snow, 33% mid snow, 12% soft foreground bokeh
    const roll = Math.random();
    const layer = roll < 0.55 ? 0 : roll < 0.88 ? 1 : 2;
    const radius =
      layer === 0
        ? 2.2 + Math.random() * 2.0
        : layer === 1
          ? 4.0 + Math.random() * 3.2
          : 7.5 + Math.random() * 5.0;
    const speedY =
      layer === 0
        ? 14 + Math.random() * 14
        : layer === 1
          ? 24 + Math.random() * 18
          : 34 + Math.random() * 20;
    const alpha =
      layer === 0
        ? 0.35 + Math.random() * 0.25
        : layer === 1
          ? 0.5 + Math.random() * 0.3
          : 0.28 + Math.random() * 0.24;

    return {
      layer,
      x: Math.random() * width,
      y: randomY ? Math.random() * height : -radius * 2 - Math.random() * 48,
      r: radius,
      speedY,
      swayAmp: 8 + layer * 8 + Math.random() * 10,
      swayFreq: 0.28 + Math.random() * 0.42,
      phase: Math.random() * Math.PI * 2,
      alpha,
    };
  }

  function resize() {
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const desired = targetFlakeCount();
    while (flakes.length < desired) flakes.push(makeFlake(true));
    if (flakes.length > desired) flakes.length = desired;
  }

  function frame(ts) {
    if (!running) return;
    if (document.visibilityState === "hidden") {
      rafId = null;
      return;
    }
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;

    ctx.clearRect(0, 0, width, height);
    const tSec = ts / 1000;
    // Gentle shared winter breeze so flakes drift cohesively rather than randomly
    const breeze = Math.sin(tSec * 0.22) * 10 + Math.cos(tSec * 0.09) * 5;

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.speedY * dt;
      const localSway = Math.sin(tSec * f.swayFreq + f.phase) * f.swayAmp;
      f.x += (breeze * (0.45 + f.layer * 0.35) + localSway) * dt;

      if (f.y - f.r > height + 16) {
        flakes[i] = makeFlake(false);
        continue;
      }
      if (f.x < -f.r * 2 - 12) f.x = width + f.r;
      if (f.x > width + f.r * 2 + 12) f.x = -f.r;

      const sprite = sprites[f.layer];
      if (!sprite) continue;
      ctx.globalAlpha = f.alpha;
      const size = f.r * 2;
      ctx.drawImage(sprite, f.x - f.r, f.y - f.r, size, size);
    }
    ctx.globalAlpha = 1;

    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true;
    lastTs = 0;
    canvas.hidden = false;
    buildSprites();
    resize();
    if (document.visibilityState !== "hidden") {
      rafId = requestAnimationFrame(frame);
    }
  }

  function stop() {
    running = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    ctx.clearRect(0, 0, width, height);
    canvas.hidden = true;
  }

  function onResize() {
    if (running) resize();
  }

  function onVisibilityChange() {
    if (!running) return;
    if (document.visibilityState === "hidden") {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    } else if (rafId === null) {
      lastTs = 0;
      rafId = requestAnimationFrame(frame);
    }
  }

  window.addEventListener("resize", onResize, { passive: true });
  document.addEventListener("visibilitychange", onVisibilityChange);

  const saved = (() => {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  })();

  const shouldAutoStart =
    saved === "on" || (saved !== "off" && !(reducedMotionQuery && reducedMotionQuery.matches));
  if (shouldAutoStart) {
    start();
  } else {
    canvas.hidden = true;
  }

  return {
    isRunning: () => running,
    start() {
      try {
        localStorage.setItem(STORAGE_KEY, "on");
      } catch {
        // ignore storage restrictions
      }
      start();
    },
    stop() {
      try {
        localStorage.setItem(STORAGE_KEY, "off");
      } catch {
        // ignore storage restrictions
      }
      stop();
    },
    toggle() {
      if (running) {
        this.stop();
      } else {
        this.start();
      }
      return running;
    },
    setTheme(nextTheme) {
      theme = nextTheme || "light";
      buildSprites();
    },
    destroy() {
      stop();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    },
  };
}
