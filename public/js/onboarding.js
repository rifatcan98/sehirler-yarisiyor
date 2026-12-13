/**
 * Newcomer onboarding ("Yeni izleyici karşılama", ROADMAP Phase A):
 *  - "Nasıl oynanır?" rules card over the map: always while the board is
 *    empty, then every few minutes for a few seconds;
 *  - rotating how-to lines in the tickers (16:9 join pill, 9:16 ticker);
 *  - one toast at the top edge of the map, by priority:
 *    1. answer to a game question (`chat:message` with `isQuestion`),
 *    2. welcome for viewers entering the LIVE (`viewer:enter`, batched),
 *    3. "şehrini yaz" call-out for viewers without a city (`viewer:callout`).
 *    At most one toast per `welcomeMinIntervalMs`; a takeover alert wins.
 *
 * Everything happens on our own overlay: nothing is posted to TikTok, and
 * a viewer's comment is never quoted (only their name is shown).
 * The pure helpers (rules, WelcomeQueue, format*) touch no DOM at import
 * time and are covered by tests/frontend-helpers.test.js.
 */
import { withDative } from "./hud-controller.js";

/** The game rules, one source for the rules card and the iPad how-to card. */
export const HOW_TO_STEPS = Object.freeze([
  Object.freeze({ icon: "🏙️", title: "Şehrini yaz", text: "Yoruma şehrini ya da plakasını yaz: İzmir, 34", short: "ör. İzmir, 34" }),
  Object.freeze({ icon: "❤️", title: "Beğen", text: "Turdaki ilk beğenin +1 ev, şehirde her 100 beğeni +1 ev", short: "ilk beğeni +1 ev" }),
  Object.freeze({ icon: "🎁", title: "Hediye gönder", text: "Şehrine ev kur: 🌹 +1 · 🍩 +10 · 🦁 +250", short: "şehrine ev kur" }),
  Object.freeze({ icon: "🏆", title: "Kazan", text: "Tur sonunda en çok evi olan şehir şampiyon olur", short: "en çok ev kazanır" }),
]);

/** Short lines that rotate in the tickers. */
export const HOW_TO_TIPS = Object.freeze([
  "1️⃣ Şehrini yaz (İzmir, 34) · 2️⃣ Beğen = +1 ev · 3️⃣ Hediye = ev",
  "❤️ Turdaki ilk beğenin şehrine +1 ev kurar, her 100 beğeni +1 ev",
  "🎁 🌹 Gül +1 · 🍩 Donut +10 · 🌌 Galaksi +60 · 🦁 Aslan +250 ev",
  "➕ Takip et +1 ev · 🔁 Paylaş +1 ev",
  "⛈️ Fırtına -5, ☄️ Meteor -25 ev ile lideri vur · 🛡️ Kalkan 30 sn korur",
  "⏱️ Son 60 saniye 2x Altın Dakika: hediyeler iki kat ev kurar!",
  "🔥 20 sn içinde 3 kişi aynı şehre hediye atarsa 1.5x Takım Ateşi",
]);

export const DEFAULT_ONBOARDING_TIMING = Object.freeze({
  welcomeGatherMs: 1500, // wait a moment so viewers entering together are greeted together
  welcomeMinIntervalMs: 8000, // at most one toast (answer / welcome / call-out) per 8 s
  welcomeVisibleMs: 5000,
  welcomeRepeatAfterMs: 10 * 60 * 1000, // greet the same viewer again after 10 min
  welcomeMaxNames: 2, // "Hoş geldiniz @ali, @ece ve 3 kişi daha!"
  welcomeMaxPending: 50,
  questionRepeatAfterMs: 5 * 60 * 1000, // answer the same viewer again after 5 min
  rulesAfterQuestionMs: 60 * 1000, // a question also shows the rules card (at most once a minute)
  calloutMaxAgeMs: 30 * 1000, // drop a call-out that waited longer than this
  rulesEveryMs: 3 * 60 * 1000, // rules card every 3 min once the game runs
  rulesVisibleMs: 12000,
  ctaTipEveryMs: 8000, // 16:9 join pill rotates its line
  tickerTipEveryMs: 30000, // 9:16 ticker shows a how-to line…
  tickerTipVisibleMs: 7000, // …for 7 s when no event replaced it
});

const MAX_NAME_CHARS = 20;

/** Display name: nickname if set, else @username; long names are cut (emoji-safe). */
export function displayName(viewer) {
  const nick = String(viewer?.nickname || "").trim();
  const user = String(viewer?.username || "").trim();
  const name = nick && nick !== user ? nick : user ? `@${user}` : "";
  const chars = Array.from(name);
  return chars.length > MAX_NAME_CHARS ? `${chars.slice(0, MAX_NAME_CHARS - 1).join("")}…` : name;
}

/**
 * Collects LIVE entries and hands out at most one welcome batch per
 * `minIntervalMs`. Time is passed in, so it is testable without timers.
 */
export class WelcomeQueue {
  constructor(timing = {}) {
    this.timing = { ...DEFAULT_ONBOARDING_TIMING, ...timing };
    this.pending = [];
    this.overflow = 0;
    this.lastShownAt = -Infinity;
    this.greetedAt = new Map(); // username (lower case) → last greeting time
  }

  /** Adds a `viewer:enter` event; returns false when it is skipped. */
  add(event, now) {
    const username = String(event?.username || "").trim();
    if (!username) return false;
    // TikTok handles are case-insensitive ASCII; tr-TR turns "I" into "ı",
    // so fold it back (same rule as the server's usernameKey()).
    const key = username.toLocaleLowerCase("tr-TR").replace(/ı/g, "i");
    const last = this.greetedAt.get(key);
    if (last !== undefined && now - last < this.timing.welcomeRepeatAfterMs) return false;
    if (this.pending.some((p) => p.key === key)) return false;
    this.greetedAt.set(key, now);
    if (this.greetedAt.size > 5000) this.greetedAt.delete(this.greetedAt.keys().next().value);
    if (this.pending.length >= this.timing.welcomeMaxPending) {
      this.overflow += 1;
      return true;
    }
    this.pending.push({
      key,
      username,
      nickname: event.nickname || "",
      city: event.joinedCity?.name || null,
    });
    return true;
  }

  /** The next batch to show, or null (nothing waiting, or shown too recently). */
  next(now) {
    if (this.pending.length === 0) return null;
    if (now - this.lastShownAt < this.timing.welcomeMinIntervalMs) return null;
    const batch = { viewers: this.pending.splice(0, this.pending.length), extra: this.overflow };
    this.overflow = 0;
    this.lastShownAt = now;
    return batch;
  }
}

/** The welcome text for a batch from `WelcomeQueue.next()`. */
export function formatWelcome(batch, maxNames = DEFAULT_ONBOARDING_TIMING.welcomeMaxNames) {
  const viewers = batch?.viewers || [];
  if (viewers.length === 0) return null;
  const total = viewers.length + (batch.extra || 0);
  if (total === 1) {
    const [v] = viewers;
    return v.city
      ? { title: `Tekrar hoş geldin ${displayName(v)}!`, text: `${v.city} takımı seni bekliyor 💪` }
      : { title: `Hoş geldin ${displayName(v)}!`, text: "👉 Şehrini yorumlara yaz, takımına katıl" };
  }
  const shown = viewers.slice(0, maxNames).map(displayName);
  const rest = total - shown.length;
  return {
    title: `Hoş geldiniz ${shown.join(", ")}${rest > 0 ? ` ve ${rest} kişi daha` : ""}!`,
    text: "👉 Şehrinizi yorumlara yazın, takımınıza katılın",
  };
}

/**
 * Answer to a game question, addressed to the viewer (their comment is not
 * quoted). `viewer`: `{ username, nickname, city }` (city = their team).
 */
export function formatQuestionAnswer(viewer) {
  const name = displayName(viewer);
  if (!name) return null;
  return viewer.city
    ? { title: `${name}, ${viewer.city} takımındasın!`, text: `❤️ Beğen ve 🎁 hediye gönder: ${withDative(viewer.city)} ev kurulur` }
    : { title: `${name}, şöyle oynanır:`, text: "1️⃣ Yoruma şehrini yaz (İzmir, 34) · 2️⃣ Beğen · 3️⃣ Hediye gönder = ev" };
}

/** "Şehrini yaz" call-out for viewers who have no city yet (max 3 names). */
export function formatCallout(viewers, maxNames = 3) {
  const names = (Array.isArray(viewers) ? viewers : []).map(displayName).filter(Boolean).slice(0, maxNames);
  if (names.length === 0) return null;
  return names.length === 1
    ? { title: `${names[0]}, şehrini yaz!`, text: "👉 Yoruma şehrini yaz (İzmir, 34), takımına katıl" }
    : { title: `${names.join(", ")}: şehrinizi yazın!`, text: "👉 Yoruma şehrinizi yazın (İzmir, 34), takımınıza katılın" };
}

/** Toast kinds: icon and priority (lower = first). */
export const TOAST_KINDS = Object.freeze({
  question: Object.freeze({ icon: "💬", priority: 1 }),
  welcome: Object.freeze({ icon: "👋", priority: 2 }),
  callout: Object.freeze({ icon: "📣", priority: 3 }),
});

/** Empty board = no city has a house yet (start of a round). */
export function isBoardEmpty(state) {
  const top = Array.isArray(state?.topCities) ? state.topCities : [];
  return !top.some((c) => Number(c?.houses) > 0);
}

/**
 * DOM side. `options`: `{ welcome, howto }` booleans (URL params / panel).
 */
export class Onboarding {
  constructor({ welcome = true, howto = true, timing = {} } = {}) {
    this.timing = { ...DEFAULT_ONBOARDING_TIMING, ...timing };
    this.options = { welcome: Boolean(welcome), howto: Boolean(howto) };
    this.queue = new WelcomeQueue(this.timing);
    this.pendingQuestion = null; // latest unanswered game question
    this.pendingCallout = null; // latest "şehrini yaz" call-out
    this.answeredAt = new Map(); // username key → last answer time
    this.lastRulesShownAt = -Infinity;
    this.boardEmpty = true;
    this.rulesTimer = null;
    this.rulesHideTimer = null;
    this.welcomeTimer = null;
    this.welcomeHideTimer = null;
    this.ctaTimer = null;
    this.tickerTimer = null;
    this.ctaIndex = 0;
    this.tickerIndex = 0;

    this.el = {
      app: document.getElementById("app"),
      rulesCard: document.getElementById("rules-card"),
      rulesSteps: document.getElementById("rules-card-steps"),
      howtoSteps: document.querySelector("#howto-card .howto-steps"),
      welcome: document.getElementById("welcome-toast"),
      welcomeTitle: document.getElementById("welcome-toast-title"),
      welcomeText: document.getElementById("welcome-toast-text"),
      welcomeIcon: document.querySelector("#welcome-toast .welcome-toast__wave"),
      takeover: document.getElementById("takeover-banner"),
      champion: document.getElementById("champion-overlay"),
      ctaText: document.getElementById("join-cta-text"),
      tickerText: document.getElementById("ticker-compact-text"),
    };
    this.ctaDefault = this.el.ctaText?.textContent || "";
    // A takeover alert outranks the welcome toast: end the toast at once.
    if (this.el.takeover && typeof MutationObserver === "function") {
      new MutationObserver(() => {
        if (this.el.takeover.classList.contains("is-visible")) this._hideWelcome();
      }).observe(this.el.takeover, { attributes: true, attributeFilter: ["class"] });
    }
    this._renderSteps();
    this._applyOptions();
  }

  setOptions(options = {}) {
    if (typeof options.welcome === "boolean") this.options.welcome = options.welcome;
    if (typeof options.howto === "boolean") this.options.howto = options.howto;
    this._applyOptions();
  }

  /** Board state from `state:sync` / `city:build` / `city:sabotage` (`topCities`). */
  updateBoard(state) {
    if (!state || !Array.isArray(state.topCities)) return;
    const empty = isBoardEmpty(state);
    if (empty === this.boardEmpty) return;
    this.boardEmpty = empty;
    this._syncRulesCard();
  }

  /** `viewer:enter` from the server. */
  handleViewerEnter(event) {
    if (!this.options.welcome) return;
    if (this.queue.add(event, Date.now())) this._scheduleWelcome(this.timing.welcomeGatherMs);
  }

  /** `chat:message`: answers comments the server marked as game questions. */
  handleChatMessage(message) {
    if (!this.options.welcome || !message?.isQuestion) return;
    const username = String(message.username || "").trim();
    if (!username) return;
    const key = username.toLocaleLowerCase("tr-TR").replace(/ı/g, "i");
    const now = Date.now();
    const last = this.answeredAt.get(key);
    if (last !== undefined && now - last < this.timing.questionRepeatAfterMs) return;
    this.answeredAt.set(key, now);
    if (this.answeredAt.size > 2000) this.answeredAt.delete(this.answeredAt.keys().next().value);
    this.pendingQuestion = { username, nickname: message.nickname || "", city: message.playerCityName || null };
    // The rules card answers in full (not more than once a minute).
    if (now - this.lastRulesShownAt >= this.timing.rulesAfterQuestionMs) this._showRulesBriefly();
    this._scheduleWelcome(0);
  }

  /** `viewer:callout`: viewers who have not picked a city yet. */
  handleCallout(event) {
    if (!this.options.welcome || !Array.isArray(event?.viewers) || event.viewers.length === 0) return;
    this.pendingCallout = { viewers: event.viewers, at: Date.now() };
    this._scheduleWelcome(0);
  }

  // ----- rules card -------------------------------------------------------

  _renderSteps() {
    const { rulesSteps, howtoSteps } = this.el;
    if (rulesSteps) {
      rulesSteps.replaceChildren(
        ...HOW_TO_STEPS.map((s) => {
          const li = document.createElement("li");
          const icon = document.createElement("span");
          icon.className = "rules-card__icon";
          icon.setAttribute("aria-hidden", "true");
          icon.textContent = s.icon;
          const body = document.createElement("span");
          body.className = "rules-card__body";
          const b = document.createElement("b");
          b.textContent = s.title;
          const text = document.createElement("span");
          text.textContent = s.text;
          body.append(b, text);
          li.append(icon, body);
          return li;
        })
      );
    }
    if (howtoSteps) {
      howtoSteps.replaceChildren(
        ...HOW_TO_STEPS.map((s) => {
          const li = document.createElement("li");
          const b = document.createElement("b");
          b.textContent = s.title;
          const span = document.createElement("span");
          span.textContent = s.short;
          li.append(b, span);
          return li;
        })
      );
    }
  }

  _setRulesVisible(visible) {
    const card = this.el.rulesCard;
    if (!card) return;
    card.classList.toggle("is-visible", visible);
    card.setAttribute("aria-hidden", String(!visible));
  }

  _syncRulesCard() {
    clearTimeout(this.rulesHideTimer);
    if (!this.options.howto) {
      this._setRulesVisible(false);
      return;
    }
    // Empty board: the rules stay until the first house is built.
    this._setRulesVisible(this.boardEmpty);
  }

  _showRulesBriefly() {
    if (!this.options.howto || this.boardEmpty) return;
    if (this.el.champion && !this.el.champion.hidden) return;
    this.lastRulesShownAt = Date.now();
    this._setRulesVisible(true);
    clearTimeout(this.rulesHideTimer);
    this.rulesHideTimer = setTimeout(() => this._setRulesVisible(false), this.timing.rulesVisibleMs);
  }

  // ----- tickers ----------------------------------------------------------

  _rotateCta() {
    const el = this.el.ctaText;
    if (!el) return;
    this.ctaIndex = (this.ctaIndex + 1) % (HOW_TO_TIPS.length + 1);
    el.textContent = this.ctaIndex === 0 ? this.ctaDefault : HOW_TO_TIPS[this.ctaIndex - 1];
  }

  _tickerTip() {
    const el = this.el.tickerText;
    if (!el) return;
    const previous = el.textContent;
    const tip = HOW_TO_TIPS[this.tickerIndex % HOW_TO_TIPS.length];
    this.tickerIndex += 1;
    el.textContent = tip;
    el.dataset.tip = "1";
    setTimeout(() => {
      // A live event that replaced the tip in the meantime wins.
      if (el.textContent === tip) el.textContent = previous;
      delete el.dataset.tip;
    }, this.timing.tickerTipVisibleMs);
  }

  // ----- toast (answer / welcome / call-out) -----------------------------

  _hasPendingToast() {
    return Boolean(this.pendingQuestion || this.queue.pending.length > 0 || this.pendingCallout);
  }

  /** The next toast by priority: question answer, welcome, call-out. */
  _nextToast(now) {
    if (this.pendingQuestion) {
      const message = formatQuestionAnswer(this.pendingQuestion);
      this.pendingQuestion = null;
      if (message) {
        this.queue.lastShownAt = now;
        return { kind: "question", ...message };
      }
    }
    const welcome = formatWelcome(this.queue.next(now), this.timing.welcomeMaxNames);
    if (welcome) return { kind: "welcome", ...welcome };
    if (this.pendingCallout) {
      const { viewers, at } = this.pendingCallout;
      this.pendingCallout = null;
      const message = now - at <= this.timing.calloutMaxAgeMs ? formatCallout(viewers) : null;
      if (message) {
        this.queue.lastShownAt = now;
        return { kind: "callout", ...message };
      }
    }
    return null;
  }

  _scheduleWelcome(delay) {
    if (this.welcomeTimer) return;
    this.welcomeTimer = setTimeout(() => {
      this.welcomeTimer = null;
      this._tryShowWelcome();
    }, delay);
  }

  _tryShowWelcome() {
    if (!this.options.welcome || !this.el.welcome) return;
    const busy =
      this.el.welcome.classList.contains("is-visible") ||
      this.el.takeover?.classList.contains("is-visible") ||
      (this.el.champion && !this.el.champion.hidden);
    const now = Date.now();
    const wait = Math.max(0, this.queue.lastShownAt + this.timing.welcomeMinIntervalMs - now);
    if (busy || wait > 0) {
      if (this._hasPendingToast()) this._scheduleWelcome(Math.max(wait, 1000));
      return;
    }
    const message = this._nextToast(now);
    if (!message) return;
    this.el.welcome.dataset.kind = message.kind;
    if (this.el.welcomeIcon) this.el.welcomeIcon.textContent = TOAST_KINDS[message.kind].icon;
    this.el.welcomeTitle.textContent = message.title;
    this.el.welcomeText.textContent = message.text;
    this.el.welcome.hidden = false;
    this.el.welcome.classList.add("is-visible");
    this.el.app?.setAttribute("data-welcome", "1");
    clearTimeout(this.welcomeHideTimer);
    this.welcomeHideTimer = setTimeout(() => this._hideWelcome(), this.timing.welcomeVisibleMs);
  }

  _hideWelcome() {
    clearTimeout(this.welcomeHideTimer);
    if (!this.el.welcome) return;
    this.el.welcome.classList.remove("is-visible");
    this.el.welcome.hidden = true;
    this.el.app?.removeAttribute("data-welcome");
    if (this._hasPendingToast()) this._scheduleWelcome(1000);
  }

  // ----- options ----------------------------------------------------------

  _applyOptions() {
    clearInterval(this.rulesTimer);
    clearInterval(this.ctaTimer);
    clearInterval(this.tickerTimer);
    this.rulesTimer = this.ctaTimer = this.tickerTimer = null;

    if (this.options.howto) {
      this.rulesTimer = setInterval(() => this._showRulesBriefly(), this.timing.rulesEveryMs);
      this.ctaTimer = setInterval(() => this._rotateCta(), this.timing.ctaTipEveryMs);
      this.tickerTimer = setInterval(() => this._tickerTip(), this.timing.tickerTipEveryMs);
    } else if (this.el.ctaText) {
      this.el.ctaText.textContent = this.ctaDefault;
    }
    this._syncRulesCard();

    if (!this.options.welcome && this.el.welcome) {
      clearTimeout(this.welcomeTimer);
      this.welcomeTimer = null;
      this.queue.pending.length = 0;
      this.pendingQuestion = null;
      this.pendingCallout = null;
      this._hideWelcome();
    }
    this.el.app?.setAttribute("data-howto", this.options.howto ? "1" : "0");
  }
}
