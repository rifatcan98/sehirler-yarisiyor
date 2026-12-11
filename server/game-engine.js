import { EventEmitter } from 'node:events';
import {
  TURKEY_CITIES,
  CITIES_BY_CODE,
  matchCityFromComment,
  normalizePlateCode
} from './cities-data.js';
import { GIFT_CATALOG, resolveGift, resolveBuildingTier } from './gift-catalog.js';

export const CITY_LEVELS = Object.freeze([
  { level: 0, key: 'bos', label: 'Boş', minHouses: 0, buildingTier: null },
  { level: 1, key: 'koy', label: 'Köy', minHouses: 1, buildingTier: 'kulube' },
  { level: 2, key: 'kasaba', label: 'Kasaba', minHouses: 5, buildingTier: 'ev' },
  { level: 3, key: 'ilce', label: 'İlçe', minHouses: 20, buildingTier: 'apartman' },
  { level: 4, key: 'metropol', label: 'Metropol', minHouses: 50, buildingTier: 'gokdelen' },
  { level: 5, key: 'baskent', label: 'Başkent', minHouses: 150, buildingTier: 'anit' }
]);

export function getCityLevel(houses) {
  let matched = CITY_LEVELS[0];
  for (const tier of CITY_LEVELS) {
    if (houses >= tier.minHouses) {
      matched = tier;
    }
  }
  return matched;
}

function sanitizeUsername(username) {
  if (typeof username !== 'string' || !username.trim()) return 'izleyici';
  return username.trim().replace(/^@+/, '').slice(0, 40);
}

/**
 * Authoritative game engine for Şehirler Yarışıyor.
 * Manages all 81 provinces, viewer city assignments, gift-to-house progression,
 * builder combo tracking, live rankings, and #1 takeover detection.
 */
export class GameEngine extends EventEmitter {
  constructor(options = {}) {
    super();
    this.autoAssignOnGift = options.autoAssignOnGift ?? true;
    this.comboWindowMs = options.comboWindowMs ?? 12000;
    this.maxRecentEvents = options.maxRecentEvents ?? 40;
    this.round = 1;
    this.startedAt = Date.now();
    this.eventSeq = 0;

    this._initRoundState();
  }

  _initRoundState() {
    this.cities = new Map();
    for (const meta of TURKEY_CITIES) {
      this.cities.set(meta.code, {
        code: meta.code,
        plate: meta.plate,
        name: meta.name,
        region: meta.region,
        houses: 0,
        coins: 0,
        playersCount: 0,
        level: 0,
        levelKey: 'bos',
        levelLabel: 'Boş',
        buildingTier: null,
        lastBuiltAt: null,
        lastBuilder: null
      });
    }

    /** @type {Map<string, { userId: string, username: string, nickname: string, avatarUrl: string | null, cityCode: string, joinedAt: number }>} */
    this.players = new Map();

    /** @type {Map<string, { userId: string, username: string, nickname: string, avatarUrl: string | null, cityCode: string, cityName: string, housesBuilt: number, coinsSpent: number, giftsSent: number, combo: number, bestCombo: number, lastGiftAt: number }>} */
    this.builders = new Map();

    this.recentEvents = [];
    this.currentLeaderCode = null;
    this.stats = {
      totalHouses: 0,
      totalCoins: 0,
      totalGifts: 0,
      totalPlayers: 0,
      activeCities: 0,
      takeoverCount: 0
    };
  }

  _pushRecentEvent(entry) {
    this.recentEvents.unshift(entry);
    if (this.recentEvents.length > this.maxRecentEvents) {
      this.recentEvents.length = this.maxRecentEvents;
    }
  }

  _pickAutoAssignCityCode() {
    const active = [];
    for (const city of this.cities.values()) {
      if (city.houses > 0 || city.playersCount > 0) {
        active.push(city.code);
      }
    }
    if (active.length > 0) {
      return active[Math.floor(Math.random() * active.length)];
    }
    const idx = Math.floor(Math.random() * TURKEY_CITIES.length);
    return TURKEY_CITIES[idx].code;
  }

  _recalculateActiveCities() {
    let active = 0;
    for (const city of this.cities.values()) {
      if (city.houses > 0) active += 1;
    }
    this.stats.activeCities = active;
  }

  getTopCities(limit = 10) {
    return Array.from(this.cities.values())
      .filter((c) => c.houses > 0 || c.playersCount > 0)
      .sort((a, b) => {
        if (b.houses !== a.houses) return b.houses - a.houses;
        if (b.coins !== a.coins) return b.coins - a.coins;
        if (b.playersCount !== a.playersCount) return b.playersCount - a.playersCount;
        return a.plate - b.plate;
      })
      .slice(0, limit)
      .map((city, idx) => ({
        rank: idx + 1,
        code: city.code,
        plate: city.plate,
        name: city.name,
        region: city.region,
        houses: city.houses,
        coins: city.coins,
        playersCount: city.playersCount,
        level: city.level,
        levelKey: city.levelKey,
        levelLabel: city.levelLabel,
        buildingTier: city.buildingTier
      }));
  }

  getTopBuilders(limit = 10) {
    return Array.from(this.builders.values())
      .sort((a, b) => {
        if (b.housesBuilt !== a.housesBuilt) return b.housesBuilt - a.housesBuilt;
        if (b.coinsSpent !== a.coinsSpent) return b.coinsSpent - a.coinsSpent;
        return b.giftsSent - a.giftsSent;
      })
      .slice(0, limit)
      .map((builder, idx) => ({
        rank: idx + 1,
        userId: builder.userId,
        username: builder.username,
        nickname: builder.nickname,
        avatarUrl: builder.avatarUrl,
        cityCode: builder.cityCode,
        cityName: builder.cityName,
        housesBuilt: builder.housesBuilt,
        coinsSpent: builder.coinsSpent,
        giftsSent: builder.giftsSent,
        combo: builder.combo,
        bestCombo: builder.bestCombo
      }));
  }

  /**
   * Handles a viewer comment to join or switch their active city.
   * Returns the join event payload or null if the comment did not match a province.
   */
  handleComment({ userId, username, nickname, avatarUrl = null, text }) {
    const matchedCity = matchCityFromComment(text);
    if (!matchedCity) return null;

    const cleanUsername = sanitizeUsername(username);
    const resolvedUserId = String(userId || cleanUsername.toLocaleLowerCase('tr-TR'));
    const displayNick = (nickname && String(nickname).trim()) || cleanUsername;
    const now = Date.now();

    const existing = this.players.get(resolvedUserId);
    const previousCityCode = existing ? existing.cityCode : null;

    if (previousCityCode === matchedCity.code) {
      return {
        id: ++this.eventSeq,
        type: 'player:join',
        userId: resolvedUserId,
        username: cleanUsername,
        nickname: displayNick,
        avatarUrl,
        cityCode: matchedCity.code,
        cityName: matchedCity.name,
        previousCityCode,
        switched: false,
        unchanged: true,
        playersCount: this.cities.get(matchedCity.code).playersCount,
        timestamp: now
      };
    }

    if (previousCityCode && this.cities.has(previousCityCode)) {
      const prevCity = this.cities.get(previousCityCode);
      prevCity.playersCount = Math.max(0, prevCity.playersCount - 1);
    }

    const targetCity = this.cities.get(matchedCity.code);
    targetCity.playersCount += 1;

    this.players.set(resolvedUserId, {
      userId: resolvedUserId,
      username: cleanUsername,
      nickname: displayNick,
      avatarUrl,
      cityCode: matchedCity.code,
      joinedAt: now
    });

    this.stats.totalPlayers = this.players.size;

    const joinEvent = {
      id: ++this.eventSeq,
      type: 'player:join',
      userId: resolvedUserId,
      username: cleanUsername,
      nickname: displayNick,
      avatarUrl,
      cityCode: targetCity.code,
      cityName: targetCity.name,
      previousCityCode,
      switched: Boolean(previousCityCode),
      unchanged: false,
      playersCount: targetCity.playersCount,
      city: { ...targetCity },
      stats: { ...this.stats },
      timestamp: now
    };

    this._pushRecentEvent({
      id: joinEvent.id,
      type: 'join',
      username: cleanUsername,
      nickname: displayNick,
      cityCode: targetCity.code,
      cityName: targetCity.name,
      switched: joinEvent.switched,
      timestamp: now
    });

    this.emit('player:join', joinEvent);
    return joinEvent;
  }

  /**
   * Handles a TikTok gift (or simulated gift) and builds houses in the viewer's city.
   */
  handleGift({
    userId,
    username,
    nickname,
    avatarUrl = null,
    giftId,
    giftName,
    diamondCount,
    repeatCount = 1,
    cityCode = null
  }) {
    const safeRepeat = Math.max(1, Math.min(500, Math.round(Number(repeatCount) || 1)));
    const cleanUsername = sanitizeUsername(username);
    const resolvedUserId = String(userId || cleanUsername.toLocaleLowerCase('tr-TR'));
    const displayNick = (nickname && String(nickname).trim()) || cleanUsername;
    const now = Date.now();

    const gift = resolveGift({ giftId, giftName, diamondCount });

    // Determine target city: explicit cityCode -> player's joined city -> auto-assign
    let targetCode = normalizePlateCode(cityCode);
    if (targetCode && !CITIES_BY_CODE.has(targetCode)) {
      targetCode = null;
    }

    let autoAssigned = false;
    const existingPlayer = this.players.get(resolvedUserId);

    if (!targetCode && existingPlayer) {
      targetCode = existingPlayer.cityCode;
    }

    if (!targetCode) {
      if (!this.autoAssignOnGift) {
        return null;
      }
      targetCode = this._pickAutoAssignCityCode();
      autoAssigned = true;
    }

    // Ensure player is registered to targetCode if they weren't registered yet
    if (!existingPlayer) {
      const joinedCity = this.cities.get(targetCode);
      joinedCity.playersCount += 1;
      this.players.set(resolvedUserId, {
        userId: resolvedUserId,
        username: cleanUsername,
        nickname: displayNick,
        avatarUrl,
        cityCode: targetCode,
        joinedAt: now
      });
      this.stats.totalPlayers = this.players.size;
    }

    const city = this.cities.get(targetCode);
    const housesAdded = gift.houses * safeRepeat;
    const coinsAdded = gift.coins * safeRepeat;
    const previousLevel = city.level;

    city.houses += housesAdded;
    city.coins += coinsAdded;
    city.lastBuiltAt = now;
    city.lastBuilder = cleanUsername;

    const nextLevelInfo = getCityLevel(city.houses);
    city.level = nextLevelInfo.level;
    city.levelKey = nextLevelInfo.key;
    city.levelLabel = nextLevelInfo.label;
    city.buildingTier = nextLevelInfo.buildingTier;

    // Update builder & combo tracking
    let builder = this.builders.get(resolvedUserId);
    if (!builder) {
      builder = {
        userId: resolvedUserId,
        username: cleanUsername,
        nickname: displayNick,
        avatarUrl,
        cityCode: city.code,
        cityName: city.name,
        housesBuilt: 0,
        coinsSpent: 0,
        giftsSent: 0,
        combo: 0,
        bestCombo: 0,
        lastGiftAt: 0
      };
      this.builders.set(resolvedUserId, builder);
    }

    const withinCombo = now - builder.lastGiftAt <= this.comboWindowMs;
    builder.combo = withinCombo ? builder.combo + safeRepeat : safeRepeat;
    builder.bestCombo = Math.max(builder.bestCombo, builder.combo);
    builder.lastGiftAt = now;
    builder.housesBuilt += housesAdded;
    builder.coinsSpent += coinsAdded;
    builder.giftsSent += safeRepeat;
    builder.cityCode = city.code;
    builder.cityName = city.name;
    builder.nickname = displayNick;
    if (avatarUrl) builder.avatarUrl = avatarUrl;

    // Update global stats
    this.stats.totalHouses += housesAdded;
    this.stats.totalCoins += coinsAdded;
    this.stats.totalGifts += safeRepeat;
    this._recalculateActiveCities();

    const topCities = this.getTopCities(10);
    const topBuilders = this.getTopBuilders(10);

    // Determine #1 leader takeover
    const previousLeaderCode = this.currentLeaderCode;
    const newLeader = topCities.length > 0 && topCities[0].houses > 0 ? topCities[0] : null;
    let takeoverEvent = null;

    if (newLeader) {
      if (previousLeaderCode && previousLeaderCode !== newLeader.code) {
        const prevLeaderCity = this.cities.get(previousLeaderCode);
        this.stats.takeoverCount += 1;
        takeoverEvent = {
          id: ++this.eventSeq,
          type: 'city:takeover',
          round: this.round,
          newLeader: { ...newLeader },
          previousLeader: prevLeaderCity
            ? {
                code: prevLeaderCity.code,
                name: prevLeaderCity.name,
                houses: prevLeaderCity.houses,
                level: prevLeaderCity.level,
                levelLabel: prevLeaderCity.levelLabel
              }
            : null,
          triggerPlayer: {
            userId: resolvedUserId,
            username: cleanUsername,
            nickname: displayNick,
            giftName: gift.label,
            housesAdded
          },
          timestamp: now
        };
      }
      this.currentLeaderCode = newLeader.code;
    }

    const visualTier = resolveBuildingTier(housesAdded);
    const buildEvent = {
      id: ++this.eventSeq,
      type: 'city:build',
      round: this.round,
      userId: resolvedUserId,
      username: cleanUsername,
      nickname: displayNick,
      avatarUrl,
      cityCode: city.code,
      cityName: city.name,
      autoAssigned,
      gift: {
        id: gift.id,
        name: gift.name,
        label: gift.label,
        emoji: gift.emoji,
        coins: gift.coins,
        houses: gift.houses,
        tier: gift.tier,
        effect: gift.effect
      },
      repeatCount: safeRepeat,
      housesAdded,
      coinsAdded,
      visualTier,
      combo: builder.combo,
      leveledUp: city.level > previousLevel,
      city: { ...city },
      topCities,
      topBuilders,
      stats: { ...this.stats },
      timestamp: now
    };

    this._pushRecentEvent({
      id: buildEvent.id,
      type: 'build',
      username: cleanUsername,
      nickname: displayNick,
      cityCode: city.code,
      cityName: city.name,
      giftId: gift.id,
      giftLabel: gift.label,
      giftEmoji: gift.emoji,
      housesAdded,
      visualTier,
      combo: builder.combo,
      autoAssigned,
      timestamp: now
    });

    if (takeoverEvent) {
      this._pushRecentEvent({
        id: takeoverEvent.id,
        type: 'takeover',
        username: cleanUsername,
        nickname: displayNick,
        cityCode: newLeader.code,
        cityName: newLeader.name,
        previousCityName: takeoverEvent.previousLeader?.name || null,
        houses: newLeader.houses,
        timestamp: now
      });
    }

    this.emit('city:build', buildEvent);
    if (takeoverEvent) {
      this.emit('city:takeover', takeoverEvent);
    }

    return { buildEvent, takeoverEvent };
  }

  /**
   * Resets the current round, clears city houses & leaderboards, and increments round number.
   */
  resetRound() {
    this.round += 1;
    this.startedAt = Date.now();
    this._initRoundState();
    const snapshot = this.getSnapshot();
    this.emit('round:reset', snapshot);
    return snapshot;
  }

  /**
   * Returns a complete JSON-serializable state snapshot for HTTP & WebSocket sync.
   */
  getSnapshot(extra = {}) {
    const citiesObj = {};
    for (const [code, city] of this.cities.entries()) {
      citiesObj[code] = { ...city };
    }

    return {
      round: this.round,
      startedAt: this.startedAt,
      leaderCode: this.currentLeaderCode,
      cities: citiesObj,
      topCities: this.getTopCities(10),
      topBuilders: this.getTopBuilders(10),
      recentEvents: this.recentEvents.slice(0, 25),
      stats: { ...this.stats },
      giftCatalog: GIFT_CATALOG,
      cityLevels: CITY_LEVELS,
      ...extra
    };
  }
}
