/**
 * Streamer Control Drawer & Broadcast Tools Controller
 *
 * Wires TikTok Live @username connect/disconnect, Demo Bot toggle + speed,
 * Manual Comment & Manual Gift simulation forms, 16:9 / 9:16 layout switch,
 * OBS background mode (sea / transparent / chroma), TikTok Safe Zone guide,
 * OBS Browser Source URL copy helper, phone broadcast link + QR code,
 * Sound toggle, and Round Reset.
 */

import { encodeQr, qrToSvg } from "./qr-code.js";

export class StreamerPanel {
  constructor({ wsClient, soundFx, initialConfig, onConfigChange } = {}) {
    this.wsClient = wsClient;
    this.soundFx = soundFx;
    this.config = {
      layout: initialConfig?.layout || "16x9",
      bg: initialConfig?.bg || "sea",
      obs: Boolean(initialConfig?.obs),
      safezone: Boolean(initialConfig?.safezone),
      // Newcomer onboarding on screen (onboarding.js): welcome toast, rules.
      welcome: initialConfig?.welcome !== false,
      howto: initialConfig?.howto !== false,
    };
    this.onConfigChange =
      typeof onConfigChange === "function" ? onConfigChange : () => {};

    this.drawerOpen = false;
    this.botEnabled = false;
    this.botSpeed = "normal";
    this.timerRunning = false;
    this.timerDurationSec = 300;
    this.timerAutoRestart = false;
    this.resetArmed = false;
    this.resetArmTimer = null;
    // Public https address of the Cloudflare Tunnel (npm run tunnel), if any.
    this.publicUrl = null;

    this.el = {
      app: document.getElementById("app"),
      drawer: document.getElementById("streamer-drawer"),
      backdrop: document.getElementById("drawer-backdrop"),
      btnDrawerToggle: document.getElementById("btn-drawer-toggle"),
      fabDrawerToggle: document.getElementById("fab-drawer-toggle"),
      btnDrawerClose: document.getElementById("btn-drawer-close"),

      btnLayoutToggle: document.getElementById("btn-layout-toggle"),
      layoutToggleLabel: document.getElementById("layout-toggle-label"),
      btnSoundToggle: document.getElementById("btn-sound-toggle"),
      iconSoundOn: document.getElementById("icon-sound-on"),
      iconSoundOff: document.getElementById("icon-sound-off"),

      formTikTok: document.getElementById("form-tiktok-connect"),
      inputTikTokUser: document.getElementById("input-tiktok-username"),
      btnTikTokConnect: document.getElementById("btn-tiktok-connect"),
      btnTikTokDisconnect: document.getElementById("btn-tiktok-disconnect"),
      tiktokDrawerStatus: document.getElementById("tiktok-drawer-status"),

      btnBotToggle: document.getElementById("btn-bot-toggle"),
      selectBotSpeed: document.getElementById("select-bot-speed"),

      formSimComment: document.getElementById("form-sim-comment"),
      inputSimCommentUser: document.getElementById("input-sim-comment-user"),
      inputSimCommentText: document.getElementById("input-sim-comment-text"),

      formSimGift: document.getElementById("form-sim-gift"),
      inputSimGiftUser: document.getElementById("input-sim-gift-user"),
      inputSimGiftCity: document.getElementById("input-sim-gift-city"),
      selectSimGiftId: document.getElementById("select-sim-gift-id"),
      inputSimGiftCount: document.getElementById("input-sim-gift-count"),

      controlTimerDuration: document.getElementById("control-timer-duration"),
      btnTimerToggle: document.getElementById("btn-timer-toggle"),
      btnTimerFinish: document.getElementById("btn-timer-finish"),
      btnAutoRestart: document.getElementById("btn-auto-restart"),

      controlLayout: document.getElementById("control-layout"),
      controlBg: document.getElementById("control-bg"),
      btnSafezoneToggle: document.getElementById("btn-safezone-toggle"),
      btnWelcomeToggle: document.getElementById("btn-welcome-toggle"),
      btnHowtoToggle: document.getElementById("btn-howto-toggle"),
      inputObsUrl: document.getElementById("input-obs-url"),
      btnCopyObsUrl: document.getElementById("btn-copy-obs-url"),
      publicUrlGroup: document.getElementById("public-url-group"),
      inputPublicUrl: document.getElementById("input-public-url"),
      btnCopyPublicUrl: document.getElementById("btn-copy-public-url"),
      btnGameReset: document.getElementById("btn-game-reset"),

      phoneModeGroup: document.getElementById("phone-mode-group"),
      phoneLinkSource: document.getElementById("phone-link-source"),
      phoneOrient: document.getElementById("phone-orient"),
      phoneQr: document.getElementById("phone-qr"),
      inputPhoneUrl: document.getElementById("input-phone-url"),
      btnCopyPhoneUrl: document.getElementById("btn-copy-phone-url"),
      phoneLinkHint: document.getElementById("phone-link-hint"),
    };

    // Phone broadcast links from GET /api/network (streamer PC only).
    this.network = null;
    this.phoneSource = "lan";
    // TikTok's mobile gaming LIVE streams sideways: landscape by default.
    this.phoneOrient = "landscape";
    this.networkLoading = null;

    this._bindEvents();
    this.applyConfig();
    this.syncSoundIcon();
  }

  _bindEvents() {
    // Drawer open / close
    const toggleDrawer = () => this.setDrawerOpen(!this.drawerOpen);
    this.el.btnDrawerToggle?.addEventListener("click", toggleDrawer);
    this.el.fabDrawerToggle?.addEventListener("click", toggleDrawer);
    this.el.btnDrawerClose?.addEventListener("click", () => this.setDrawerOpen(false));
    this.el.backdrop?.addEventListener("click", () => this.setDrawerOpen(false));

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.drawerOpen) {
        this.setDrawerOpen(false);
      }
    });

    // Header quick layout toggle
    this.el.btnLayoutToggle?.addEventListener("click", () => {
      const next = this.config.layout === "9x16" ? "16x9" : "9x16";
      this.setLayout(next);
    });

    // Sound toggle
    this.el.btnSoundToggle?.addEventListener("click", () => {
      if (!this.soundFx) return;
      const enabled = this.soundFx.toggle();
      try {
        localStorage.setItem("sy_sound", enabled ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      this.syncSoundIcon();
      if (enabled) this.soundFx.playBuild(10);
    });

    // TikTok Connect / Disconnect
    this.el.formTikTok?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const username = (this.el.inputTikTokUser?.value || "").trim().replace(/^@+/, "");
      if (!username) {
        this._setTikTokMessage("Lütfen bir TikTok kullanıcı adı girin.", true);
        return;
      }
      this._setTikTokMessage(`@${username} yayınına bağlanılıyor...`, false);
      if (this.el.btnTikTokConnect) this.el.btnTikTokConnect.disabled = true;
      try {
        await this.wsClient.connectTikTok(username);
      } catch (err) {
        this._setTikTokMessage(err.message || "TikTok bağlantısı başarısız.", true);
      } finally {
        if (this.el.btnTikTokConnect) this.el.btnTikTokConnect.disabled = false;
      }
    });

    this.el.btnTikTokDisconnect?.addEventListener("click", async () => {
      try {
        await this.wsClient.disconnectTikTok();
      } catch (err) {
        this._setTikTokMessage(err.message || "Bağlantı kesilemedi.", true);
      }
    });

    // Demo Bot toggle + speed
    this.el.btnBotToggle?.addEventListener("click", async () => {
      try {
        const res = await this.wsClient.setDemoBot({
          enabled: !this.botEnabled,
          speed: this.el.selectBotSpeed?.value || this.botSpeed,
        });
        if (res?.simulation) this.syncSimulation(res.simulation);
      } catch {
        // ignore
      }
    });

    this.el.selectBotSpeed?.addEventListener("change", async () => {
      const speed = this.el.selectBotSpeed.value;
      this.botSpeed = speed;
      if (this.botEnabled) {
        try {
          const res = await this.wsClient.setDemoBot({ enabled: true, speed });
          if (res?.simulation) this.syncSimulation(res.simulation);
        } catch {
          // ignore
        }
      }
    });

    // Manual Comment Simulator
    this.el.formSimComment?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const username = (this.el.inputSimCommentUser?.value || "izleyici_34").trim();
      const text = (this.el.inputSimCommentText?.value || "").trim();
      if (!text) return;
      try {
        const res = await this.wsClient.simulateComment({ username, text });
        if (res && res.matched === false) {
          this.showNotice(res.message || "Yorumda geçerli bir il bulunamadı.", true);
          return;
        }
        if (this.el.inputSimCommentText) this.el.inputSimCommentText.value = "";
      } catch {
        // refused requests already show a notice
      }
    });

    // Manual Gift Simulator
    this.el.formSimGift?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const username = (this.el.inputSimGiftUser?.value || "insaatci_06").trim();
      const giftId = this.el.selectSimGiftId?.value || "rose";
      const repeatCount = Number(this.el.inputSimGiftCount?.value || 1);
      const cityCode = (this.el.inputSimGiftCity?.value || "").trim();
      try {
        const res = await this.wsClient.simulateGift({ username, giftId, repeatCount, cityCode });
        if (res?.queued) this.showNotice("Tur arası: hediye sıraya alındı, yeni tur başlayınca işlenecek.");
      } catch (err) {
        if (err?.status === 400) this.showNotice(err.message || "Hediye işlenemedi.", true);
      }
    });

    // One-click Quick Gift buttons
    document.querySelectorAll(".quick-gift-btn[data-quick-gift]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const giftId = btn.getAttribute("data-quick-gift") || "rose";
        const username = (this.el.inputSimGiftUser?.value || "mert_34").trim();
        const cityCode = (this.el.inputSimGiftCity?.value || "").trim();
        try {
          await this.wsClient.simulateGift({ username, giftId, repeatCount: 1, cityCode });
        } catch {
          // ignore
        }
      });
    });

    // Segmented Layout controls in drawer
    this.el.controlLayout?.querySelectorAll("[data-set-layout]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.getAttribute("data-set-layout");
        if (next === "16x9" || next === "9x16") {
          this.setLayout(next);
        }
      });
    });

    // Segmented Background controls in drawer
    this.el.controlBg?.querySelectorAll("[data-set-bg]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.getAttribute("data-set-bg");
        if (next === "sea" || next === "transparent" || next === "chroma") {
          this.setBg(next);
        }
      });
    });

    // Safe Zone Guide toggle
    this.el.btnSafezoneToggle?.addEventListener("click", () => {
      this.config.safezone = !this.config.safezone;
      this.applyConfig();
    });

    // Newcomer onboarding toggles (saved for this browser; OBS uses the URL)
    for (const [btn, key, storageKey] of [
      [this.el.btnWelcomeToggle, "welcome", "sy_welcome"],
      [this.el.btnHowtoToggle, "howto", "sy_howto"],
    ]) {
      btn?.addEventListener("click", () => {
        this.config[key] = !this.config[key];
        try {
          localStorage.setItem(storageKey, this.config[key] ? "1" : "0");
        } catch {
          // storage restricted: the toggle still works for this session
        }
        this.applyConfig();
      });
    }

    // Free interaction tests (likes / follow / share)
    document.querySelectorAll(".quick-social-btn[data-quick-social]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const type = btn.getAttribute("data-quick-social") || "like";
        const count = Number(btn.getAttribute("data-count") || 1);
        const username = (this.el.inputSimGiftUser?.value || "mert_34").trim();
        try {
          const res = await this.wsClient.simulateSocial({ username, type, count });
          if (!res?.accepted) {
            this._setGiftStatus(res?.message || "Etkileşim sayılmadı.", true);
          } else if (!res.housesAdded) {
            this._setGiftStatus("Beğeniler şehrin bir sonraki evine sayıldı.", false);
          } else {
            this._setGiftStatus("", false);
          }
        } catch (err) {
          this._setGiftStatus(err.message || "İstek başarısız.", true);
        }
      });
    });

    // Copy OBS Browser Source URL / TikTok LIVE Studio (tunnel) URL
    this.el.btnCopyObsUrl?.addEventListener("click", () => {
      this._copyField(this.el.inputObsUrl, this.el.btnCopyObsUrl, this._buildObsUrl());
    });
    this.el.btnCopyPhoneUrl?.addEventListener("click", () => {
      this._copyField(this.el.inputPhoneUrl, this.el.btnCopyPhoneUrl, "");
    });
    this.el.phoneOrient?.querySelectorAll("[data-phone-orient]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.phoneOrient = btn.getAttribute("data-phone-orient") === "portrait" ? "portrait" : "landscape";
        this._renderPhoneLink();
      });
    });
    this.el.phoneLinkSource?.querySelectorAll("[data-phone-source]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.phoneSource = btn.getAttribute("data-phone-source") === "public" ? "public" : "lan";
        this._renderPhoneLink();
      });
    });

    this.el.btnCopyPublicUrl?.addEventListener("click", () => {
      this._copyField(this.el.inputPublicUrl, this.el.btnCopyPublicUrl, this._buildObsUrl(this.publicUrl, "9x16"));
    });

    // Round Timer duration, start/pause, and finish controls
    this.el.controlTimerDuration?.querySelectorAll("[data-set-duration]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const sec = Number(btn.getAttribute("data-set-duration") || 0);
        try {
          const res = await this.wsClient.configureTimer({ durationSec: sec });
          if (res?.timer) this.syncTimer(res.timer);
        } catch {
          // ignore
        }
      });
    });

    this.el.btnTimerToggle?.addEventListener("click", async () => {
      try {
        const res = await this.wsClient.configureTimer({ running: !this.timerRunning });
        if (res?.timer) this.syncTimer(res.timer);
      } catch {
        // ignore
      }
    });

    this.el.btnAutoRestart?.addEventListener("click", async () => {
      try {
        const res = await this.wsClient.configureTimer({ autoRestart: !this.timerAutoRestart });
        if (res?.timer) this.syncTimer(res.timer);
      } catch {
        // ignore
      }
    });

    this.el.btnTimerFinish?.addEventListener("click", async () => {
      try {
        await this.wsClient.configureTimer({ finishNow: true });
      } catch {
        // ignore
      }
    });

    // Round Reset (2-click safety confirmation so streamers never reset accidentally)
    this.el.btnGameReset?.addEventListener("click", async () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        this.el.btnGameReset.textContent = "Emin misiniz? Tekrar Tıklayın";
        clearTimeout(this.resetArmTimer);
        this.resetArmTimer = setTimeout(() => {
          this.resetArmed = false;
          if (this.el.btnGameReset) this.el.btnGameReset.textContent = "Yeni Tur / Sıfırla";
        }, 3500);
        return;
      }
      clearTimeout(this.resetArmTimer);
      this.resetArmed = false;
      this.el.btnGameReset.textContent = "Sıfırlanıyor...";
      try {
        await this.wsClient.resetGame();
      } catch (err) {
        // 401/403 already show a notice (onControlDenied).
        if (err?.status !== 401 && err?.status !== 403) this.showNotice("Tur sıfırlanamadı: sunucuya ulaşılamadı.", true);
      } finally {
        if (this.el.btnGameReset) this.el.btnGameReset.textContent = "Yeni Tur / Sıfırla";
      }
    });
  }

  /**
   * Called when user clicks a province on the map in Studio mode — pre-fills sim forms.
   */
  selectCityForSimulation(code, name) {
    if (this.el.inputSimGiftCity) {
      this.el.inputSimGiftCity.value = code;
    }
    if (this.el.inputSimCommentText && !this.el.inputSimCommentText.value) {
      this.el.inputSimCommentText.value = name;
    }
  }

  setDrawerOpen(open) {
    this.drawerOpen = Boolean(open);
    const val = this.drawerOpen ? "open" : "closed";
    document.body.setAttribute("data-drawer", val);
    this.el.app?.setAttribute("data-drawer", val);
    this.el.drawer?.classList.toggle("is-open", this.drawerOpen);
    this.el.backdrop?.classList.toggle("is-open", this.drawerOpen);
    this.el.btnDrawerToggle?.setAttribute("aria-expanded", String(this.drawerOpen));
    this.el.fabDrawerToggle?.setAttribute("aria-expanded", String(this.drawerOpen));
    this.el.drawer?.setAttribute("aria-hidden", String(!this.drawerOpen));
    if (this.drawerOpen) this.refreshPhoneLinks();
  }

  /** Loads the phone links (Wi-Fi address and tunnel) for the QR code. */
  async refreshPhoneLinks() {
    if (!this.el.phoneModeGroup || this.config.obs) return;
    if (this.networkLoading) return this.networkLoading;
    this.networkLoading = (async () => {
      try {
        const res = await fetch("/api/network", { headers: { Accept: "application/json" } });
        this.network = res.ok ? await res.json() : { ok: false, status: res.status };
      } catch {
        this.network = { ok: false };
      } finally {
        this.networkLoading = null;
      }
      this._renderPhoneLink();
    })();
    return this.networkLoading;
  }

  _phoneLinkOptions() {
    const lan = this.network?.lan?.[0]?.phoneUrl || null;
    const publicPhoneUrl = this.network?.publicPhoneUrl || (this.publicUrl ? `${this.publicUrl}/?phone=1` : null);
    return { lan, public: publicPhoneUrl };
  }

  _renderPhoneLink() {
    const { phoneQr, inputPhoneUrl, phoneLinkHint, phoneLinkSource } = this.el;
    if (!this.el.phoneModeGroup) return;
    const options = this._phoneLinkOptions();
    const both = Boolean(options.lan && options.public);
    // this.phoneSource is the streamer's choice; fall back to whichever link exists.
    const source = options[this.phoneSource] ? this.phoneSource : options.lan ? "lan" : "public";
    if (phoneLinkSource) {
      phoneLinkSource.hidden = !both;
      phoneLinkSource.querySelectorAll("[data-phone-source]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.getAttribute("data-phone-source") === source);
      });
    }
    this.el.phoneOrient?.querySelectorAll("[data-phone-orient]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-phone-orient") === this.phoneOrient);
    });
    const baseUrl = options[source] || "";
    const url = baseUrl && this.phoneOrient === "portrait" ? `${baseUrl}&orient=portrait` : baseUrl;

    if (inputPhoneUrl) inputPhoneUrl.value = url;
    if (phoneQr) {
      let svg = "";
      try {
        // Built from our own module grid: the URL itself never enters the markup.
        svg = url ? qrToSvg(encodeQr(url)) : "";
      } catch {
        svg = "";
      }
      phoneQr.hidden = !svg;
      phoneQr.innerHTML = svg;
      phoneQr.firstElementChild?.setAttribute("aria-label", "Telefon yayın linki QR kodu");
    }
    if (phoneLinkHint) {
      if (this.network && this.network.ok === false && this.network.status === 403) {
        phoneLinkHint.textContent = "Telefon linki yalnızca yayın bilgisayarında (localhost) gösterilir.";
      } else if (!url) {
        phoneLinkHint.textContent =
          "Bilgisayarın Wi-Fi adresi bulunamadı. Bilgisayarı ağa bağlayın ya da npm run tunnel ile internet linki alın.";
      } else if (source === "public") {
        phoneLinkHint.textContent =
          "Telefon kamerasıyla QR kodu okutun. Bu link mobil veriyle de çalışır ama tünel her açıldığında değişir.";
      } else {
        phoneLinkHint.textContent =
          "Telefon kamerasıyla QR kodu okutun (telefon aynı Wi-Fi'da olmalı). Oyun telefon yayın modunda açılır.";
      }
    }
  }

  setLayout(layout) {
    this.config.layout = layout;
    try {
      localStorage.setItem("sy_layout", layout);
    } catch {
      // ignore
    }
    this.applyConfig();
  }

  setBg(bg) {
    this.config.bg = bg;
    this.applyConfig();
  }

  applyConfig() {
    const targets = [document.body, this.el.app].filter(Boolean);
    for (const t of targets) {
      t.setAttribute("data-layout", this.config.layout);
      t.setAttribute("data-bg", this.config.bg);
      t.setAttribute("data-obs", this.config.obs ? "1" : "0");
      t.setAttribute("data-safezone", this.config.safezone ? "1" : "0");
    }
    // <html> paints the page canvas: it must follow the OBS background mode
    // too, otherwise "transparent" still shows the navy sea in OBS.
    document.documentElement.setAttribute("data-bg", this.config.bg);
    // ...and the layout: the scaled 9:16 stage leaves <body> 0 px tall, so
    // the letterbox around it is the <html> canvas.
    document.documentElement.setAttribute("data-layout", this.config.layout);

    if (this.el.layoutToggleLabel) {
      this.el.layoutToggleLabel.textContent =
        this.config.layout === "9x16" ? "9:16 TikTok" : "16:9 Stüdyo";
    }

    this.el.controlLayout?.querySelectorAll("[data-set-layout]").forEach((btn) => {
      const active = btn.getAttribute("data-set-layout") === this.config.layout;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    this.el.controlBg?.querySelectorAll("[data-set-bg]").forEach((btn) => {
      const active = btn.getAttribute("data-set-bg") === this.config.bg;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    if (this.el.btnSafezoneToggle) {
      this.el.btnSafezoneToggle.classList.toggle("is-active", this.config.safezone);
      this.el.btnSafezoneToggle.setAttribute("aria-pressed", String(this.config.safezone));
    }

    for (const [btn, on] of [
      [this.el.btnWelcomeToggle, this.config.welcome],
      [this.el.btnHowtoToggle, this.config.howto],
    ]) {
      if (!btn) continue;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
    }

    if (this.el.inputObsUrl) {
      this.el.inputObsUrl.value = this._buildObsUrl();
    }
    this._syncPublicUrlField();

    this.onConfigChange(this.config);
  }

  /**
   * TikTok LIVE Studio only accepts public https links, so `npm run tunnel`
   * passes the Cloudflare Tunnel address to the server (state.publicUrl).
   */
  setPublicUrl(publicUrl) {
    const next = typeof publicUrl === "string" && /^https?:\/\//.test(publicUrl) ? publicUrl : null;
    const changed = next !== this.publicUrl;
    this.publicUrl = next;
    this._syncPublicUrlField();
    if (changed) this._renderPhoneLink();
  }

  _syncPublicUrlField() {
    if (!this.el.publicUrlGroup) return;
    this.el.publicUrlGroup.hidden = !this.publicUrl;
    if (this.el.inputPublicUrl) {
      this.el.inputPublicUrl.value = this.publicUrl ? this._buildObsUrl(this.publicUrl, "9x16") : "";
    }
  }

  async _copyField(input, button, fallbackText) {
    const text = input?.value || fallbackText;
    if (!text || !button) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else if (input) {
        input.select();
        document.execCommand("copy");
      }
      const orig = button.textContent;
      button.textContent = "Kopyalandı!";
      setTimeout(() => {
        button.textContent = orig;
      }, 1600);
    } catch {
      // fallback: highlight text for manual copy
      input?.select();
    }
  }

  // TikTok LIVE Studio links are always vertical (9:16).
  _buildObsUrl(origin, layout) {
    if (typeof window === "undefined") return "";
    const base = `${origin || window.location.origin}${window.location.pathname}`;
    const params = new URLSearchParams();
    params.set("layout", layout || this.config.layout);
    params.set("obs", "1");
    if (this.config.bg !== "sea") {
      params.set("bg", this.config.bg);
    }
    // Onboarding is on by default; carry a switched-off setting to OBS.
    if (!this.config.welcome) params.set("welcome", "0");
    if (!this.config.howto) params.set("howto", "0");
    return `${base}?${params.toString()}`;
  }

  syncSoundIcon() {
    const enabled = this.soundFx ? this.soundFx.isEnabled() : false;
    if (this.el.iconSoundOn) this.el.iconSoundOn.hidden = !enabled;
    if (this.el.iconSoundOff) this.el.iconSoundOff.hidden = enabled;
    this.el.btnSoundToggle?.setAttribute("aria-pressed", String(enabled));
    this.el.btnSoundToggle?.classList.toggle("is-active", enabled);
  }

  syncSimulation(sim) {
    if (!sim) return;
    if (typeof sim.enabled === "boolean") {
      this.botEnabled = sim.enabled;
    }
    if (sim.speed) {
      this.botSpeed = sim.speed;
      if (this.el.selectBotSpeed) this.el.selectBotSpeed.value = sim.speed;
    }
    if (this.el.btnBotToggle) {
      this.el.btnBotToggle.setAttribute("data-bot-enabled", String(this.botEnabled));
      this.el.btnBotToggle.setAttribute("aria-pressed", String(this.botEnabled));
      this.el.btnBotToggle.classList.toggle("is-active", this.botEnabled);
      this.el.btnBotToggle.textContent = this.botEnabled
        ? "Demo Botu Durdur"
        : "Demo Botu Başlat";
    }
  }

  syncTikTok(tiktok) {
    if (!tiktok) return;
    if (tiktok.username && this.el.inputTikTokUser && !this.el.inputTikTokUser.value) {
      this.el.inputTikTokUser.value = tiktok.username;
    }
    const connected = tiktok.state === "connected";
    if (this.el.btnTikTokDisconnect) {
      this.el.btnTikTokDisconnect.disabled = !connected && tiktok.state !== "connecting";
    }
    const statusMap = {
      connected: `@${tiktok.username} canlı yayınına bağlı.`,
      connecting: `@${tiktok.username} yayınına bağlanılıyor...`,
      error: tiktok.message || "TikTok bağlantı hatası.",
      disconnected: "TikTok yayını bağlı değil (Demo modu kullanılabilir).",
    };
    this._setTikTokMessage(statusMap[tiktok.state] || statusMap.disconnected, tiktok.state === "error");
  }

  syncTimer(timer) {
    if (!timer) return;
    this.timerRunning = Boolean(timer.running);
    this.timerDurationSec = Number(timer.durationSec ?? 300);

    this.el.controlTimerDuration?.querySelectorAll("[data-set-duration]").forEach((btn) => {
      const val = Number(btn.getAttribute("data-set-duration"));
      btn.classList.toggle("is-active", val === this.timerDurationSec);
    });

    if (this.el.btnTimerToggle) {
      this.el.btnTimerToggle.disabled = this.timerDurationSec <= 0;
      this.el.btnTimerToggle.textContent = this.timerRunning ? "Süreyi Duraklat" : "Süreyi Başlat";
    }

    this.timerAutoRestart = Boolean(timer.autoRestart);
    if (this.el.btnAutoRestart) {
      const on = this.timerAutoRestart;
      this.el.btnAutoRestart.textContent = `Otomatik Yeni Tur: ${on ? "Açık" : "Kapalı"}`;
      this.el.btnAutoRestart.classList.toggle("is-active", on);
      this.el.btnAutoRestart.setAttribute("aria-pressed", String(on));
      this.el.btnAutoRestart.disabled = this.timerDurationSec <= 0;
    }
  }

  _setGiftStatus(message, isError) {
    const el = document.getElementById("sim-gift-status");
    if (!el) return;
    el.textContent = message;
    el.classList.toggle("is-error", Boolean(isError));
  }

  /**
   * Shows a short toast. Used for refused control requests (403/401), e.g.
   * when the panel is opened from another device without ?admin=ANAHTAR.
   */
  showNotice(message, isError = false) {
    let el = document.getElementById("toast-notice");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast-notice";
      el.className = "toast-notice";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.toggle("is-error", Boolean(isError));
    el.classList.add("is-visible");
    clearTimeout(this._noticeTimer);
    this._noticeTimer = setTimeout(() => el.classList.remove("is-visible"), 4500);
  }

  _setTikTokMessage(message, isError) {
    if (!this.el.tiktokDrawerStatus) return;
    this.el.tiktokDrawerStatus.textContent = message;
    this.el.tiktokDrawerStatus.classList.toggle("is-error", Boolean(isError));
  }
}
