// Seasonal Christmas effects (Dec 20 through Jan 3 inclusive, local time).
// Zero external dependencies, honors prefers-reduced-motion, and stays completely
// dormant outside the holiday window.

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
 * Lightweight, theme-aware falling snow canvas controller.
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

  function targetFlakeCount() {
    if (width <= 640) return 26;
    if (width <= 1200) return 40;
    return 54;
  }

  function makeFlake(randomY = false) {
    const depth = 0.45 + Math.random() * 0.55; // 0.45..1.0
    const isCrystal = Math.random() < 0.32;
    return {
      x: Math.random() * width,
      y: randomY ? Math.random() * height : -12 - Math.random() * 36,
      r: (isCrystal ? 3.2 : 1.9) + depth * (isCrystal ? 2.6 : 2.1),
      speedY: 18 + depth * 32,
      driftAmp: 12 + depth * 22,
      driftFreq: 0.35 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.7,
      angle: Math.random() * Math.PI * 2,
      opacity: 0.28 + depth * 0.36,
      isCrystal,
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

  function drawCrystal(x, y, r, angle, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.lineCap = "round";

    // Subtle ink/ice halo on warm cream light background so snowflakes remain
    // delicately visible without hurting text contrast.
    if (theme === "dark") {
      ctx.strokeStyle = `rgba(246, 240, 228, ${alpha})`;
      ctx.lineWidth = 1.25;
    } else {
      ctx.strokeStyle = `rgba(92, 134, 168, ${Math.min(0.42, alpha * 0.52)})`;
      ctx.lineWidth = 2.2;
      drawStarArms(r);
      ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(0.95, alpha + 0.15)})`;
      ctx.lineWidth = 1.25;
    }
    drawStarArms(r);
    ctx.restore();
  }

  function drawStarArms(r) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      const dx = Math.cos(a) * r;
      const dy = Math.sin(a) * r;
      ctx.moveTo(-dx, -dy);
      ctx.lineTo(dx, dy);
    }
    ctx.stroke();
  }

  function drawDot(x, y, r, alpha) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (theme === "dark") {
      ctx.fillStyle = `rgba(246, 240, 228, ${alpha * 0.85})`;
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.95, alpha + 0.15)})`;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(116, 152, 182, ${alpha * 0.42})`;
      ctx.stroke();
    }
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

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.speedY * dt;
      f.angle += f.spin * dt;
      const swayX = Math.sin(tSec * f.driftFreq + f.phase) * f.driftAmp * dt;
      f.x += swayX;

      if (f.y - f.r > height + 10) {
        flakes[i] = makeFlake(false);
        continue;
      }
      if (f.x < -16) f.x = width + 12;
      if (f.x > width + 16) f.x = -12;

      if (f.isCrystal) {
        drawCrystal(f.x, f.y, f.r, f.angle, f.opacity);
      } else {
        drawDot(f.x, f.y, f.r, f.opacity);
      }
    }

    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true;
    lastTs = 0;
    canvas.hidden = false;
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
    },
    destroy() {
      stop();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    },
  };
}
