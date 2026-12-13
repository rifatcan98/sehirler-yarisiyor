/**
 * 81-Province Turkey SVG Map Renderer
 *
 * Renders the Anatolian Cartographic choropleth, inline SVG architectural
 * silhouettes (Kulübe -> Müstakil Ev -> Apartman -> Gökdelen -> Anıt),
 * #1/#2/#3 rank crowns, Smart Progressive Labeling, interactive City Inspector
 * tooltip, and a 60fps burst-safe floating +Ev badge pool (max 24 nodes).
 */

import {
  TURKEY_PROVINCES,
  PROVINCE_BY_CODE,
  TURKEY_MAP_VIEWBOX,
  TURKEY_MAP_WIDTH,
  TURKEY_MAP_HEIGHT,
} from "./data/turkey-map-paths.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_CONCURRENT_BURSTS = 24;
const RECENT_HIGHLIGHT_MS = 6000;

const TIER_META = [
  { tier: 0, name: "Boş Arazi" },
  { tier: 1, name: "Kulübe" },
  { tier: 2, name: "Müstakil Ev" },
  { tier: 3, name: "Apartman" },
  { tier: 4, name: "Gökdelen" },
  { tier: 5, name: "Anıt" },
];

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function normalizeCode(rawCode) {
  if (rawCode == null) return "";
  return String(rawCode).trim().padStart(2, "0");
}

function getTierFromHouses(houses, explicitTier) {
  if (typeof explicitTier === "number" && explicitTier >= 0 && explicitTier <= 5) {
    return explicitTier;
  }
  if (!houses || houses <= 0) return 0;
  if (houses <= 4) return 1;
  if (houses <= 19) return 2;
  if (houses <= 49) return 3;
  if (houses <= 149) return 4;
  return 5;
}

function mapGiftToBurstClass(giftId = "", housesAdded = 1) {
  const id = String(giftId).toLowerCase();
  if (id.includes("lion") || id.includes("aslan") || id.includes("universe") || housesAdded >= 150) {
    return "floating-burst--lion";
  }
  if (id.includes("galaxy") || id.includes("galaksi") || housesAdded >= 50) {
    return "floating-burst--galaxy";
  }
  if (id.includes("donut") || id.includes("doughnut") || id.includes("perfume") || housesAdded >= 10) {
    return "floating-burst--donut";
  }
  if (id.includes("heart") || id.includes("kalp") || housesAdded >= 3) {
    return "floating-burst--heart";
  }
  if (id.includes("tiktok")) {
    return "floating-burst--tiktok";
  }
  return "floating-burst--rose";
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString("tr-TR");
}

/**
 * Crisp geometric SVG building silhouettes anchored around (0, 0) bottom-center.
 * Never uses blurry emojis on the map itself.
 */
function buildSilhouetteMarkup(tier) {
  switch (tier) {
    case 1:
      // Kulübe — warm cottage with pitched terracotta roof & single lit amber window
      return `
        <polygon points="-6,0 -6,-6 0,-11 6,-6 6,0" fill="#f3e8d7" stroke="#5b4d3f" stroke-width="0.9" stroke-linejoin="round"/>
        <polygon points="-7.2,-5.8 0,-12 7.2,-5.8" fill="#c75b39" stroke="#6f2c17" stroke-width="0.8" stroke-linejoin="round"/>
        <rect x="-2" y="-4.5" width="4" height="3.2" rx="0.5" fill="#ffe08a"/>
      `;
    case 2:
      // Müstakil Ev — two-story Anatolian house with chimney & 2 lit windows
      return `
        <rect x="3" y="-14" width="2.2" height="4.5" fill="#8c3a1f"/>
        <rect x="-7" y="-9.5" width="14" height="9.5" rx="0.6" fill="#f7ebd9" stroke="#6e301b" stroke-width="0.9"/>
        <polygon points="-8.5,-9 0,-15.5 8.5,-9" fill="#d96b43" stroke="#6e301b" stroke-width="0.9" stroke-linejoin="round"/>
        <rect x="-4.8" y="-7.2" width="3.2" height="3" rx="0.4" fill="#ffe08a"/>
        <rect x="1.6" y="-7.2" width="3.2" height="3" rx="0.4" fill="#ffe08a"/>
        <rect x="-1.6" y="-3.4" width="3.2" height="3.4" rx="0.4" fill="#8c3a1f"/>
      `;
    case 3:
      // Apartman — geometric multi-story emerald residence with window grid
      return `
        <rect x="-7.5" y="-17.5" width="15" height="17.5" rx="1" fill="#1b7760" stroke="#0d3e32" stroke-width="1"/>
        <rect x="-8.5" y="-19" width="17" height="2" rx="0.5" fill="#3dc2a0" stroke="#0d3e32" stroke-width="0.7"/>
        <rect x="-5" y="-15" width="2.8" height="2.4" rx="0.3" fill="#ffe89e"/>
        <rect x="-1.4" y="-15" width="2.8" height="2.4" rx="0.3" fill="#ffe89e"/>
        <rect x="2.2" y="-15" width="2.8" height="2.4" rx="0.3" fill="#ffe89e"/>
        <rect x="-5" y="-11" width="2.8" height="2.4" rx="0.3" fill="#ffe89e"/>
        <rect x="-1.4" y="-11" width="2.8" height="2.4" rx="0.3" fill="#ffe89e"/>
        <rect x="2.2" y="-11" width="2.8" height="2.4" rx="0.3" fill="#ffe89e"/>
        <rect x="-5" y="-7" width="2.8" height="2.4" rx="0.3" fill="#ffe89e"/>
        <rect x="2.2" y="-7" width="2.8" height="2.4" rx="0.3" fill="#ffe89e"/>
        <rect x="-1.6" y="-4" width="3.2" height="4" rx="0.3" fill="#0d3e32"/>
      `;
    case 4:
      // Gökdelen — imperial gold skyline tower
      return `
        <rect x="-8" y="-18" width="6.5" height="18" rx="0.8" fill="#c99322" stroke="#684909" stroke-width="0.9"/>
        <rect x="-2.5" y="-24" width="10.5" height="24" rx="1" fill="#f0ba3a" stroke="#684909" stroke-width="1"/>
        <polygon points="2.75,-29 0.5,-24 5,-24" fill="#ffe794" stroke="#684909" stroke-width="0.7"/>
        <rect x="-6.2" y="-15" width="3" height="2" fill="#fff3c4"/>
        <rect x="-6.2" y="-11" width="3" height="2" fill="#fff3c4"/>
        <rect x="-6.2" y="-7" width="3" height="2" fill="#fff3c4"/>
        <rect x="-0.5" y="-21" width="2.5" height="2.4" fill="#fff3c4"/>
        <rect x="3.5" y="-21" width="2.5" height="2.4" fill="#fff3c4"/>
        <rect x="-0.5" y="-16.5" width="2.5" height="2.4" fill="#fff3c4"/>
        <rect x="3.5" y="-16.5" width="2.5" height="2.4" fill="#fff3c4"/>
        <rect x="-0.5" y="-12" width="2.5" height="2.4" fill="#fff3c4"/>
        <rect x="3.5" y="-12" width="2.5" height="2.4" fill="#fff3c4"/>
        <rect x="-0.5" y="-7.5" width="2.5" height="2.4" fill="#fff3c4"/>
        <rect x="3.5" y="-7.5" width="2.5" height="2.4" fill="#fff3c4"/>
      `;
    case 5:
    default:
      // Anıt / Başkent — twin-spire imperial landmark with beacon diamond
      return `
        <rect x="-10" y="-19" width="6" height="19" rx="0.8" fill="#d49b24" stroke="#5e4107" stroke-width="0.9"/>
        <rect x="4" y="-19" width="6" height="19" rx="0.8" fill="#d49b24" stroke="#5e4107" stroke-width="0.9"/>
        <rect x="-5" y="-26" width="10" height="26" rx="1" fill="#ffd369" stroke="#5e4107" stroke-width="1"/>
        <polygon points="0,-32.5 -3,-26 3,-26" fill="#fff5cc" stroke="#5e4107" stroke-width="0.8"/>
        <circle cx="0" cy="-34" r="1.8" fill="#fff5cc"/>
        <rect x="-2.8" y="-22.5" width="5.6" height="2.2" rx="0.4" fill="#5e4107" opacity="0.45"/>
        <rect x="-2.8" y="-18" width="5.6" height="2.2" rx="0.4" fill="#fff8dc"/>
        <rect x="-2.8" y="-13.5" width="5.6" height="2.2" rx="0.4" fill="#fff8dc"/>
        <rect x="-2.8" y="-9" width="5.6" height="2.2" rx="0.4" fill="#fff8dc"/>
      `;
  }
}

function buildCrownMarkup(rank) {
  if (rank === 1) {
    return `
      <polygon points="-7.5,0 -9,-8 -4,-4 0,-10 4,-4 9,-8 7.5,0" fill="#f5b935" stroke="#5e4107" stroke-width="1" stroke-linejoin="round"/>
      <circle cx="0" cy="-10.8" r="1.4" fill="#fff3c4"/>
    `;
  }
  const fill = rank === 2 ? "#cbd5e1" : "#d9824b";
  const textFill = "#0b1622";
  return `
    <rect x="-8.5" y="-10" width="17" height="11" rx="5.5" fill="${fill}" stroke="#0b1622" stroke-width="0.9"/>
    <text x="0" y="-2.2" text-anchor="middle" font-size="7.5" font-weight="800" fill="${textFill}">#${rank}</text>
  `;
}

export class TurkeyMapRenderer {
  constructor({ svgEl, tooltipEl, burstLayerEl, onCitySelect } = {}) {
    this.svgEl = svgEl;
    this.tooltipEl = tooltipEl;
    this.burstLayerEl = burstLayerEl;
    this.onCitySelect = typeof onCitySelect === "function" ? onCitySelect : null;

    this.pathByCode = new Map();
    this.markerByCode = new Map();
    this.labelByCode = new Map();
    this.cityStateByCode = new Map();
    this.recentTimers = new Map();
    this.recentCodes = new Set();
    this.flashTimers = new Map();
    this.top5Codes = new Set();
    this.top10Codes = new Set();
    this.rankByCode = new Map();
    this.hoveredCode = null;
    this.activeBursts = [];

    this._initSvg();
  }

  _initSvg() {
    if (!this.svgEl) return;
    this.svgEl.setAttribute("viewBox", TURKEY_MAP_VIEWBOX);
    this.svgEl.setAttribute("preserveAspectRatio", "xMidYMid meet");
    this.svgEl.innerHTML = "";

    this.provincesGroup = createSvgEl("g", { id: "map-provinces", class: "map-provinces" });
    this.ripplesGroup = createSvgEl("g", { id: "map-ripples", class: "map-ripples" });
    this.markersGroup = createSvgEl("g", { id: "map-markers", class: "map-markers" });
    this.labelsGroup = createSvgEl("g", { id: "map-labels", class: "map-labels" });

    this.svgEl.append(
      this.provincesGroup,
      this.ripplesGroup,
      this.markersGroup,
      this.labelsGroup
    );

    const frag = document.createDocumentFragment();
    for (const prov of TURKEY_PROVINCES) {
      const path = createSvgEl("path", {
        d: prov.d,
        class: "province-path tier-0",
        "data-code": prov.code,
        "data-plate": prov.code,
        "data-city": prov.name,
        "data-tier": "0",
        tabindex: "0",
        role: "button",
        "aria-label": `${prov.code} ${prov.name}`,
      });

      path.addEventListener("pointerenter", (e) => this._handleHover(prov.code, e));
      path.addEventListener("pointermove", (e) => this._positionTooltip(e));
      path.addEventListener("pointerleave", () => this._handleHoverEnd(prov.code));
      path.addEventListener("focus", () => this._handleFocus(prov.code));
      path.addEventListener("blur", () => this._handleHoverEnd(prov.code));
      path.addEventListener("click", () => {
        if (this.onCitySelect) this.onCitySelect(prov.code, prov.name);
      });

      this.pathByCode.set(prov.code, path);
      frag.appendChild(path);

      // Default empty city state
      this.cityStateByCode.set(prov.code, {
        code: prov.code,
        plateNumber: prov.plateNumber,
        name: prov.name,
        houses: 0,
        tier: 0,
        tierName: TIER_META[0].name,
        players: 0,
        coins: 0,
        topBuilder: null,
      });
    }
    this.provincesGroup.appendChild(frag);
  }

  /**
   * Sync entire 81-city state from server snapshot (`state:sync` or `/api/state`).
   */
  syncState(state) {
    if (!state) return;

    // A new round (or reconnect) starts without "recent" highlights.
    this.recentCodes.clear();

    // Reset rankings
    this.rankByCode.clear();
    this.top5Codes.clear();
    this.top10Codes.clear();

    const citiesList = Array.isArray(state.cities)
      ? state.cities
      : state.cities && typeof state.cities === "object"
        ? Object.values(state.cities)
        : [];

    for (const raw of citiesList) {
      const code = normalizeCode(raw.code ?? raw.plate ?? raw.plateNumber);
      const prov = PROVINCE_BY_CODE.get(code);
      if (!prov) continue;
      const houses = Number(raw.houses ?? raw.totalHouses ?? 0);
      const tier = getTierFromHouses(houses, raw.level ?? raw.tier);
      this.cityStateByCode.set(code, {
        code,
        plateNumber: prov.plateNumber,
        name: raw.name || prov.name,
        houses,
        tier,
        tierName: raw.levelLabel || raw.tierName || TIER_META[tier]?.name || "Boş Arazi",
        players: Number(raw.playersCount ?? raw.players ?? raw.playerCount ?? 0),
        coins: Number(raw.coins ?? raw.totalCoins ?? 0),
        // "En İyi İnşaatçı" is the city's top gifter (mayor), not the last builder.
        topBuilder: raw.mayor?.username || null,
      });
    }

    const topCities = Array.isArray(state.topCities) ? state.topCities : [];
    topCities.forEach((city, idx) => {
      const code = normalizeCode(city.code ?? city.plate ?? city.plateNumber);
      if (!code || !PROVINCE_BY_CODE.has(code)) return;
      const houses = Number(city.houses ?? city.totalHouses ?? 0);
      if (houses <= 0) return;
      const rank = idx + 1;
      this.rankByCode.set(code, rank);
      if (rank <= 5) this.top5Codes.add(code);
      if (rank <= 10) this.top10Codes.add(code);
    });

    this._renderAllProvinces();
    if (this.hoveredCode) {
      this._updateTooltipContent(this.hoveredCode);
    }
  }

  /**
   * Apply an incremental `city:build` event with ripple, pop animation, and floating +Ev badge.
   */
  handleCityBuild(event) {
    if (!event) return;
    const cityObj = event.city || event;
    const code = normalizeCode(
      cityObj.code ?? event.cityCode ?? cityObj.plate ?? cityObj.plateNumber
    );
    const prov = PROVINCE_BY_CODE.get(code);
    if (!prov) return;

    const prev = this.cityStateByCode.get(code) || {
      code,
      plateNumber: prov.plateNumber,
      name: prov.name,
      houses: 0,
      tier: 0,
      players: 0,
      coins: 0,
      topBuilder: null,
    };

    const housesAdded = Number(event.housesAdded ?? event.delta ?? 1);
    const nextHouses =
      typeof cityObj.houses === "number"
        ? cityObj.houses
        : typeof event.totalHouses === "number"
          ? event.totalHouses
          : prev.houses + housesAdded;
    const nextTier = getTierFromHouses(
      nextHouses,
      cityObj.level ?? cityObj.tier ?? event.level ?? event.tier
    );

    this.cityStateByCode.set(code, {
      ...prev,
      name: cityObj.name || prev.name,
      houses: nextHouses,
      tier: nextTier,
      tierName:
        cityObj.levelLabel || cityObj.tierName || TIER_META[nextTier]?.name || prev.tierName,
      players:
        typeof cityObj.playersCount === "number"
          ? cityObj.playersCount
          : typeof cityObj.players === "number"
            ? cityObj.players
            : prev.players,
      coins: typeof cityObj.coins === "number" ? cityObj.coins : prev.coins,
      topBuilder: "mayor" in cityObj ? cityObj.mayor?.username || null : prev.topBuilder,
    });

    if (Array.isArray(event.topCities)) {
      this.rankByCode.clear();
      this.top5Codes.clear();
      this.top10Codes.clear();
      event.topCities.forEach((c, idx) => {
        const cCode = normalizeCode(c.code ?? c.plate ?? c.plateNumber);
        if (!cCode || Number(c.houses ?? 0) <= 0) return;
        const r = idx + 1;
        this.rankByCode.set(cCode, r);
        if (r <= 5) this.top5Codes.add(cCode);
        if (r <= 10) this.top10Codes.add(cCode);
      });
    }

    // Mark city as recently active for Smart Progressive Labeling
    this._markRecent(code);
    this._renderAllProvinces(code);

    // Spawn ripple & burst badge
    this._spawnRipple(prov, housesAdded);
    this._spawnFloatingBurst(prov, {
      housesAdded,
      giftId: event.gift?.id || event.giftId || event.gift?.name || event.giftName || "",
      username: event.username || event.nickname || "",
    });

    if (this.hoveredCode === code) {
      this._updateTooltipContent(code);
    }
  }

  /**
   * Subtle pulse when a viewer joins a city via chat comment.
   */
  handlePlayerJoin(event) {
    if (!event) return;
    const cityObj = event.city || event;
    const code = normalizeCode(
      cityObj.code ?? event.cityCode ?? cityObj.plate ?? cityObj.plateNumber
    );
    const prov = PROVINCE_BY_CODE.get(code);
    if (!prov) return;

    const prev = this.cityStateByCode.get(code);
    if (prev && typeof event.playersCount === "number") {
      prev.players = event.playersCount;
    } else if (prev && typeof cityObj.playersCount === "number") {
      prev.players = cityObj.playersCount;
    } else if (prev && typeof cityObj.players === "number") {
      prev.players = cityObj.players;
    } else if (prev) {
      prev.players = (prev.players || 0) + 1;
    }

    const path = this.pathByCode.get(code);
    if (path) {
      path.classList.add("is-recent");
      setTimeout(() => path.classList.remove("is-recent"), 900);
    }

    // A viewer who switched city leaves the old one.
    const prevCode = event.switched ? normalizeCode(event.previousCityCode) : null;
    const oldState = prevCode && prevCode !== code ? this.cityStateByCode.get(prevCode) : null;
    if (oldState) oldState.players = Math.max(0, (oldState.players || 0) - 1);

    if (this.hoveredCode === code || (prevCode && this.hoveredCode === prevCode)) {
      this._updateTooltipContent(this.hoveredCode);
    }
  }

  /**
   * Visual feedback when a sabotage gift strikes (or is deflected by a shield).
   */
  handleCitySabotage(event) {
    if (!event) return;
    const cityObj = event.city || event;
    const code = normalizeCode(cityObj.code ?? event.cityCode ?? cityObj.plate);
    const prov = PROVINCE_BY_CODE.get(code);
    if (!prov) return;

    const prev = this.cityStateByCode.get(code);
    if (prev && typeof cityObj.houses === "number") {
      prev.houses = cityObj.houses;
      prev.tier = getTierFromHouses(cityObj.houses, cityObj.level);
      prev.tierName = cityObj.levelLabel || TIER_META[prev.tier]?.name || prev.tierName;
    }

    if (Array.isArray(event.topCities)) {
      this.rankByCode.clear();
      this.top5Codes.clear();
      this.top10Codes.clear();
      event.topCities.forEach((c, idx) => {
        const cCode = normalizeCode(c.code ?? c.plate ?? c.plateNumber);
        if (!cCode || Number(c.houses ?? 0) <= 0) return;
        const r = idx + 1;
        this.rankByCode.set(cCode, r);
        if (r <= 5) this.top5Codes.add(cCode);
        if (r <= 10) this.top10Codes.add(cCode);
      });
    }

    this._markRecent(code);
    this._renderAllProvinces();

    // No rival on the board: the sabotage fizzled and the sender's city is untouched.
    if (event.fizzled) return;

    const path = this.pathByCode.get(code);
    if (path) {
      const cls = event.blocked ? "is-shield-flash" : "is-sabotage-flash";
      path.classList.remove("is-sabotage-flash", "is-shield-flash");
      void path.getBoundingClientRect();
      path.classList.add(cls);
      // A second hit inside 950 ms must not be cut short by the first timer.
      clearTimeout(this.flashTimers.get(code));
      this.flashTimers.set(code, setTimeout(() => path.classList.remove(cls), 950));
    }

    this._spawnTacticalBurst(
      prov,
      event.blocked ? "🛡️ ENGEL!" : `${event.gift?.emoji || "⛈️"} -${Number(event.damage || 0)} Ev`,
      event.blocked ? "shield" : "sabotage"
    );

    if (this.hoveredCode === code) {
      this._updateTooltipContent(code);
    }
  }

  /**
   * Visual feedback when a city activates a protective shield.
   */
  handleCityShield(event) {
    if (!event) return;
    const cityObj = event.city || event;
    const code = normalizeCode(cityObj.code ?? event.cityCode ?? cityObj.plate);
    const prov = PROVINCE_BY_CODE.get(code);
    if (!prov) return;

    const path = this.pathByCode.get(code);
    if (path) {
      path.classList.add("is-shield-flash");
      clearTimeout(this.flashTimers.get(code));
      this.flashTimers.set(code, setTimeout(() => path.classList.remove("is-shield-flash"), 1400));
    }

    this._spawnTacticalBurst(prov, `🛡️ Kalkan ${Number(event.shieldSeconds || 30)}sn`, "shield");
  }

  _spawnTacticalBurst(prov, label, kind) {
    if (!this.burstLayerEl) return;

    // Shares the +Ev burst pool (an Array) and its MAX_CONCURRENT_BURSTS cap.
    while (this.activeBursts.length >= MAX_CONCURRENT_BURSTS) {
      const oldest = this.activeBursts.shift();
      if (oldest && oldest.parentNode) oldest.remove();
    }

    const node = document.createElement("div");
    node.className = `floating-burst floating-burst--${kind}`;
    node.textContent = label;
    const { leftPct, topPct } = this._mapPointToLayerPct(prov.cx, prov.cy);
    node.style.left = `${leftPct}%`;
    node.style.top = `${topPct}%`;

    const cleanup = () => {
      const idx = this.activeBursts.indexOf(node);
      if (idx !== -1) this.activeBursts.splice(idx, 1);
      if (node.parentNode) node.remove();
    };
    node.addEventListener("animationend", cleanup, { once: true });
    setTimeout(cleanup, 1350);

    this.activeBursts.push(node);
    this.burstLayerEl.appendChild(node);
  }

  _markRecent(code) {
    this.recentCodes.add(code);
    if (this.recentTimers.has(code)) {
      clearTimeout(this.recentTimers.get(code));
    }
    const timer = setTimeout(() => {
      this.recentCodes.delete(code);
      this.recentTimers.delete(code);
      this._renderLabels();
      const path = this.pathByCode.get(code);
      if (path) path.classList.remove("is-recent");
    }, RECENT_HIGHLIGHT_MS);
    this.recentTimers.set(code, timer);
  }

  _renderAllProvinces(popCode = null) {
    for (const prov of TURKEY_PROVINCES) {
      const code = prov.code;
      const state = this.cityStateByCode.get(code);
      const path = this.pathByCode.get(code);
      if (!path || !state) continue;

      const tier = state.tier || 0;
      const rank = this.rankByCode.get(code) || 0;

      path.setAttribute("data-tier", String(tier));
      path.classList.remove(
        "tier-0",
        "tier-1",
        "tier-2",
        "tier-3",
        "tier-4",
        "tier-5",
        "is-rank-1",
        "is-rank-2",
        "is-rank-3"
      );
      path.classList.add(`tier-${tier}`);

      if (rank >= 1 && rank <= 3) {
        path.setAttribute("data-rank", String(rank));
        path.classList.add(`is-rank-${rank}`);
      } else {
        path.removeAttribute("data-rank");
      }

      if (this.recentCodes.has(code)) {
        path.classList.add("is-recent");
      }

      this._syncMarker(prov, state, rank, code === popCode);
    }

    // Bring Top 3 paths to front so their gold/silver/bronze strokes never
    // get clipped by neighbors. Only move them when the order changed:
    // re-appending a hovered/focused path makes it flicker and lose focus.
    if (this.provincesGroup) {
      const top = [3, 2, 1]
        .map((target) => [...this.rankByCode.entries()].find(([, rank]) => rank === target)?.[0])
        .map((code) => (code ? this.pathByCode.get(code) : null))
        .filter(Boolean);
      const tail = Array.from(this.provincesGroup.children).slice(-top.length);
      if (top.some((path, i) => tail[i] !== path)) {
        for (const path of top) this.provincesGroup.appendChild(path);
      }
    }

    this._renderLabels();
  }

  _syncMarker(prov, state, rank, shouldPop) {
    if (!this.markersGroup) return;
    const code = prov.code;
    const existing = this.markerByCode.get(code);

    if (!state || state.houses <= 0 || state.tier <= 0) {
      if (existing) {
        existing.remove();
        this.markerByCode.delete(code);
      }
      return;
    }

    const showPill =
      this.top10Codes.has(code) || this.recentCodes.has(code) || state.houses >= 5;

    let g = existing;
    const prevTier = g ? Number(g.dataset.tier || -1) : -1;
    const prevRank = g ? Number(g.dataset.rank || 0) : 0;
    const prevHouses = g ? Number(g.dataset.houses || 0) : 0;

    if (!g) {
      g = createSvgEl("g", {
        class: "building-marker",
        transform: `translate(${prov.cx}, ${prov.cy})`,
        "data-code": code,
      });
      this.markersGroup.appendChild(g);
      this.markerByCode.set(code, g);
    }

    const prevPill = g.dataset.pill === "1";
    if (prevTier !== state.tier || prevRank !== rank || prevHouses !== state.houses || prevPill !== showPill || shouldPop) {
      g.dataset.tier = String(state.tier);
      g.dataset.rank = String(rank);
      g.dataset.houses = String(state.houses);
      g.dataset.pill = showPill ? "1" : "0";

      const crownOffsetY = state.tier >= 5 ? -36 : state.tier === 4 ? -31 : state.tier === 3 ? -22 : -17;
      const crownHtml =
        rank >= 1 && rank <= 3
          ? `<g transform="translate(0, ${crownOffsetY})"><g class="crown-marker">${buildCrownMarkup(rank)}</g></g>`
          : "";

      // The pill grows with the number of digits (×7 … ×12.345).
      const pillText = `×${state.houses.toLocaleString("tr-TR")}`;
      const pillWidth = Math.max(26, Math.ceil(pillText.length * 4.6 + 8));
      const pillHtml = showPill
        ? `<g class="building-count-pill" transform="translate(0, 9.5)">
             <rect x="${-pillWidth / 2}" y="-7.5" width="${pillWidth}" height="11" rx="5.5" fill="rgba(11, 22, 34, 0.9)" stroke="rgba(244, 247, 251, 0.25)" stroke-width="0.7"/>
             <text x="0" y="-2" dominant-baseline="central" text-anchor="middle" font-size="7.5" font-weight="800" fill="#f4f7fb">${pillText}</text>
           </g>`
        : "";

      g.innerHTML = `
        <g class="building-marker-inner${shouldPop ? " is-pop" : ""}">
          <g class="building-silhouette">${buildSilhouetteMarkup(state.tier)}</g>
          ${crownHtml}
          ${pillHtml}
        </g>
      `;

      if (shouldPop) {
        const inner = g.querySelector(".building-marker-inner");
        if (inner) {
          inner.classList.remove("is-pop");
          // Trigger reflow safely for SVG pop animation without touching outer translate(cx, cy)
          void inner.getBoundingClientRect();
          inner.classList.add("is-pop");
        }
      }
    }
  }

  _renderLabels() {
    if (!this.labelsGroup) return;
    // Smart Progressive Labeling: Top 5 leading cities + recently built cities
    const visibleCodes = new Set([...this.top5Codes, ...this.recentCodes]);

    // Remove labels no longer visible
    for (const [code, el] of this.labelByCode.entries()) {
      if (!visibleCodes.has(code)) {
        el.remove();
        this.labelByCode.delete(code);
      }
    }

    for (const code of visibleCodes) {
      const prov = PROVINCE_BY_CODE.get(code);
      const state = this.cityStateByCode.get(code);
      if (!prov || !state || state.houses <= 0) continue;

      let labelEl = this.labelByCode.get(code);
      if (!labelEl) {
        // Offset label cleanly beneath count pill; nudge Yalova/Kocaeli slightly so adjacent dense provinces stay legible
        const labelOffsetY = code === "77" ? 26 : 21.5;
        labelEl = createSvgEl("text", {
          x: prov.cx,
          y: prov.cy + labelOffsetY,
          class: "province-label",
          "text-anchor": "middle",
          "data-code": code,
        });
        labelEl.textContent = prov.name;
        this.labelsGroup.appendChild(labelEl);
        this.labelByCode.set(code, labelEl);
      }
      labelEl.classList.toggle("province-label--leader", this.rankByCode.get(code) === 1);
    }
  }

  _spawnRipple(prov, housesAdded) {
    if (!this.ripplesGroup) return;
    const isBig = housesAdded >= 50;
    const isMed = housesAdded >= 10;
    const stroke = isBig ? "#f5b935" : isMed ? "#3dc2a0" : "#f2946d";
    const radius = isBig ? 18 : isMed ? 13 : 9;

    const circle = createSvgEl("circle", {
      cx: prov.cx,
      cy: prov.cy,
      r: radius,
      class: "impact-ripple",
      stroke,
      "stroke-width": isBig ? "2.4" : "1.6",
      fill: "none",
    });

    const cleanup = () => {
      if (circle.parentNode) circle.remove();
    };
    circle.addEventListener("animationend", cleanup, { once: true });
    setTimeout(cleanup, 800);
    this.ripplesGroup.appendChild(circle);
  }

  _spawnFloatingBurst(prov, { housesAdded, giftId, username }) {
    if (!this.burstLayerEl) return;

    // Cap concurrent floating badges at MAX_CONCURRENT_BURSTS (24) for 60fps gift storms
    while (this.activeBursts.length >= MAX_CONCURRENT_BURSTS) {
      const oldest = this.activeBursts.shift();
      if (oldest && oldest.parentNode) oldest.remove();
    }

    const { leftPct, topPct } = this._mapPointToLayerPct(prov.cx, prov.cy);
    // Slight horizontal jitter so rapid combo gifts on the same city don't stack identically
    const jitterX = (Math.random() - 0.5) * 2.8;

    const badge = document.createElement("div");
    badge.className = `floating-burst ${mapGiftToBurstClass(giftId, housesAdded)} tabular-num`;
    badge.style.left = `${(leftPct + jitterX).toFixed(2)}%`;
    badge.style.top = `${topPct.toFixed(2)}%`;

    const userTag = username ? ` <span class="burst-user">@${this._escapeText(username)}</span>` : "";
    badge.innerHTML = `+${formatNumber(housesAdded)} Ev${housesAdded >= 10 ? userTag : ""}`;

    const cleanup = () => {
      const idx = this.activeBursts.indexOf(badge);
      if (idx !== -1) this.activeBursts.splice(idx, 1);
      if (badge.parentNode) badge.remove();
    };

    badge.addEventListener("animationend", cleanup, { once: true });
    setTimeout(cleanup, 1300);

    this.activeBursts.push(badge);
    this.burstLayerEl.appendChild(badge);
  }

  /**
   * Converts SVG map coordinates to percentages of the burst layer. The SVG is
   * letterboxed (`xMidYMid meet`) inside a wrapper whose aspect ratio differs
   * from the map's (always in 9:16), so plain cx/width percentages would put
   * the badge far above or below the province.
   */
  _mapPointToLayerPct(cx, cy) {
    const layer = this.burstLayerEl;
    const w = layer?.clientWidth || 0;
    const h = layer?.clientHeight || 0;
    if (w <= 0 || h <= 0) {
      return { leftPct: (cx / TURKEY_MAP_WIDTH) * 100, topPct: (cy / TURKEY_MAP_HEIGHT) * 100 };
    }
    const scale = Math.min(w / TURKEY_MAP_WIDTH, h / TURKEY_MAP_HEIGHT);
    const offsetX = (w - TURKEY_MAP_WIDTH * scale) / 2;
    const offsetY = (h - TURKEY_MAP_HEIGHT * scale) / 2;
    return {
      leftPct: ((offsetX + cx * scale) / w) * 100,
      topPct: ((offsetY + cy * scale) / h) * 100,
    };
  }

  _handleHover(code, event) {
    this.hoveredCode = code;
    const path = this.pathByCode.get(code);
    if (path) path.classList.add("is-active");
    this._updateTooltipContent(code);
    this._positionTooltip(event);
    if (this.tooltipEl) this.tooltipEl.classList.add("is-visible");
  }

  _handleFocus(code) {
    this.hoveredCode = code;
    const path = this.pathByCode.get(code);
    if (path) path.classList.add("is-active");
    this._updateTooltipContent(code);
    const prov = PROVINCE_BY_CODE.get(code);
    if (prov && this.tooltipEl) {
      const { leftPct, topPct } = this._mapPointToLayerPct(prov.cx, prov.cy);
      this.tooltipEl.style.left = `${leftPct.toFixed(1)}%`;
      this.tooltipEl.style.top = `${topPct.toFixed(1)}%`;
      this.tooltipEl.classList.add("is-visible");
    }
  }

  _handleHoverEnd(code) {
    const path = this.pathByCode.get(code);
    if (path) path.classList.remove("is-active");
    if (this.hoveredCode === code) {
      this.hoveredCode = null;
      if (this.tooltipEl) this.tooltipEl.classList.remove("is-visible");
    }
  }

  _positionTooltip(event) {
    if (!this.tooltipEl || !this.svgEl) return;
    const parent = this.tooltipEl.offsetParent || this.svgEl.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    // getBoundingClientRect() is in screen pixels, but `left`/`top` are in the
    // element's own CSS pixels, which differ while the 9:16 stage is scaled.
    const scaleX = parent.offsetWidth > 0 ? rect.width / parent.offsetWidth : 1;
    const scaleY = parent.offsetHeight > 0 ? rect.height / parent.offsetHeight : 1;
    const width = parent.offsetWidth || rect.width;
    const height = parent.offsetHeight || rect.height;
    const x = (event.clientX - rect.left) / (scaleX || 1);
    const y = (event.clientY - rect.top) / (scaleY || 1);

    const clampedX = Math.max(12, Math.min(width - 12, x));
    const clampedY = Math.max(12, Math.min(height - 12, y - 14));

    this.tooltipEl.style.left = `${clampedX}px`;
    this.tooltipEl.style.top = `${clampedY}px`;
  }

  _updateTooltipContent(code) {
    if (!this.tooltipEl) return;
    const state = this.cityStateByCode.get(code);
    if (!state) return;

    const rank = this.rankByCode.get(code);
    const rankStr = rank ? ` • #${rank}` : "";
    const topBuilderStr = state.topBuilder
      ? `@${this._escapeText(state.topBuilder)}`
      : "Henüz yok";

    this.tooltipEl.innerHTML = `
      <div class="tooltip-header">
        <span class="tooltip-plate tabular-num">${state.code}</span>
        <strong class="tooltip-city">${this._escapeText(state.name)}</strong>
        <span class="tier-badge tier-badge--t${state.tier}">${this._escapeText(state.tierName)}${rankStr}</span>
      </div>
      <div class="tooltip-stats">
        <span>Ev: <strong class="tabular-num">${formatNumber(state.houses)}</strong></span>
        <span>Oyuncu: <strong class="tabular-num">${formatNumber(state.players)}</strong></span>
      </div>
      <div class="tooltip-builder">En İyi İnşaatçı: <strong>${topBuilderStr}</strong></div>
    `;
  }

  _escapeText(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
}
