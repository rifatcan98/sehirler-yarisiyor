/**
 * Broadcast HUD Controller for Şehirler Yarışıyor
 *
 * Updates Top Cities leaderboard, Top Builders leaderboard, 9:16 Podium Strip,
 * Live Activity Feed (capped at 25 items), 9:16 Compact Ticker, Gift-to-House
 * Legend, header scorebug stats (tabular-nums), connection status pill, and
 * animated #1 Takeover Banner ("Liderlik Değişti!").
 */

const MAX_FEED_ITEMS = 25;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatNum(value) {
  return Number(value || 0).toLocaleString("tr-TR");
}

function formatClock(ts) {
  const d = ts ? new Date(ts) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function getTierMeta(level) {
  const map = [
    { tier: 0, label: "Boş" },
    { tier: 1, label: "Kulübe" },
    { tier: 2, label: "Müstakil Ev" },
    { tier: 3, label: "Apartman" },
    { tier: 4, label: "Gökdelen" },
    { tier: 5, label: "Anıt" },
  ];
  return map[Math.max(0, Math.min(5, Number(level || 0)))] || map[0];
}

export class HudController {
  constructor() {
    this.el = {
      statusPill: document.getElementById("connection-status-pill"),
      statusText: document.getElementById("connection-status-text"),
      statRound: document.getElementById("stat-round"),
      statTotalHouses: document.getElementById("stat-total-houses"),
      statActivePlayers: document.getElementById("stat-active-players"),

      takeoverBanner: document.getElementById("takeover-banner"),
      takeoverCityName: document.getElementById("takeover-city-name"),
      takeoverDetail: document.getElementById("takeover-detail"),

      podiumCities: [
        document.getElementById("podium-city-1"),
        document.getElementById("podium-city-2"),
        document.getElementById("podium-city-3"),
      ],
      podiumScores: [
        document.getElementById("podium-score-1"),
        document.getElementById("podium-score-2"),
        document.getElementById("podium-score-3"),
      ],
      tickerCompactText: document.getElementById("ticker-compact-text"),

      tabBtnCities: document.getElementById("tab-btn-cities"),
      tabBtnBuilders: document.getElementById("tab-btn-builders"),
      tabPaneCities: document.getElementById("tab-pane-cities"),
      tabPaneBuilders: document.getElementById("tab-pane-builders"),

      citiesLeaderboard: document.getElementById("cities-leaderboard"),
      buildersLeaderboard: document.getElementById("builders-leaderboard"),
      activityFeed: document.getElementById("activity-feed"),
      giftLegend: document.getElementById("gift-legend"),
    };

    this.prevCityRanks = new Map();
    this.takeoverTimer = null;
    this.transportStatus = "connecting";
    this.tiktokStatus = { state: "disconnected", username: "", message: "" };
    this.simEnabled = false;

    this._bindTabs();
  }

  _bindTabs() {
    const activate = (tab) => {
      const isCities = tab === "cities";
      if (this.el.tabBtnCities) {
        this.el.tabBtnCities.classList.toggle("is-active", isCities);
        this.el.tabBtnCities.setAttribute("aria-selected", String(isCities));
      }
      if (this.el.tabBtnBuilders) {
        this.el.tabBtnBuilders.classList.toggle("is-active", !isCities);
        this.el.tabBtnBuilders.setAttribute("aria-selected", String(!isCities));
      }
      if (this.el.tabPaneCities) {
        this.el.tabPaneCities.classList.toggle("is-active", isCities);
        this.el.tabPaneCities.hidden = !isCities;
      }
      if (this.el.tabPaneBuilders) {
        this.el.tabPaneBuilders.classList.toggle("is-active", !isCities);
        this.el.tabPaneBuilders.hidden = isCities;
      }
    };

    if (this.el.tabBtnCities) {
      this.el.tabBtnCities.addEventListener("click", () => activate("cities"));
    }
    if (this.el.tabBtnBuilders) {
      this.el.tabBtnBuilders.addEventListener("click", () => activate("builders"));
    }
  }

  /**
   * Full HUD sync on `state:sync` or `/api/state`.
   */
  syncState(state) {
    if (!state) return;

    this.updateStats(state.stats, state.round);
    this.renderTopCities(state.topCities || []);
    this.renderTopBuilders(state.topBuilders || []);

    if (state.tiktok) {
      this.tiktokStatus = state.tiktok;
    }
    if (state.simulation && typeof state.simulation.enabled === "boolean") {
      this.simEnabled = state.simulation.enabled;
    }
    this._refreshConnectionPill();

    if (Array.isArray(state.recentEvents)) {
      this.renderFeedSnapshot(state.recentEvents);
    }
  }

  setTransportStatus(status) {
    this.transportStatus = status;
    this._refreshConnectionPill();
  }

  setTikTokStatus(tiktok) {
    if (tiktok) this.tiktokStatus = tiktok;
    this._refreshConnectionPill();
  }

  setSimulationStatus(sim) {
    if (sim && typeof sim.enabled === "boolean") {
      this.simEnabled = sim.enabled;
    }
    this._refreshConnectionPill();
  }

  _refreshConnectionPill() {
    const pill = this.el.statusPill;
    const textEl = this.el.statusText;
    if (!pill || !textEl) return;

    pill.classList.remove("is-live", "is-demo", "is-connecting", "is-error");

    if (this.transportStatus === "offline") {
      pill.classList.add("is-error");
      textEl.textContent = "Sunucu Çevrimdışı";
      return;
    }
    if (this.transportStatus === "reconnecting") {
      pill.classList.add("is-connecting");
      textEl.textContent = "Yeniden Bağlanıyor...";
      return;
    }
    if (this.tiktokStatus?.state === "connected") {
      pill.classList.add("is-live");
      const user = this.tiktokStatus.username ? `@${this.tiktokStatus.username}` : "TikTok";
      textEl.textContent = `CANLI • ${user}`;
      return;
    }
    if (this.tiktokStatus?.state === "connecting") {
      pill.classList.add("is-connecting");
      textEl.textContent = "TikTok Bağlanıyor...";
      return;
    }
    if (this.tiktokStatus?.state === "error") {
      pill.classList.add("is-error");
      textEl.textContent = "Bağlantı Hatası";
      return;
    }
    if (this.simEnabled) {
      pill.classList.add("is-demo");
      textEl.textContent = "Demo Bot Aktif";
      return;
    }
    pill.classList.add("is-demo");
    textEl.textContent = "Hazır (Demo)";
  }

  updateStats(stats, round) {
    if (this.el.statRound && round != null) {
      this.el.statRound.textContent = `Tur #${formatNum(round)}`;
    }
    if (!stats) return;
    if (this.el.statTotalHouses) {
      this.el.statTotalHouses.textContent = formatNum(stats.totalHouses);
    }
    if (this.el.statActivePlayers) {
      this.el.statActivePlayers.textContent = formatNum(stats.totalPlayers);
    }
  }

  renderTopCities(topCities) {
    const active = (topCities || []).filter((c) => Number(c.houses || 0) > 0).slice(0, 10);

    // Update 9:16 Top 3 Podium Strip
    for (let i = 0; i < 3; i += 1) {
      const city = active[i];
      const nameEl = this.el.podiumCities[i];
      const scoreEl = this.el.podiumScores[i];
      if (nameEl) nameEl.textContent = city ? city.name : "—";
      if (scoreEl) scoreEl.textContent = city ? `${formatNum(city.houses)} Ev` : "0 Ev";
    }

    const listEl = this.el.citiesLeaderboard;
    if (!listEl) return;

    if (active.length === 0) {
      listEl.innerHTML = `<li class="leaderboard-empty">Henüz ev kurulmadı. Yoruma şehrini yaz, hediye ile başla!</li>`;
      this.prevCityRanks.clear();
      return;
    }

    const maxHouses = Math.max(1, Number(active[0].houses || 1));
    const nextRanks = new Map();

    const rowsHtml = active
      .map((city, idx) => {
        const rank = idx + 1;
        const code = String(city.code ?? city.plate ?? "").padStart(2, "0");
        nextRanks.set(code, rank);

        const prevRank = this.prevCityRanks.get(code);
        const improved = typeof prevRank === "number" && rank < prevRank;
        const pct = Math.max(4, Math.min(100, Math.round((Number(city.houses || 0) / maxHouses) * 100)));
        const tier = getTierMeta(city.level ?? city.tier);
        const rankClass = rank <= 3 ? ` is-rank-${rank}` : "";
        const badgeClass = rank <= 3 ? ` rank-badge--${rank}` : "";
        const overtakeClass = improved ? " is-overtake" : "";
        const deltaHtml = improved ? `<span class="rank-delta" aria-label="Yükseldi">▲</span>` : "";

        return `
          <li class="leaderboard-row${rankClass}${overtakeClass}" data-code="${escapeHtml(code)}">
            <span class="rank-badge${badgeClass} tabular-num">${rank}</span>
            <div class="city-info">
              <div class="city-name">
                <span>${escapeHtml(city.name)}</span>
                ${deltaHtml}
              </div>
              <div class="city-meta">
                <span class="tier-badge tier-badge--t${tier.tier}">${escapeHtml(city.levelLabel || tier.label)}</span>
                <span class="tabular-num">${formatNum(city.playersCount ?? city.players ?? 0)} oyuncu</span>
              </div>
              <div class="progress-track" aria-hidden="true">
                <div class="progress-fill" style="width:${pct}%"></div>
              </div>
            </div>
            <div class="city-score tabular-num">${formatNum(city.houses)}</div>
          </li>
        `;
      })
      .join("");

    listEl.innerHTML = rowsHtml;
    this.prevCityRanks = nextRanks;
  }

  renderTopBuilders(topBuilders) {
    const listEl = this.el.buildersLeaderboard;
    if (!listEl) return;

    const active = (topBuilders || []).filter((b) => Number(b.housesBuilt ?? b.houses ?? 0) > 0).slice(0, 10);
    if (active.length === 0) {
      listEl.innerHTML = `<li class="leaderboard-empty">İlk hediyeyi gönderen inşaatçı burada görünür!</li>`;
      return;
    }

    listEl.innerHTML = active
      .map((builder, idx) => {
        const rank = idx + 1;
        const rankClass = rank <= 3 ? ` is-rank-${rank}` : "";
        const badgeClass = rank <= 3 ? ` rank-badge--${rank}` : "";
        const displayName = builder.nickname || builder.username || "Oyuncu";
        const houses = Number(builder.housesBuilt ?? builder.houses ?? 0);
        const cityName = builder.cityName || "";

        return `
          <li class="leaderboard-row builder-row${rankClass}">
            <span class="rank-badge${badgeClass} tabular-num">${rank}</span>
            <div class="city-info">
              <div class="city-name">@${escapeHtml(displayName)}</div>
              <div class="city-meta">
                <span>${escapeHtml(cityName || "Türkiye")}</span>
                ${builder.giftsCount ? `<span class="tabular-num">• ${formatNum(builder.giftsCount)} hediye</span>` : ""}
              </div>
            </div>
            <div class="city-score tabular-num">${formatNum(houses)} Ev</div>
          </li>
        `;
      })
      .join("");
  }

  renderFeedSnapshot(events) {
    const feedEl = this.el.activityFeed;
    if (!feedEl) return;
    feedEl.innerHTML = "";
    const recent = (events || []).slice(0, MAX_FEED_ITEMS);
    if (recent.length === 0) {
      feedEl.innerHTML = `<li class="activity-item"><span class="activity-text">Yoruma şehrini yaz, hediye ile ev kur!</span></li>`;
      return;
    }
    // recentEvents from server is typically newest-first; append in order
    for (const evt of recent) {
      const node = this._buildFeedNode(evt);
      if (node) feedEl.appendChild(node);
    }
    const latest = recent[0];
    if (latest) {
      this._updateCompactTicker(latest);
    }
  }

  prependActivity(event) {
    const feedEl = this.el.activityFeed;
    if (!feedEl || !event) return;

    // Remove placeholder if present
    const first = feedEl.firstElementChild;
    if (first && !first.dataset.eventType) {
      first.remove();
    }

    const node = this._buildFeedNode(event);
    if (!node) return;
    feedEl.prepend(node);

    while (feedEl.children.length > MAX_FEED_ITEMS) {
      feedEl.lastElementChild.remove();
    }

    this._updateCompactTicker(event);
  }

  _buildFeedNode(evt) {
    if (!evt) return null;
    const type = evt.type || "city:build";
    const li = document.createElement("li");
    li.dataset.eventType = type;
    const timeStr = formatClock(evt.timestamp);

    if (type === "city:takeover" || type === "takeover") {
      li.className = "activity-item activity-item--takeover";
      const leaderName = evt.newLeader?.name || evt.cityName || "Yeni Lider";
      const triggerUser = evt.triggerPlayer?.username || evt.username || "";
      li.innerHTML = `
        <span class="activity-badge">LİDER</span>
        <span class="activity-text"><strong>${escapeHtml(leaderName)}</strong> #1 sıraya yükseldi!${triggerUser ? ` (@${escapeHtml(triggerUser)})` : ""}</span>
        <span class="activity-time tabular-num">${escapeHtml(timeStr)}</span>
      `;
      return li;
    }

    if (type === "player:join" || type === "join") {
      li.className = "activity-item activity-item--join";
      const user = evt.nickname || evt.username || "İzleyici";
      const cityName = evt.cityName || evt.city?.name || "";
      const action = evt.switched ? "şehrine geçti" : "şehrine katıldı";
      li.innerHTML = `
        <span class="activity-user">@${escapeHtml(user)}</span>
        <span class="activity-text"><strong>${escapeHtml(cityName)}</strong> ${action}</span>
        <span class="activity-time tabular-num">${escapeHtml(timeStr)}</span>
      `;
      return li;
    }

    // Default: city:build / gift
    li.className = "activity-item activity-item--gift";
    const user = evt.nickname || evt.username || "İzleyici";
    const cityName = evt.cityName || evt.city?.name || "";
    const housesAdded = Number(evt.housesAdded ?? evt.delta ?? 1);
    const giftLabel = evt.gift?.label || evt.gift?.name || evt.giftName || "Hediye";
    const comboStr = evt.combo && evt.combo > 1 ? ` ×${evt.combo}` : "";
    li.innerHTML = `
      <span class="activity-user">@${escapeHtml(user)}</span>
      <span class="activity-text">${escapeHtml(cityName)} · ${escapeHtml(giftLabel)}${escapeHtml(comboStr)}</span>
      <span class="activity-badge tabular-num">+${formatNum(housesAdded)} Ev</span>
      <span class="activity-time tabular-num">${escapeHtml(timeStr)}</span>
    `;
    return li;
  }

  _updateCompactTicker(evt) {
    const el = this.el.tickerCompactText;
    if (!el || !evt) return;
    const type = evt.type || "city:build";

    if (type === "city:takeover" || type === "takeover") {
      const leaderName = evt.newLeader?.name || evt.cityName || "";
      el.textContent = `Liderlik Değişti! ${leaderName} #1 sıraya yükseldi!`;
    } else if (type === "player:join" || type === "join") {
      const user = evt.nickname || evt.username || "İzleyici";
      const cityName = evt.cityName || evt.city?.name || "";
      el.textContent = `@${user} → ${cityName} takımına katıldı!`;
    } else {
      const user = evt.nickname || evt.username || "İzleyici";
      const cityName = evt.cityName || evt.city?.name || "";
      const housesAdded = Number(evt.housesAdded ?? evt.delta ?? 1);
      el.textContent = `@${user} → ${cityName}'a +${formatNum(housesAdded)} Ev kurdu!`;
    }
  }

  /**
   * Show the animated #1 Takeover Banner ("Liderlik Değişti!").
   */
  showTakeoverBanner(event) {
    const banner = this.el.takeoverBanner;
    if (!banner || !event) return;

    const newLeaderName = event.newLeader?.name || event.cityName || "Yeni Lider";
    const prevName = event.previousLeader?.name || "";
    const triggerUser = event.triggerPlayer?.nickname || event.triggerPlayer?.username || "";
    const houses = event.newLeader?.houses;

    if (this.el.takeoverCityName) {
      this.el.takeoverCityName.textContent = newLeaderName.toLocaleUpperCase("tr-TR");
    }
    if (this.el.takeoverDetail) {
      const parts = [];
      if (prevName) parts.push(`${prevName} geçildi`);
      if (houses != null) parts.push(`${formatNum(houses)} Ev`);
      if (triggerUser) parts.push(`@${triggerUser}`);
      this.el.takeoverDetail.textContent = parts.join(" • ") || "Yeni #1 Şehir!";
    }

    banner.classList.remove("is-visible");
    void banner.offsetWidth;
    banner.classList.add("is-visible");

    clearTimeout(this.takeoverTimer);
    this.takeoverTimer = setTimeout(() => {
      banner.classList.remove("is-visible");
    }, 4500);
  }
}
