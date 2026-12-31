import {
  COPY,
  LANGUAGES,
  LANG_PATHS,
  MONTHS_SHORT,
  WEEKDAYS_SHORT,
  detectLocale,
} from "/assets/i18n.js";
import { buildResetAnswer, resetTypeKey, validResetTimestamp, safeHttpsUrl } from "/assets/live-answer.js";
import {
  buildHeatmapWeeks as buildHeatmapWeeksGrid,
  isHistoryBehindStatus,
  reconcileResetsWithLatest,
} from "/assets/resets-state.js";
import {
  SPONSORS,
  splitSponsorsForRails,
  sponsorHref,
  sponsorTagline,
} from "/assets/sponsors.js";
import { createSnowController, resolveHolidayMode } from "/assets/holiday.js";

const OFFICIAL_ACCOUNTS = {
  leadHandle: "@_mohansolo",
  leadUrl: "https://x.com/_mohansolo",
  telegramUrl: "https://t.me/antigravity_resets_alert",
};

const FALLBACK_AVATAR_SVG =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#FFF9EB"/><ellipse cx="48" cy="52" rx="34" ry="12" fill="none" stroke="#181614" stroke-width="4" transform="rotate(-22 48 52)"/><circle cx="48" cy="48" r="22" fill="#FFD84D" stroke="#181614" stroke-width="4"/><circle cx="41" cy="45" r="3" fill="#181614"/><circle cx="55" cy="45" r="3" fill="#181614"/><path d="M41 55q7 6 14 0" fill="none" stroke="#181614" stroke-width="3.5" stroke-linecap="round"/></svg>`,
  );

// Post text stays in its original language; locale only controls interface copy.
function originalPostText(item) {
  return typeof item?.quoteText === "string" && item.quoteText.trim() ? item.quoteText : "";
}

function getSessionId() {
  let id = sessionStorage.getItem("ag_session_id");
  if (!id) {
    id =
      typeof crypto?.randomUUID === "function"
        ? crypto.randomUUID()
        : `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem("ag_session_id", id);
  }
  return id;
}

const colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");

function getInitialTheme() {
  const saved = localStorage.getItem("ag_theme");
  if (saved === "dark" || saved === "light") return saved;
  return colorSchemeQuery.matches ? "dark" : "light";
}

const state = {
  locale: detectLocale(),
  theme: getInitialTheme(),
  themeExplicit: localStorage.getItem("ag_theme") === "dark" || localStorage.getItem("ag_theme") === "light",
  tzMode: localStorage.getItem("ag_tz_mode") || "local",
  showAll: false,
  resets: null,
  upcomingReset: null,
  stats: {
    latest: null,
    totalResets: 0,
    avgIntervalDays: 0,
    longestWaitDays: 0,
  },
  thanksCount: 0,
  hasLiveData: false,
  browserFeedbackKey: null,
  emailFeedback: null, // { key, value? }
  heroTipLocked: false,
  openFaqIdx: 0,
  scrolledHeatmapOnce: false,
};

let pendingThanksDelta = 0;
let thanksFlushTimer = null;
let thanksInFlight = false;

const els = {
  brandAvatar: document.getElementById("brandAvatar"),
  siteTitle: document.getElementById("siteTitle"),
  homeHeading: document.getElementById("homeHeading"),
  latestSourceLink: document.getElementById("latestSourceLink"),
  heroLinks: document.getElementById("heroLinks"),
  heroGuideLink: document.getElementById("heroGuideLink"),
  heroHistoryLink: document.getElementById("heroHistoryLink"),
  onlineCount: document.getElementById("onlineCount"),
  onlineLabel: document.getElementById("onlineLabel"),
  langBtn: document.getElementById("langBtn"),
  langDropdown: document.getElementById("langDropdown"),
  snowToggleBtn: document.getElementById("snowToggleBtn"),
  themeBtn: document.getElementById("themeBtn"),
  themeIcon: document.getElementById("themeIcon"),
  subtitle: document.getElementById("subtitle"),
  browserAlertBtn: document.getElementById("browserAlertBtn"),
  browserAlertLabel: document.getElementById("browserAlertLabel"),
  telegramLink: document.getElementById("telegramLink"),
  telegramAlertLabel: document.getElementById("telegramAlertLabel"),
  emailAlertBtn: document.getElementById("emailAlertBtn"),
  emailAlertLabel: document.getElementById("emailAlertLabel"),
  tzPtBtn: document.getElementById("tzPtBtn"),
  tzPtLabel: document.getElementById("tzPtLabel"),
  tzLocalBtn: document.getElementById("tzLocalBtn"),
  tzLocalLabel: document.getElementById("tzLocalLabel"),
  mobileTzBtn: document.getElementById("mobileTzBtn"),
  mobileTzLabel: document.getElementById("mobileTzLabel"),
  alertFeedback: document.getElementById("alertFeedback"),
  emailForm: document.getElementById("emailForm"),
  emailInput: document.getElementById("emailInput"),
  emailSubmitBtn: document.getElementById("emailSubmitBtn"),
  emailStatus: document.getElementById("emailStatus"),
  upcomingBanner: document.getElementById("upcomingBanner"),
  upcomingBadge: document.getElementById("upcomingBadge"),
  upcomingCountdown: document.getElementById("upcomingCountdown"),
  upcomingTitle: document.getElementById("upcomingTitle"),
  upcomingQuote: document.getElementById("upcomingQuote"),
  upcomingUpdates: document.getElementById("upcomingUpdates"),
  upcomingMeta: document.getElementById("upcomingMeta"),
  upcomingLink: document.getElementById("upcomingLink"),
  heroCard: document.getElementById("heroCard"),
  particleLayer: document.getElementById("particleLayer"),
  latestKicker: document.getElementById("latestKicker"),
  latestRelative: document.getElementById("latestRelative"),
  liveAnswer: document.getElementById("liveAnswer"),
  resetTypeBtn: document.getElementById("resetTypeBtn"),
  resetTypeTip: document.getElementById("resetTypeTip"),
  latestExact: document.getElementById("latestExact"),
  thanksBtn: document.getElementById("thanksBtn"),
  thanksLabel: document.getElementById("thanksLabel"),
  thanksCount: document.getElementById("thanksCount"),
  thanksFeedback: document.getElementById("thanksFeedback"),
  holidayTreeBtn: document.getElementById("holidayTreeBtn"),
  holidaySnowCanvas: document.getElementById("holidaySnowCanvas"),
  statResetsLabel: document.getElementById("statResetsLabel"),
  statResetsVal: document.getElementById("statResetsVal"),
  statAvgLabel: document.getElementById("statAvgLabel"),
  statAvgShortLabel: document.getElementById("statAvgShortLabel"),
  statAvgVal: document.getElementById("statAvgVal"),
  statLongestLabel: document.getElementById("statLongestLabel"),
  statLongestVal: document.getElementById("statLongestVal"),
  tipCornerLabel: document.getElementById("tipCornerLabel"),
  cliTipTitle: document.getElementById("cliTipTitle"),
  cliTipDesc: document.getElementById("cliTipDesc"),
  sponsorInline: document.getElementById("sponsorInline"),
  sponsorRailLeft: document.getElementById("sponsorRailLeft"),
  sponsorRailRight: document.getElementById("sponsorRailRight"),
  historyHeading: document.getElementById("historyHeading"),
  legendRegular: document.getElementById("legendRegular"),
  legendBankedBtn: document.getElementById("legendBankedBtn"),
  legendBanked: document.getElementById("legendBanked"),
  bankedLegendTip: document.getElementById("bankedLegendTip"),
  legendNone: document.getElementById("legendNone"),
  heatmapAxis: document.getElementById("heatmapAxis"),
  heatmapScroll: document.getElementById("heatmapScroll"),
  heatmapGrid: document.getElementById("heatmapGrid"),
  cellTooltip: document.getElementById("cellTooltip"),
  announcementsHeading: document.getElementById("announcementsHeading"),
  announcementsSub: document.getElementById("announcementsSub"),
  announcementsList: document.getElementById("announcementsList"),
  toggleAllBtn: document.getElementById("toggleAllBtn"),
  faqHeading: document.getElementById("faqHeading"),
  faqList: document.getElementById("faqList"),
  footerLangs: document.getElementById("footerLangs"),
  footerDisclaimer: document.getElementById("footerDisclaimer"),
  apiDocsLink: document.getElementById("apiDocsLink"),
  guideLink: document.getElementById("guideLink"),
  historyLink: document.getElementById("historyLink"),
  sponsorDialog: document.getElementById("sponsorDialog"),
  sponsorDialogTitle: document.getElementById("sponsorDialogTitle"),
  sponsorDialogDesc: document.getElementById("sponsorDialogDesc"),
  sponsorDialogNote: document.getElementById("sponsorDialogNote"),
  closeSponsorBtn: document.getElementById("closeSponsorBtn"),
};

els.brandAvatar.addEventListener("error", () => {
  els.brandAvatar.src = FALLBACK_AVATAR_SVG;
});

function t() {
  return COPY[state.locale] || COPY.en;
}

function getRelativeParts(isoString) {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 1000));
  const mins = Math.floor(diffSec / 60);
  const hours = Math.floor(diffSec / 3600);
  const days = Math.floor(diffSec / 86400);
  if (days >= 1) return { unit: "day", value: days };
  if (hours >= 1) return { unit: "hour", value: hours };
  if (mins >= 1) return { unit: "minute", value: mins };
  return { unit: "justNow", value: 0 };
}

function formatRelative(isoString) {
  if (!isoString) return "";
  const parts = getRelativeParts(isoString);
  const rel = t().relative;
  if (parts.unit === "justNow") return rel.justNow;
  return rel[parts.unit](parts.value);
}

function formatTimestamp(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (!Number.isFinite(date.getTime())) return "";
  const timeZone =
    state.tzMode === "pt"
      ? "America/Los_Angeles"
      : Intl.DateTimeFormat().resolvedOptions().timeZone;
  const loc = state.locale === "en" ? "en-US" : state.locale;
  const formatted = new Intl.DateTimeFormat(loc, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
  return state.tzMode === "pt" ? `${formatted} PT` : formatted;
}

function formatShortDate(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const loc = state.locale === "en" ? "en-US" : state.locale;
  return new Intl.DateTimeFormat(loc, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function buildHeatmapWeeks(resets) {
  return buildHeatmapWeeksGrid(resets, { tzMode: state.tzMode });
}

function applyTheme({ persist = false } = {}) {
  document.documentElement.setAttribute("data-theme", state.theme);
  if (persist) {
    localStorage.setItem("ag_theme", state.theme);
  }
  // Mobile browsers paint the address bar with this; a dark page under a pale
  // bar looks broken.
  const themeMetas = document.querySelectorAll('meta[name="theme-color"]');
  const barColor = state.theme === "dark" ? "#151311" : "#fff4dd";
  themeMetas.forEach((meta) => {
    meta.removeAttribute("media");
    meta.setAttribute("content", barColor);
  });
  if (state.theme === "dark") {
    els.themeIcon.innerHTML =
      '<circle cx="12" cy="12" r="4.5"></circle><path d="M12 2v2.2M12 19.8V22M4.93 4.93l1.55 1.55M17.52 17.52l1.55 1.55M2 12h2.2M19.8 12H22M4.93 19.07l1.55-1.55M17.52 6.48l1.55-1.55"></path>';
  } else {
    els.themeIcon.innerHTML =
      '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>';
  }
  snowController?.setTheme(state.theme);
}

const isHolidaySeason = resolveHolidayMode(new Date(), window.location.search);
if (isHolidaySeason) {
  document.documentElement.dataset.holiday = "christmas";
} else {
  delete document.documentElement.dataset.holiday;
}

function buildSponsorCardEl(sponsor, { placement, compact = false }) {
  const c = t();
  const a = document.createElement("a");
  a.className = compact ? "sponsor-card sponsor-card--compact" : "sponsor-card";
  a.href = sponsorHref(sponsor, { placement, locale: state.locale });
  a.target = "_blank";
  a.rel = "sponsored noopener";
  a.dataset.sponsorSlug = sponsor.slug;
  a.dataset.sponsorPlacement = placement;
  if (placement === "inline") {
    a.dataset.sponsorSlot = "inline";
  }

  const badge = document.createElement("span");
  badge.className = "sponsor-label";
  badge.textContent = c.sponsorBadge || "Sponsor";

  const logoWrap = document.createElement("span");
  logoWrap.className = "sponsor-logo";
  const img = document.createElement("img");
  img.src = sponsor.logoUrl;
  img.alt = "";
  img.width = 40;
  img.height = 40;
  img.loading = "lazy";
  img.decoding = "async";
  logoWrap.appendChild(img);

  const copyWrap = document.createElement("span");
  copyWrap.className = "sponsor-copy";
  const title = document.createElement("strong");
  title.textContent = sponsor.name;
  const desc = document.createElement("span");
  desc.textContent = sponsorTagline(sponsor, state.locale);
  copyWrap.append(title, desc);

  a.append(badge, logoWrap, copyWrap);
  return a;
}

function buildAdvertiseCardEl({ compact = false } = {}) {
  const c = t();
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = compact
    ? "sponsor-card sponsor-card--advertise sponsor-card--compact"
    : "sponsor-card sponsor-card--advertise";
  btn.dataset.action = "open-sponsor-dialog";

  const mark = document.createElement("span");
  mark.className = "sponsor-advertise-mark";
  mark.setAttribute("aria-hidden", "true");
  mark.textContent = "+";

  const copyWrap = document.createElement("span");
  copyWrap.className = "sponsor-copy";
  const title = document.createElement("strong");
  title.textContent = c.advertiseTitle;
  const desc = document.createElement("span");
  desc.textContent = c.advertiseDesc;
  copyWrap.append(title, desc);

  btn.append(mark, copyWrap);
  return btn;
}

function renderSponsors() {
  const c = t();
  const { left, right, hasOpenSlot } = splitSponsorsForRails(SPONSORS);

  if (els.sponsorInline) {
    els.sponsorInline.setAttribute("aria-label", c.sponsoredProductAria || "Sponsored product");
    const nodes = SPONSORS.map((sponsor) =>
      buildSponsorCardEl(sponsor, { placement: "inline", compact: true }),
    );
    if (hasOpenSlot) nodes.push(buildAdvertiseCardEl({ compact: true }));
    els.sponsorInline.replaceChildren(...nodes);
    els.sponsorInline.hidden = nodes.length === 0;
  }

  if (els.sponsorRailLeft) {
    els.sponsorRailLeft.setAttribute("aria-label", c.sponsoredProductsAria || "Sponsored products");
    const nodes = left.map((sponsor) =>
      buildSponsorCardEl(sponsor, { placement: "rail_left", compact: false }),
    );
    els.sponsorRailLeft.replaceChildren(...nodes);
    els.sponsorRailLeft.hidden = nodes.length === 0;
  }

  if (els.sponsorRailRight) {
    els.sponsorRailRight.setAttribute("aria-label", c.sponsoredProductsAria || "Sponsored products");
    const nodes = [];
    if (hasOpenSlot) nodes.push(buildAdvertiseCardEl({ compact: right.length > 0 }));
    for (const sponsor of right) {
      nodes.push(buildSponsorCardEl(sponsor, { placement: "rail_right", compact: false }));
    }
    els.sponsorRailRight.replaceChildren(...nodes);
    els.sponsorRailRight.hidden = nodes.length === 0;
  }
}

function resolveInlinePlacement() {
  return window.matchMedia("(min-width: 1024px)").matches ? "inline_desktop" : "inline_mobile";
}

function trackClientSponsorClick(slug, placement) {
  try {
    window.dispatchEvent(
      new CustomEvent("antigravity:sponsor_click", {
        detail: { slug, placement, locale: state.locale },
      }),
    );
    window.umami?.track?.("Sponsor clicked", { sponsor: slug, placement, locale: state.locale });
    window.plausible?.("Sponsor clicked", { props: { sponsor: slug, placement, locale: state.locale } });
    window.posthog?.capture?.("sponsor_clicked", { sponsor: slug, placement, locale: state.locale });
  } catch {
    // optional client analytics must never block outbound navigation
  }
}

function syncHolidayControls() {
  if (!isHolidaySeason) return;
  const c = t();
  if (els.holidayTreeBtn) {
    const tip = c.holidayTreeTip || "Click to light up the holiday tree";
    els.holidayTreeBtn.setAttribute("aria-label", tip);
    els.holidayTreeBtn.setAttribute("title", tip);
  }
  if (els.snowToggleBtn && snowController) {
    const active = snowController.isRunning();
    const label = active ? c.holidaySnowOn || "Pause snowfall" : c.holidaySnowOff || "Let it snow";
    els.snowToggleBtn.setAttribute("aria-pressed", String(active));
    els.snowToggleBtn.setAttribute("aria-label", label);
    els.snowToggleBtn.setAttribute("title", label);
    els.snowToggleBtn.classList.toggle("is-snow-active", active);
  }
}

function renderLangControls() {
  els.langDropdown.innerHTML = "";
  els.footerLangs.innerHTML = "";
  for (const lang of LANGUAGES) {
    const isCurrent = lang.code === state.locale;
    const href = LANG_PATHS[lang.code] || "/";

    // Plain anchors that navigate for real. A client-side switch would leave
    // the server-rendered <title>, canonical and JSON-LD describing the old
    // locale, so the address bar and the document head would disagree.
    const opt = document.createElement("a");
    opt.className = "lang-option";
    opt.href = href;
    opt.hreflang = lang.code;
    opt.setAttribute("role", "menuitem");
    opt.setAttribute("aria-current", String(isCurrent));

    const labelSpan = document.createElement("span");
    labelSpan.textContent = lang.label;
    opt.appendChild(labelSpan);

    if (isCurrent) {
      const check = document.createElement("span");
      check.className = "lang-check";
      check.textContent = "✓";
      check.setAttribute("aria-hidden", "true");
      opt.appendChild(check);
    }

    els.langDropdown.appendChild(opt);

    const footerBtn = document.createElement("a");
    footerBtn.className = "footer-lang-btn";
    footerBtn.href = href;
    footerBtn.hreflang = lang.code;
    footerBtn.setAttribute("aria-current", String(isCurrent));
    footerBtn.textContent = lang.label;
    els.footerLangs.appendChild(footerBtn);
  }
}

function showCellTooltip(targetEl, cellData) {
  const c = t();
  const dateLabel = formatShortDate(cellData.key);
  const tzTag = state.tzMode === "pt" ? " (PT)" : "";

  els.cellTooltip.innerHTML = "";

  const dateLine = document.createElement("div");
  dateLine.className = "cell-tip-date";
  dateLine.textContent = `${dateLabel}${tzTag}`;
  els.cellTooltip.appendChild(dateLine);

  if (cellData.reset) {
    const titleLine = document.createElement("div");
    titleLine.className = "cell-tip-title";
    const baseTitle =
      cellData.reset.type === "banked" ? c.tipBankedTitle : c.tipRegularTitle;
    titleLine.textContent =
      cellData.resets.length > 1
        ? `${cellData.resets.length} ${c.tipMultiSuffix}`
        : baseTitle;

    const rawText = originalPostText(cellData.reset) || c.viewOnX;
    const bodyLine = document.createElement("div");
    bodyLine.className = "cell-tip-body";
    bodyLine.textContent = rawText;
    bodyLine.style.whiteSpace = "pre-wrap";

    const hintLine = document.createElement("div");
    hintLine.className = "cell-tip-date";
    hintLine.style.marginTop = "5px";
    hintLine.textContent = c.tipClickHint;

    els.cellTooltip.append(titleLine, bodyLine, hintLine);
  } else {
    const quietLine = document.createElement("div");
    quietLine.className = "cell-tip-title";
    quietLine.textContent = c.tipQuietTitle;
    els.cellTooltip.appendChild(quietLine);
  }

  els.cellTooltip.hidden = false;
  const rect = targetEl.getBoundingClientRect();
  const tipWidth = els.cellTooltip.offsetWidth;
  const centerX = rect.left + rect.width / 2;
  const clampedX = Math.max(
    tipWidth / 2 + 12,
    Math.min(window.innerWidth - tipWidth / 2 - 12, centerX),
  );
  els.cellTooltip.style.left = `${clampedX}px`;
  els.cellTooltip.style.top = `${rect.top - 10}px`;
}

function hideCellTooltip() {
  els.cellTooltip.hidden = true;
}

function renderHeatmap() {
  if (!state.resets) return;
  const c = t();
  const weeks = buildHeatmapWeeks(state.resets);
  const months = MONTHS_SHORT[state.locale] || MONTHS_SHORT.en;
  const weekdays = WEEKDAYS_SHORT[state.locale] || WEEKDAYS_SHORT.en;

  // Pinned left axis outside the horizontal scroll track
  els.heatmapAxis.innerHTML = "";
  const axisSpacer = document.createElement("span");
  els.heatmapAxis.appendChild(axisSpacer);
  for (let row = 0; row < 7; row++) {
    const lbl = document.createElement("span");
    lbl.textContent = row === 1 || row === 3 || row === 5 ? weekdays[row] : "";
    els.heatmapAxis.appendChild(lbl);
  }

  const monthRow = document.createElement("div");
  monthRow.className = "heatmap-months";

  let lastMonth = -1;
  weeks.forEach((week, idx) => {
    const label = document.createElement("span");
    const m = week[0].month;
    if (m !== lastMonth && (idx === 0 || week[0].dayOfMonth <= 14 || idx > 1)) {
      label.textContent = months[m];
      lastMonth = m;
    }
    monthRow.appendChild(label);
  });

  const body = document.createElement("div");
  body.className = "heatmap-body";

  for (let row = 0; row < 7; row++) {
    weeks.forEach((week) => {
      const cellData = week[row];
      const dateLabel = formatShortDate(cellData.key);
      let cell;

      if (cellData.reset) {
        cell = document.createElement("a");
        cell.href = cellData.reset.url;
        cell.target = "_blank";
        cell.rel = "noopener noreferrer";
        cell.className = `heat-cell ${
          cellData.reset.type === "banked" ? "is-banked" : "is-reset"
        }`;
        cell.setAttribute(
          "aria-label",
          `${dateLabel}: ${originalPostText(cellData.reset) || c.viewOnX}`,
        );
      } else {
        // A day without a reset is decoration, not a control. Rendering it as
        // a button added ~180 focusable nodes that do nothing on click and
        // failed the 24px touch-target check; the announcement list already
        // carries every fact this grid visualizes.
        cell = document.createElement("div");
        cell.className = "heat-cell";
        cell.setAttribute("aria-hidden", "true");
        if (cellData.isFuture) cell.classList.add("is-future");
        if (cellData.isToday) cell.classList.add("is-today");
      }

      if (!cellData.isFuture) {
        cell.addEventListener("mouseenter", () => showCellTooltip(cell, cellData));
        cell.addEventListener("mouseleave", hideCellTooltip);
        // Only links are keyboard reachable, so only they can fire focus.
        if (cell.tagName === "A") {
          cell.addEventListener("focus", () => showCellTooltip(cell, cellData));
          cell.addEventListener("blur", hideCellTooltip);
        }
      }

      body.appendChild(cell);
    });
  }

  els.heatmapGrid.innerHTML = "";
  els.heatmapGrid.style.setProperty("--weeks", String(weeks.length));
  els.heatmapGrid.appendChild(monthRow);
  els.heatmapGrid.appendChild(body);

  if (!state.scrolledHeatmapOnce) {
    state.scrolledHeatmapOnce = true;
    requestAnimationFrame(() => {
      els.heatmapScroll.scrollLeft = els.heatmapScroll.scrollWidth;
    });
  }
}

function renderAnnouncements() {
  if (!state.resets) return;
  const c = t();
  const visible = state.showAll ? state.resets : state.resets.slice(0, 3);
  els.announcementsList.innerHTML = "";

  visible.forEach((item, idx) => {
    const row = document.createElement("article");
    row.className = "bubble-row";
    row.id = `reset-${item.id}`;

    const avatarWrap = document.createElement("div");
    avatarWrap.className = "bubble-avatar";
    const img = document.createElement("img");
    img.src = els.brandAvatar.src || "/assets/varun-avatar.webp";
    img.alt = item.authorName;
    img.addEventListener("error", () => {
      img.src = FALLBACK_AVATAR_SVG;
    });
    avatarWrap.appendChild(img);

    const card = document.createElement("div");
    card.className = "bubble-card";

    const meta = document.createElement("div");
    meta.className = "bubble-meta";

    const ago = document.createElement("span");
    ago.className = "bubble-ago";
    ago.textContent = formatRelative(item.timestamp);

    const exact = document.createElement("time");
    exact.className = "bubble-date";
    exact.dateTime = item.timestamp;
    exact.textContent = formatTimestamp(item.timestamp);

    meta.append(ago, exact);

    const translated = item.textI18n && item.textI18n[state.locale];
    if (translated) {
      const badge = document.createElement("span");
      badge.className = "bubble-translated";
      badge.textContent = c.autoTranslated;
      meta.append(badge);
    }

    const text = document.createElement("p");
    text.className = "bubble-text";
    text.textContent = translated || originalPostText(item) || c.viewOnX;
    text.style.whiteSpace = "pre-wrap";

    const foot = document.createElement("div");
    foot.className = "bubble-footer";

    const author = document.createElement("span");
    author.className = "bubble-author";
    author.textContent = `${item.authorName} (${item.authorHandle})`;

    const link = document.createElement("a");
    link.className = "x-link";
    link.href = item.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = `${c.viewOnX} →`;

    foot.append(author, link);
    card.append(meta, text, foot);
    row.append(avatarWrap, card);
    els.announcementsList.appendChild(row);

    // Mirror codex-resets.com: place a quick "Show fewer" control right after the 3rd item when expanded
    if (state.showAll && idx === 2 && state.resets.length > 3) {
      const collapseRow = document.createElement("div");
      collapseRow.className = "inline-collapse-row";
      const quickBtn = document.createElement("button");
      quickBtn.type = "button";
      quickBtn.className = "pill-btn";
      quickBtn.textContent = `${c.showFewer} ↑`;
      quickBtn.addEventListener("click", () => {
        state.showAll = false;
        renderAnnouncements();
      });
      collapseRow.appendChild(quickBtn);
      els.announcementsList.appendChild(collapseRow);
    }
  });

  if (state.resets.length <= 3) {
    els.toggleAllBtn.hidden = true;
  } else {
    els.toggleAllBtn.hidden = false;
    els.toggleAllBtn.textContent = state.showAll
      ? `${c.showFewer} ↑`
      : `${c.showAllPrefix} ${state.resets.length} ${c.showAllSuffix}`;
  }
}

function syncFaqOpenState() {
  const items = els.faqList.querySelectorAll(".faq-item");
  items.forEach((wrap, idx) => {
    const isOpen = state.openFaqIdx === idx;
    const btn = wrap.querySelector(".faq-trigger");
    const body = wrap.querySelector(".faq-body");
    if (btn) btn.setAttribute("aria-expanded", String(isOpen));
    if (body) {
      body.classList.toggle("is-open", isOpen);
      body.inert = !isOpen;
    }
  });
}

function renderFaq() {
  const c = t();
  const liveAnswer = els.liveAnswer.textContent;
  const existing = els.faqList.querySelectorAll(".faq-item");

  // Update existing SSR/client FAQ nodes in place so clicks and live status
  // updates never destroy DOM nodes, preserving smooth accordion transitions
  // and preventing mobile Safari paint flickers.
  if (existing.length === c.faqs.length && els.faqList.dataset.faqBound === "1") {
    c.faqs.forEach((item, idx) => {
      const wrap = existing[idx];
      const qSpan = wrap.querySelector(".faq-trigger > span:first-child");
      const ans = wrap.querySelector(".faq-answer");
      if (qSpan) qSpan.textContent = item.q;
      if (ans) ans.textContent = idx === 0 ? liveAnswer || item.a : item.a;
    });
    syncFaqOpenState();
    return;
  }

  els.faqList.innerHTML = "";
  c.faqs.forEach((item, idx) => {
    const isOpen = state.openFaqIdx === idx;
    const wrap = document.createElement("div");
    wrap.className = "faq-item";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "faq-trigger";
    btn.setAttribute("aria-expanded", String(isOpen));

    const qSpan = document.createElement("span");
    qSpan.textContent = item.q;
    const icon = document.createElement("span");
    icon.className = "faq-icon";
    icon.textContent = "+";
    icon.setAttribute("aria-hidden", "true");
    btn.append(qSpan, icon);

    const body = document.createElement("div");
    body.className = `faq-body${isOpen ? " is-open" : ""}`;
    body.inert = !isOpen;
    const bodyInner = document.createElement("div");
    bodyInner.className = "faq-body-inner";
    const ans = document.createElement("p");
    ans.className = "faq-answer";
    ans.textContent = idx === 0 ? liveAnswer || item.a : item.a;
    bodyInner.appendChild(ans);
    if (item.sources?.length) {
      const sources = document.createElement("p");
      sources.className = "faq-answer faq-sources";
      item.sources.forEach(({ label, url }, index) => {
        if (index > 0) sources.append(" · ");
        const link = document.createElement("a");
        link.className = "text-link";
        link.href = url; // Fixed, first-party-maintained source URLs from locale copy.
        link.textContent = label;
        sources.appendChild(link);
      });
      bodyInner.appendChild(sources);
    }
    body.appendChild(bodyInner);

    btn.addEventListener("click", () => {
      state.openFaqIdx = state.openFaqIdx === idx ? -1 : idx;
      syncFaqOpenState();
    });

    wrap.append(btn, body);
    els.faqList.appendChild(wrap);
  });
  els.faqList.dataset.faqBound = "1";
}

let liveAnswerSnapshot = null;

function updateLiveAnswer(answer) {
  if (els.liveAnswer.textContent === answer) return;
  els.liveAnswer.textContent = answer;
  const firstFaq = els.faqList.querySelector(".faq-answer");
  if (firstFaq) firstFaq.textContent = answer;
  const schema = document.querySelector('script[type="application/ld+json"]');
  if (!schema) return;

  const data = JSON.parse(schema.textContent);
  const faq = data["@graph"]?.find((item) => item["@type"] === "FAQPage");
  const firstAnswer = faq?.mainEntity?.[0]?.acceptedAnswer;
  if (firstAnswer) {
    firstAnswer.text = answer;
    schema.textContent = JSON.stringify(data);
  }
}

function renderFeedbackMessages() {
  const c = t();
  if (state.browserFeedbackKey && c[state.browserFeedbackKey]) {
    els.alertFeedback.hidden = false;
    els.alertFeedback.textContent = c[state.browserFeedbackKey];
  } else {
    els.alertFeedback.hidden = true;
  }

  if (state.emailFeedback) {
    els.emailStatus.hidden = false;
    const msg = c[state.emailFeedback.key] || "";
    els.emailStatus.textContent = state.emailFeedback.value
      ? `${msg} ${state.emailFeedback.value}`
      : msg;
  } else {
    els.emailStatus.hidden = true;
  }
}

// Clean per-click floating sticker burst + per-digit rolling counter matching codex-resets.com
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const snowController = isHolidaySeason
  ? createSnowController(els.holidaySnowCanvas, { reducedMotionQuery })
  : null;

function renderAnimatedCount(value, animate = true) {
  const formatted = Number(value).toLocaleString();
  const chars = Array.from(formatted);
  const existing = Array.from(els.thanksCount.children);
  const shouldAnimate = animate && !reducedMotionQuery.matches;

  const makeSpan = (ch, changing = false) => {
    const s = document.createElement("span");
    s.className = changing ? "t-digit is-changing" : "t-digit";
    s.textContent = ch;
    return s;
  };

  if (existing.length === chars.length && existing.length > 0) {
    chars.forEach((ch, idx) => {
      if (existing[idx].textContent !== ch) {
        const next = makeSpan(ch, shouldAnimate);
        existing[idx].replaceWith(next);
      }
    });
  } else {
    els.thanksCount.innerHTML = "";
    chars.forEach((ch) => els.thanksCount.appendChild(makeSpan(ch, false)));
  }
}

function spawnStickerBurst(customPool = null) {
  if (reducedMotionQuery.matches) return;
  const c = t();
  const defaultPool = isHolidaySeason
    ? ["+1", "🙏", "🎄", "🎁", "❄️", "🔔", c.thanksBurstWord || "thx", "avatar", "avatar"]
    : ["+1", "🙏", c.thanksBurstWord || "thx", "🧡", "avatar", "avatar"];
  const pool = customPool || defaultPool;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  const isAvatar = pick === "avatar";

  const el = document.createElement("span");
  el.className = "reset-plea-burst";
  if (isAvatar) {
    el.classList.add("reset-plea-burst--avatar");
    const img = document.createElement("img");
    img.src = els.brandAvatar.src || "/assets/varun-avatar.webp";
    img.alt = "";
    img.decoding = "async";
    img.draggable = false;
    el.appendChild(img);
  } else {
    el.textContent = pick;
  }

  // Float higher (-86px to -138px) and smoother (1.08s cubic-bezier) straight from the button center
  const bx = Math.round(Math.random() * 88 - 44);
  const by = -86 - Math.round(Math.random() * 52);
  const rot = Math.round(Math.random() * 28 - 14);
  const size = isAvatar
    ? 38 + Math.round(Math.random() * 5)
    : 18 + Math.round(Math.random() * 6);

  el.style.setProperty("--burst-x", `${bx}px`);
  el.style.setProperty("--burst-y", `${by}px`);
  el.style.setProperty("--burst-rotate", `${rot}deg`);
  el.style.setProperty("--burst-size", `${size}px`);

  els.particleLayer.appendChild(el);
  while (els.particleLayer.childElementCount > 14) {
    els.particleLayer.firstElementChild?.remove();
  }
  el.addEventListener("animationend", () => el.remove(), { once: true });
}

async function flushThanks() {
  const latest = state.stats.latest;
  if (!latest || pendingThanksDelta <= 0 || thanksInFlight) return;
  const deltaToSend = Math.min(pendingThanksDelta, 10);
  pendingThanksDelta -= deltaToSend;
  thanksInFlight = true;
  try {
    const res = await fetch("/api/v1/thanks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resetId: latest.id, delta: deltaToSend }),
    });
    if (!res.ok) {
      state.thanksCount = Math.max(0, state.thanksCount - deltaToSend - pendingThanksDelta);
      pendingThanksDelta = 0;
      renderAnimatedCount(state.thanksCount, false);
      els.thanksFeedback.textContent = res.status === 429 ? t().thanksRateLimited : t().thanksFailed;
      els.thanksFeedback.hidden = false;
      if (res.status === 429) {
        els.thanksBtn.disabled = true;
        const seconds = Math.min(3600, Math.max(1, Number(res.headers.get("Retry-After")) || 60));
        setTimeout(() => { els.thanksBtn.disabled = false; els.thanksFeedback.hidden = true; }, seconds * 1000);
      }
      return;
    }
    const data = await res.json();
    state.thanksCount = data.thanksCount + pendingThanksDelta;
    renderAnimatedCount(state.thanksCount, false);
    els.thanksFeedback.hidden = true;
  } catch {
    state.thanksCount = Math.max(0, state.thanksCount - deltaToSend - pendingThanksDelta);
    pendingThanksDelta = 0;
    renderAnimatedCount(state.thanksCount, false);
    els.thanksFeedback.textContent = t().thanksFailed;
    els.thanksFeedback.hidden = false;
  } finally {
    thanksInFlight = false;
    if (pendingThanksDelta > 0) flushThanks();
  }
}

function formatUtcShort(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${hh}:${mm} UTC`;
}

function formatFutureCountdown(iso) {
  const c = t();
  if (!iso) return "";
  const diffMs = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diffMs)) return "";
  if (diffMs <= 60 * 1000) return c.upcomingSoon;
  const totalMin = Math.round(diffMs / 60000);
  if (totalMin < 60) {
    return state.locale === "en"
      ? `${c.upcomingInPrefix} ${totalMin}m`
      : `${c.upcomingInPrefix} ${totalMin}m`;
  }
  const hrs = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (hrs < 48) {
    return remMin > 0
      ? `${c.upcomingInPrefix} ${hrs}h ${remMin}m`
      : `${c.upcomingInPrefix} ${hrs}h`;
  }
  const days = Math.round(hrs / 24);
  return `${c.upcomingInPrefix} ${days}${c.daysSuffix}`;
}

function renderUpcomingBanner() {
  const ann = state.upcomingReset;
  if (!els.upcomingBanner) return;
  if (!ann) {
    els.upcomingBanner.hidden = true;
    return;
  }
  const c = t();
  const isWatch = ann.status === "possible";
  els.upcomingBanner.hidden = false;
  els.upcomingBanner.classList.toggle("is-watch", isWatch);
  els.upcomingBadge.textContent = isWatch ? c.upcomingWatchBadge : c.upcomingExpectedBadge;
  els.upcomingCountdown.textContent = ann.expectedBy ? formatFutureCountdown(ann.expectedBy) : "";

  const utcLabel = ann.expectedBy ? formatUtcShort(ann.expectedBy) : "";
  if (isWatch) {
    els.upcomingTitle.textContent = utcLabel
      ? `${c.upcomingPossibleByPrefix} ${utcLabel}`
      : c.upcomingPossiblePlain;
  } else {
    els.upcomingTitle.textContent = utcLabel
      ? `${c.upcomingExpectedByPrefix} ${utcLabel}`
      : c.upcomingExpectedTba;
  }

  const authorShort =
    ann.authorHandle === "@_mohansolo"
      ? "Varun"
      : ann.authorHandle === "@_anshulr"
        ? "Anshul"
        : ann.authorName || ann.authorHandle;
  const mainQuote = originalPostText(ann);
  els.upcomingQuote.textContent = mainQuote ? `${mainQuote} - ${authorShort}` : c.viewOnX;
  els.upcomingQuote.style.whiteSpace = "pre-wrap";

  const updates = Array.isArray(ann.updates) ? ann.updates : [];
  if (updates.length > 0) {
    els.upcomingUpdates.hidden = false;
    els.upcomingUpdates.innerHTML = "";
    for (const upd of updates) {
      const label = document.createElement("div");
      label.className = "upcoming-update-label";
      label.textContent = c.upcomingUpdateLabel;
      const bq = document.createElement("blockquote");
      bq.className = "upcoming-quote";
      const uShort =
        upd.authorHandle === "@_mohansolo"
          ? "Varun"
          : upd.authorName || upd.authorHandle || authorShort;
      const updateQuote = originalPostText(upd);
      bq.textContent = updateQuote ? `${updateQuote} - ${uShort}` : c.viewOnX;
      bq.style.whiteSpace = "pre-wrap";
      els.upcomingUpdates.append(label, bq);
    }
  } else {
    els.upcomingUpdates.hidden = true;
    els.upcomingUpdates.innerHTML = "";
  }

  els.upcomingMeta.textContent = ann.expectedBy
    ? `${formatTimestamp(ann.expectedBy)} · ${ann.authorHandle}`
    : `${formatTimestamp(ann.announcedAt)} · ${ann.authorHandle}`;
  els.upcomingLink.href = ann.url || OFFICIAL_ACCOUNTS.leadUrl;
  els.upcomingLink.textContent = `${c.viewOnX} →`;
}

function render() {
  const c = t();
  const latest = state.stats.latest;

  document.documentElement.lang = state.locale;
  els.siteTitle.textContent = c.siteName;
  els.homeHeading.textContent = c.homeHeading;
  els.heroGuideLink.textContent = c.guideLink;
  els.heroHistoryLink.textContent = c.historyLink;
  els.heroGuideLink.href = state.locale === "en" ? "/guide" : `/${state.locale}/guide`;
  els.heroHistoryLink.href = state.locale === "en" ? "/history" : `/${state.locale}/history`;
  els.latestSourceLink.textContent = c.latestSource;
  els.heroLinks.setAttribute("aria-label", c.heroNavLabel);
  els.onlineLabel.textContent = c.hereNow;

  els.subtitle.innerHTML = `${c.subtitlePrefix} <a href="${OFFICIAL_ACCOUNTS.leadUrl}" target="_blank" rel="noopener noreferrer">${OFFICIAL_ACCOUNTS.leadHandle}</a> ${c.subtitleSuffix}`;

  els.browserAlertLabel.textContent = c.alertsBrowser;
  els.telegramAlertLabel.textContent = c.alertsTelegram;
  els.emailAlertLabel.textContent = c.alertsEmail;
  els.telegramLink.href = OFFICIAL_ACCOUNTS.telegramUrl;

  els.tzPtLabel.textContent = c.tzVarun;
  els.tzLocalLabel.textContent = c.tzLocal;
  els.tzPtBtn.setAttribute("aria-pressed", String(state.tzMode === "pt"));
  els.tzLocalBtn.setAttribute("aria-pressed", String(state.tzMode === "local"));
  els.mobileTzLabel.textContent = state.tzMode === "pt" ? c.tzVarun : c.tzLocal;
  // The accessible name must contain the visible label, otherwise a screen
  // reader announces something the sighted helper text does not show.
  els.mobileTzBtn.setAttribute(
    "aria-label",
    `${c.tzSwitch}: ${els.mobileTzLabel.textContent}`,
  );

  els.emailInput.placeholder = c.emailPlaceholder;
  els.emailSubmitBtn.textContent = c.emailBtn;

  els.latestKicker.textContent = c.latestKicker;
  // Preserve SSR evidence if the status request fails before hydration.
  if (state.hasLiveData) {
    const valid = validResetTimestamp(latest, Date.now(), liveAnswerSnapshot?.snapshotAt);
    const key = resetTypeKey(valid ? latest : null);
    els.resetTypeBtn.textContent = c[key];
    els.resetTypeTip.textContent = c[key + "Tip"];
    els.latestRelative.textContent = valid ? formatRelative(latest.timestamp) : "—";
    els.latestExact.textContent = valid ? formatTimestamp(latest.timestamp) : "";
    if (valid) els.latestExact.setAttribute("datetime", latest.timestamp);
    else els.latestExact.removeAttribute("datetime");
    const source = valid ? safeHttpsUrl(latest.url) : "";
    if (source) els.latestSourceLink.href = source;
    else els.latestSourceLink.removeAttribute("href");
    els.latestSourceLink.hidden = !source;
  }

  els.thanksLabel.textContent = c.thanksBtn;

  els.statResetsLabel.textContent = c.statResets;
  els.statAvgLabel.textContent = c.statAvg;
  els.statAvgShortLabel.textContent = c.statAvgShort;
  els.statLongestLabel.textContent = c.statLongest;
  if (state.hasLiveData) {
    renderAnimatedCount(state.thanksCount, false);
    els.statResetsVal.textContent = String(state.stats.totalResets);
    els.statAvgVal.textContent = `${Number(state.stats.avgIntervalDays).toFixed(1)}${c.daysSuffix}`;
    els.statLongestVal.textContent = `${Number(state.stats.longestWaitDays).toFixed(1)}${c.daysSuffix}`;
  }

  els.tipCornerLabel.textContent = c.sponsorLabel;
  els.cliTipTitle.textContent = c.cliTipTitle;
  els.cliTipDesc.textContent = c.cliTipDesc;
  renderSponsors();
  syncHolidayControls();

  els.historyHeading.textContent = c.historyHeading;
  els.legendRegular.textContent = c.legendRegular;
  els.legendBanked.textContent = c.legendBanked;
  els.bankedLegendTip.textContent = c.legendBankedTip;
  els.legendNone.textContent = c.legendNone;

  els.announcementsHeading.textContent = c.announcementsHeading;
  els.announcementsSub.textContent = c.announcementsSub;
  els.faqHeading.textContent = c.faqHeading;

  els.footerDisclaimer.textContent = c.footerDisclaimer;
  els.apiDocsLink.textContent = c.apiDocsLink;
  els.guideLink.textContent = c.guideLink;
  els.guideLink.href = state.locale === "en" ? "/guide" : `/${state.locale}/guide`;
  els.historyLink.textContent = c.historyLink;
  els.historyLink.href =
    state.locale === "en" ? "/history" : `/${state.locale}/history`;

  els.sponsorDialogTitle.textContent = c.advertiseModalTitle;
  els.sponsorDialogDesc.textContent = c.advertiseModalDesc;
  els.sponsorDialogNote.textContent = c.advertiseModalNote;
  els.closeSponsorBtn.textContent = c.close;

  renderFeedbackMessages();
  renderUpcomingBanner();
  renderLangControls();
  renderHeatmap();
  renderAnnouncements();
  renderFaq();
}

let lastKnownLatestId = null;
let lastKnownTotalResets = null;
let lastFetchedResets = null;
const SYNC_RETRY_DELAYS_MS = [5000, 12000, 20000];
let historyResyncTimer = null;
let historyResyncAttempt = 0;
let statusResyncTimer = null;
let statusResyncAttempt = 0;
let expectedStatusLatestId = null;

function clearHistoryResync() {
  clearTimeout(historyResyncTimer);
  historyResyncTimer = null;
  historyResyncAttempt = 0;
}

function scheduleHistoryResync() {
  if (historyResyncTimer || historyResyncAttempt >= SYNC_RETRY_DELAYS_MS.length) return;
  if (document.visibilityState === "hidden") return;
  const delay = SYNC_RETRY_DELAYS_MS[historyResyncAttempt];
  historyResyncAttempt += 1;
  historyResyncTimer = setTimeout(() => {
    historyResyncTimer = null;
    fetchResetHistory().catch(() => {});
  }, delay);
}

function clearStatusResync() {
  clearTimeout(statusResyncTimer);
  statusResyncTimer = null;
  statusResyncAttempt = 0;
  expectedStatusLatestId = null;
}

function scheduleStatusResync(targetLatestId) {
  if (!targetLatestId) return;
  if (expectedStatusLatestId !== targetLatestId) {
    clearTimeout(statusResyncTimer);
    statusResyncTimer = null;
    statusResyncAttempt = 0;
    expectedStatusLatestId = targetLatestId;
  }
  if (statusResyncTimer || statusResyncAttempt >= SYNC_RETRY_DELAYS_MS.length) return;
  if (document.visibilityState === "hidden") return;
  const delay = SYNC_RETRY_DELAYS_MS[statusResyncAttempt];
  statusResyncAttempt += 1;
  statusResyncTimer = setTimeout(() => {
    statusResyncTimer = null;
    syncFromLiveUpdate({ expectedLatestId: expectedStatusLatestId, resetsChanged: true }).catch(
      () => {},
    );
  }, delay);
}

function setOnlineCount(count) {
  if (Number.isInteger(count) && count >= 0) {
    els.onlineCount.textContent = String(count);
  }
}

async function fetchLiveStatus() {
  const statusRes = await fetch("/api/v1/status", {
    cache: "no-cache",
    headers: { Accept: "application/json" },
  });
  if (!statusRes.ok) {
    throw new Error("Failed to load live reset data");
  }

  const statusData = await statusRes.json();
  if (!statusData || typeof statusData !== "object" || !("latest" in statusData)) {
    throw new Error("Invalid live reset status");
  }

  const nextLatest = statusData.latest;
  const totalResets = statusData.stats?.totalResets ?? state.resets?.length ?? 0;
  const resetsChanged =
    (lastKnownLatestId !== null && nextLatest?.id && nextLatest.id !== lastKnownLatestId) ||
    (lastKnownTotalResets !== null && totalResets !== lastKnownTotalResets);
  liveAnswerSnapshot = { latest: nextLatest, snapshotAt: statusData.generatedAt };
  const liveAnswer = buildResetAnswer(liveAnswerSnapshot, state.locale);
  state.upcomingReset = statusData.upcomingReset || null;
  if (
    lastKnownLatestId &&
    nextLatest?.id &&
    nextLatest.id !== lastKnownLatestId &&
    "Notification" in window &&
    Notification.permission === "granted"
  ) {
    const c = t();
    const label = nextLatest.type === "banked" ? c.typeBanked : c.typeRegular;
    const body = originalPostText(nextLatest) || c.viewOnX;
    try {
      const n = new Notification(`${c.siteName}: ${label}`, {
        body,
        icon: "/favicon.png",
      });
      n.onclick = () => {
        window.focus();
        if (nextLatest.url) window.open(nextLatest.url, "_blank", "noopener,noreferrer");
      };
    } catch {
      // non-fatal
    }
  }
  if (nextLatest?.id) {
    lastKnownLatestId = nextLatest.id;
  }
  lastKnownTotalResets = totalResets;

  state.stats = {
    latest: nextLatest,
    totalResets,
    avgIntervalDays: statusData.stats?.avgIntervalDays ?? 0,
    longestWaitDays: statusData.stats?.longestWaitDays ?? 0,
  };
  if (Array.isArray(state.resets)) {
    state.resets = reconcileResetsWithLatest(state.resets, validResetTimestamp(nextLatest, Date.now(), liveAnswerSnapshot.snapshotAt) ? nextLatest : null);
  }
  state.thanksCount =
    (statusData.thanksCount ?? state.stats.latest?.thanksCount ?? 0) + pendingThanksDelta;
  if (Number.isInteger(statusData.onlineCount)) {
    setOnlineCount(statusData.onlineCount);
  }
  state.hasLiveData = true;
  updateLiveAnswer(liveAnswer);
  render();

  if (expectedStatusLatestId && nextLatest?.id === expectedStatusLatestId) {
    clearStatusResync();
  }
  if (isHistoryBehindStatus(lastFetchedResets, state.stats)) {
    scheduleHistoryResync();
  } else if (Array.isArray(lastFetchedResets)) {
    clearHistoryResync();
  }
  return { resetsChanged, latestId: nextLatest?.id || null };
}

async function fetchResetHistory() {
  const response = await fetch("/api/v1/resets", {
    cache: "no-cache",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) return;

  const data = await response.json();
  if (!Array.isArray(data.resets)) return;

  lastFetchedResets = data.resets;
  state.resets = reconcileResetsWithLatest(data.resets, validResetTimestamp(state.stats.latest, Date.now(), liveAnswerSnapshot?.snapshotAt) ? state.stats.latest : null);
  renderHeatmap();
  renderAnnouncements();

  if (isHistoryBehindStatus(lastFetchedResets, state.stats)) {
    scheduleHistoryResync();
  } else {
    clearHistoryResync();
  }
}

async function syncFromLiveUpdate({ expectedLatestId = null, resetsChanged = false } = {}) {
  const result = await fetchLiveStatus();
  if (resetsChanged || result.resetsChanged || isHistoryBehindStatus(lastFetchedResets, state.stats)) {
    await fetchResetHistory();
  }
  if (expectedLatestId && result.latestId !== expectedLatestId) {
    scheduleStatusResync(expectedLatestId);
  }
}

// Push-only live channel backed by the Cloudflare Durable Object WebSocket
// Hibernation API (/api/v1/live). No HTTP polling — ever.
let liveSocket = null;
let wsPingTimer = null;
let wsReconnectTimer = null;
let wsReconnectAttempt = 0;
let wsHasConnectedOnce = false;

function scheduleReconnect() {
  if (wsReconnectTimer || document.visibilityState === "hidden") return;
  const baseMs = Math.min(60000, 2000 * 2 ** wsReconnectAttempt);
  const jitterMs = Math.floor(Math.random() * 1500);
  wsReconnectAttempt = Math.min(wsReconnectAttempt + 1, 5);
  wsReconnectTimer = setTimeout(() => {
    wsReconnectTimer = null;
    if (document.visibilityState !== "hidden") {
      connectLiveSocket();
    }
  }, baseMs + jitterMs);
}

function connectLiveSocket() {
  if (typeof WebSocket === "undefined") return;
  if (
    liveSocket &&
    (liveSocket.readyState === WebSocket.OPEN ||
      liveSocket.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }

  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  let ws;
  try {
    ws = new WebSocket(`${proto}//${location.host}/api/v1/live`);
  } catch {
    return;
  }
  liveSocket = ws;

  ws.addEventListener("open", () => {
    const isReconnect = wsHasConnectedOnce;
    wsHasConnectedOnce = true;
    wsReconnectAttempt = 0;
    clearInterval(wsPingTimer);
    // "ping" is auto-answered with "pong" at Cloudflare's edge without waking
    // the hibernating Durable Object.
    wsPingTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send("ping");
        } catch {
          // close event will handle reconnect
        }
      }
    }, 45000);
    // Catch up after a drop/sleep in case a reset landed while disconnected.
    if (isReconnect) {
      syncFromLiveUpdate({ expectedLatestId: expectedStatusLatestId }).catch(() => {});
    }
  });

  ws.addEventListener("message", (event) => {
    if (event.data === "pong") return;
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;

    if (Number.isInteger(msg.onlineCount)) {
      setOnlineCount(msg.onlineCount);
    }
    if (msg.type === "thanks_update") {
      if (
        Number.isInteger(msg.thanksCount) &&
        (!msg.resetId || msg.resetId === state.stats.latest?.id)
      ) {
        state.thanksCount = msg.thanksCount + pendingThanksDelta;
        renderAnimatedCount(state.thanksCount, true);
      }
      return;
    }
    if (msg.type === "status_update") {
      syncFromLiveUpdate({
        expectedLatestId: msg.latestId || null,
        resetsChanged: Boolean(msg.resetsChanged),
      }).catch(() => {});
    }
  });

  const handleDisconnect = () => {
    clearInterval(wsPingTimer);
    wsPingTimer = null;
    if (liveSocket === ws) liveSocket = null;
    scheduleReconnect();
  };

  ws.addEventListener("close", handleDisconnect);
  ws.addEventListener("error", () => {
    try {
      ws.close();
    } catch {
      // non-fatal
    }
  });
}

// Event bindings
els.themeBtn.addEventListener("click", () => {
  state.theme = state.theme === "dark" ? "light" : "dark";
  state.themeExplicit = true;
  applyTheme({ persist: true });
});

colorSchemeQuery.addEventListener?.("change", (event) => {
  if (state.themeExplicit) return;
  state.theme = event.matches ? "dark" : "light";
  applyTheme({ persist: false });
});

els.langBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const open = !els.langDropdown.hidden;
  els.langDropdown.hidden = open;
  els.langBtn.setAttribute("aria-expanded", String(!open));
});

document.addEventListener("click", (e) => {
  if (!els.langDropdown.hidden && !els.langDropdown.contains(e.target) && e.target !== els.langBtn) {
    els.langDropdown.hidden = true;
    els.langBtn.setAttribute("aria-expanded", "false");
  }
  if (state.heroTipLocked && e.target !== els.resetTypeBtn && !els.resetTypeTip.contains(e.target)) {
    state.heroTipLocked = false;
    els.resetTypeTip.hidden = true;
    els.resetTypeBtn.setAttribute("aria-expanded", "false");
  }
});

// Hero reset explanation tooltip: supports hover, focus, AND click cleanly above trigger
els.resetTypeBtn.addEventListener("mouseenter", () => {
  els.resetTypeTip.hidden = false;
  els.resetTypeBtn.setAttribute("aria-expanded", "true");
});
els.resetTypeBtn.addEventListener("mouseleave", () => {
  if (!state.heroTipLocked) {
    els.resetTypeTip.hidden = true;
    els.resetTypeBtn.setAttribute("aria-expanded", "false");
  }
});
els.resetTypeBtn.addEventListener("focus", () => {
  els.resetTypeTip.hidden = false;
  els.resetTypeBtn.setAttribute("aria-expanded", "true");
});
els.resetTypeBtn.addEventListener("blur", () => {
  if (!state.heroTipLocked) {
    els.resetTypeTip.hidden = true;
    els.resetTypeBtn.setAttribute("aria-expanded", "false");
  }
});
els.resetTypeBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  state.heroTipLocked = !state.heroTipLocked;
  els.resetTypeTip.hidden = !state.heroTipLocked;
  els.resetTypeBtn.setAttribute("aria-expanded", String(state.heroTipLocked));
});

// Banked (in development) legend hover/focus/click tooltip
els.legendBankedBtn.addEventListener("mouseenter", () => {
  els.bankedLegendTip.hidden = false;
});
els.legendBankedBtn.addEventListener("mouseleave", () => {
  els.bankedLegendTip.hidden = true;
});
els.legendBankedBtn.addEventListener("focus", () => {
  els.bankedLegendTip.hidden = false;
});
els.legendBankedBtn.addEventListener("blur", () => {
  els.bankedLegendTip.hidden = true;
});
els.legendBankedBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  els.bankedLegendTip.hidden = !els.bankedLegendTip.hidden;
});

els.tzPtBtn.addEventListener("click", () => {
  state.tzMode = "pt";
  localStorage.setItem("ag_tz_mode", "pt");
  render();
});

els.tzLocalBtn.addEventListener("click", () => {
  state.tzMode = "local";
  localStorage.setItem("ag_tz_mode", "local");
  render();
});

els.mobileTzBtn.addEventListener("click", () => {
  state.tzMode = state.tzMode === "pt" ? "local" : "pt";
  localStorage.setItem("ag_tz_mode", state.tzMode);
  render();
});

// Crisp codex-resets.com-exact multi-click thanks interaction
let pleadTimer = null;
els.thanksBtn.addEventListener("click", () => {
  if (!state.stats.latest || els.thanksBtn.disabled) return;
  state.thanksCount += 1;
  pendingThanksDelta += 1;
  renderAnimatedCount(state.thanksCount, true);

  els.thanksBtn.classList.remove("is-pleading");
  void els.thanksBtn.offsetHeight;
  els.thanksBtn.classList.add("is-pleading");
  clearTimeout(pleadTimer);
  pleadTimer = setTimeout(() => els.thanksBtn.classList.remove("is-pleading"), 280);

  spawnStickerBurst();

  clearTimeout(thanksFlushTimer);
  thanksFlushTimer = setTimeout(flushThanks, pendingThanksDelta >= 10 ? 0 : 260);
});

els.browserAlertBtn.addEventListener("click", async () => {
  if (!("Notification" in window)) {
    state.browserFeedbackKey = "browserPushUnsupported";
    renderFeedbackMessages();
    return;
  }
  try {
    const result = await Notification.requestPermission();
    state.browserFeedbackKey =
      result === "granted" ? "browserPushGranted" : "browserPushDenied";
  } catch {
    state.browserFeedbackKey = "browserPushUnsupported";
  }
  renderFeedbackMessages();
});

els.emailAlertBtn.addEventListener("click", () => {
  const nextOpen = els.emailForm.hidden;
  els.emailForm.hidden = !nextOpen;
  els.emailAlertBtn.setAttribute("aria-expanded", String(nextOpen));
  els.emailAlertBtn.classList.toggle("is-pink-active", nextOpen);
  if (nextOpen) els.emailInput.focus();
});

els.emailForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const val = els.emailInput.value.trim();
  if (!val || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
    state.emailFeedback = { key: "emailInvalid" };
    renderFeedbackMessages();
    return;
  }
  try {
    const res = await fetch("/api/v1/subscribe/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: val, locale: state.locale }),
    });
    if (!res.ok) throw new Error("Subscribe failed");
    const payload = await res.json().catch(() => ({}));
    // 202 means a confirmation email went out and nothing is active yet.
    state.emailFeedback = payload.pendingConfirmation
      ? { key: "emailPending" }
      : { key: "emailSuccess", value: val };
    els.emailInput.value = "";
  } catch {
    state.emailFeedback = { key: "emailError" };
  }
  renderFeedbackMessages();
});

els.toggleAllBtn.addEventListener("click", () => {
  state.showAll = !state.showAll;
  renderAnnouncements();
});

// Sponsor dialogs (desktop right rail + mobile inline) and outbound placement refinement
document.addEventListener("click", (e) => {
  const trigger = e.target instanceof Element ? e.target.closest('[data-action="open-sponsor-dialog"]') : null;
  if (trigger) {
    els.sponsorDialog.showModal();
    return;
  }
  const sponsorLink = e.target instanceof Element ? e.target.closest("a[data-sponsor-slug]") : null;
  if (sponsorLink) {
    const slug = sponsorLink.dataset.sponsorSlug;
    let placement = sponsorLink.dataset.sponsorPlacement || "inline";
    if (sponsorLink.dataset.sponsorSlot === "inline") {
      placement = resolveInlinePlacement();
      sponsorLink.href = sponsorHref({ slug }, { placement, locale: state.locale });
      sponsorLink.dataset.sponsorPlacement = placement;
    }
    trackClientSponsorClick(slug, placement);
  }
});

// Refine inline placement before middle-click/right-click context menus too
document.addEventListener(
  "pointerdown",
  (e) => {
    const sponsorLink =
      e.target instanceof Element ? e.target.closest('a[data-sponsor-slot="inline"]') : null;
    if (!sponsorLink) return;
    const slug = sponsorLink.dataset.sponsorSlug;
    const placement = resolveInlinePlacement();
    sponsorLink.href = sponsorHref({ slug }, { placement, locale: state.locale });
    sponsorLink.dataset.sponsorPlacement = placement;
  },
  { passive: true },
);

els.closeSponsorBtn.addEventListener("click", () => els.sponsorDialog.close());
els.sponsorDialog.addEventListener("click", (e) => {
  if (e.target === els.sponsorDialog) els.sponsorDialog.close();
});

if (els.snowToggleBtn && snowController) {
  els.snowToggleBtn.addEventListener("click", () => {
    snowController.toggle();
    syncHolidayControls();
  });
}

if (els.holidayTreeBtn && isHolidaySeason) {
  els.holidayTreeBtn.addEventListener("click", () => {
    const lit = !els.holidayTreeBtn.classList.contains("is-lit");
    els.holidayTreeBtn.classList.toggle("is-lit", lit);
    els.holidayTreeBtn.setAttribute("aria-pressed", String(lit));
    const c = t();
    const greeting = c.holidayGreeting || "Merry Xmas!";
    spawnStickerBurst([greeting, "🎄", "⭐"]);
    spawnStickerBurst(["🎁", "❄️", "🔔"]);
  });
}

els.heatmapScroll.addEventListener("scroll", hideCellTooltip, { passive: true });
window.addEventListener("scroll", hideCellTooltip, { passive: true });

applyTheme();
syncHolidayControls();
fetchLiveStatus().catch(() => render());
fetchResetHistory().catch(() => {});
connectLiveSocket();

function refreshAnswerClock() {
  if (!liveAnswerSnapshot) return;
  if (validResetTimestamp(state.stats.latest, Date.now(), liveAnswerSnapshot.snapshotAt)) {
    els.latestRelative.textContent = formatRelative(state.stats.latest.timestamp);
  }
  updateLiveAnswer(buildResetAnswer(liveAnswerSnapshot, state.locale));
}

setInterval(() => {
  if (document.visibilityState !== "hidden") refreshAnswerClock();
}, 30000);

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    refreshAnswerClock();
    if (expectedStatusLatestId && state.stats.latest?.id !== expectedStatusLatestId) {
      syncFromLiveUpdate({ expectedLatestId: expectedStatusLatestId, resetsChanged: true }).catch(
        () => {},
      );
    } else if (isHistoryBehindStatus(lastFetchedResets, state.stats)) {
      fetchResetHistory().catch(() => {});
    }
    if (!liveSocket || liveSocket.readyState === WebSocket.CLOSED) {
      if (wsReconnectTimer) {
        clearTimeout(wsReconnectTimer);
        wsReconnectTimer = null;
      }
      wsReconnectAttempt = 0;
      connectLiveSocket();
    }
  }
});

// Register the service worker for offline assets and push delivery. It never
// caches HTML or API responses, so locale pages and reset data stay live.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
