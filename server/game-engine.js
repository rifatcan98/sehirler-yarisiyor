import { EventEmitter } from 'node:events';
import {
  TURKEY_CITIES,
  CITIES_BY_CODE,
  matchCityFromComment,
  resolveCityCode
} from './cities-data.js';
import { GIFT_CATALOG, resolveGift, resolveBuildingTier } from './gift-catalog.js';
import { isGameQuestion } from './chat-intents.js';

export const CITY_LEVELS = Object.freeze([
  { level: 0, key: 'bos', label: 'Boş', minHouses: 0, buildingTier: null },
  { level: 1, key: 'koy', label: 'Köy', minHouses: 1, buildingTier: 'kulube' },
  { level: 2, key: 'kasaba', label: 'Kasaba', minHouses: 5, buildingTier: 'ev' },
  { level: 3, key: 'ilce', label: 'İlçe', minHouses: 20, buildingTier: 'apartman' },
  { level: 4, key: 'metropol', label: 'Metropol', minHouses: 50, buildingTier: 'gokdelen' },
  { level: 5, key: 'baskent', label: 'Başkent', minHouses: 150, buildingTier: 'anit' }
]);

export const GOLDEN_MINUTE_THRESHOLD_SEC = 60;
export const TEAM_FIRE_WINDOW_MS = 20000;
export const TEAM_FIRE_DURATION_MS = 25000;
export const TEAM_FIRE_MIN_PLAYERS = 3;
export const TEAM_FIRE_MULTIPLIER = 1.5;
export const CLOSE_RACE_MAX_GAP = 10;
export const CLOSE_RACE_MIN_LEADER_HOUSES = 5;
export const MAX_SHIELD_DURATION_MS = 120000;
export const MAX_PENDING_GIFTS = 500;
export const STATE_SCHEMA_VERSION = 1;

/**
 * Free TikTok interactions (likes, follows, shares) reward the viewer's city
 * with a few houses. A viewer who joined a city gets `firstLikeHouses` free
 * house(s) for their first like of the round; after that likes only add a
 * house per `likesPerHouse` likes city-wide, and every viewer is capped per
 * round. Gifts stay far more valuable.
 */
export const DEFAULT_SOCIAL_REWARDS = Object.freeze({
  like: Object.freeze({ firstLikeHouses: 1, likesPerHouse: 100, maxLikesPerUserPerRound: 2000 }),
  follow: Object.freeze({ houses: 1, maxPerUserPerRound: 1 }),
  share: Object.freeze({ houses: 1, maxPerUserPerRound: 3 })
});

const SOCIAL_GIFT_META = Object.freeze({
  like: { id: 'like', name: 'Like', label: 'Beğeni', emoji: '❤️' },
  follow: { id: 'follow', name: 'Follow', label: 'Takip', emoji: '➕' },
  share: { id: 'share', name: 'Share', label: 'Paylaşım', emoji: '🔁' }
});

function finiteOr(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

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
  if (typeof username !== 'string') return 'izleyici';
  return username.trim().replace(/^@+/, '').trim().slice(0, 40) || 'izleyici';
}

/**
 * Lookup key for a username. TikTok handles are case-insensitive ASCII, but
 * tr-TR lower-casing turns `I` into `ı` (so `Istanbul_34` ≠ `istanbul_34`);
 * fold the dotless ı back so both spellings are one viewer.
 */
function usernameKey(username) {
  return String(username || '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i');
}

/**
 * Authoritative game engine for Şehirler Yarışıyor.
 * Manages all 81 provinces, viewer city assignments, gift-to-house progression,
 * sabotage/shield tactics, city mayors, team fire combos, round timers with
 * 2x Golden Minute, close-race tension detection, live rankings, and #1 takeovers.
 */
export class GameEngine extends EventEmitter {
  constructor(options = {}) {
    super();
    this.autoAssignOnGift = options.autoAssignOnGift ?? true;
    this.comboWindowMs = options.comboWindowMs ?? 12000;
    this.maxRecentEvents = options.maxRecentEvents ?? 40;
    // `socialRewards: false` turns like/follow/share rewards off entirely.
    this.socialRewards =
      options.socialRewards === false
        ? null
        : {
            like: { ...DEFAULT_SOCIAL_REWARDS.like, ...(options.socialRewards?.like || {}) },
            follow: { ...DEFAULT_SOCIAL_REWARDS.follow, ...(options.socialRewards?.follow || {}) },
            share: { ...DEFAULT_SOCIAL_REWARDS.share, ...(options.socialRewards?.share || {}) }
          };
    this.round = 1;
    this.startedAt = Date.now();
    this.eventSeq = 0;

    // Cross-round championship history
    /** @type {Map<string, number>} */
    this.cityWins = new Map();
    this.winStreak = { code: null, name: null, count: 0 };
    this.lastRoundSummary = null;

    // Round timer & Golden Minute state
    this.roundDurationSec = Number.isFinite(Number(options.roundDurationSec))
      ? Math.max(0, Math.round(Number(options.roundDurationSec)))
      : 300;
    this.roundRemainingSec = this.roundDurationSec;
    this.roundTimerRunning = false;
    this._roundInterval = null;
    this._nextRoundTimeout = null;
    this.autoAdvanceDelayMs = options.autoAdvanceDelayMs ?? 10000;
    // "Otomatik yeni tur": every new round starts its countdown right away
    // instead of waiting for the first gift or the Start button.
    this.autoRestart = options.autoRestart === true;

    // Gifts received while the champion overlay is shown (between finishRound()
    // and the automatic resetRound()) are queued and replayed in the next round
    // instead of being wiped together with the finished round.
    /** @type {Array<object>} */
    this._pendingGifts = [];

    /** @type {Map<string, { userId: string, username: string, nickname: string, avatarUrl: string | null, cityCode: string, joinedAt: number }>} */
    this.players = new Map();
    // Extra TikTok ids that belong to an existing viewer (id -> player key).
    this.playerAliases = new Map();

    // Stream-wide audience log for the admin panel (kept across rounds):
    // everyone who entered, commented, liked or gifted, joined a city or not.
    /** @type {Map<string, object>} lower-case username -> activity */
    this.viewers = new Map();
    this.maxViewers = options.maxViewers ?? 5000;
    /** Every chat message (also those that matched no city), newest first. */
    this.recentComments = [];
    this.maxRecentComments = options.maxRecentComments ?? 300;
    this.commentSeq = 0;

    // "Şehrini yaz" call-outs (nextCityCallout): viewers seen for at least
    // calloutMinAgeMs, still active, without a city; each at most
    // calloutMaxPerRound times per round, at most calloutMaxNames at once.
    this.calloutMinAgeMs = options.calloutMinAgeMs ?? 60_000;
    this.calloutActiveWithinMs = options.calloutActiveWithinMs ?? 5 * 60_000;
    this.calloutMaxNames = options.calloutMaxNames ?? 3;
    this.calloutMaxPerRound = options.calloutMaxPerRound ?? 2;

    this._initRoundState();
  }

  /**
   * Updates the audience log entry of a viewer (created on first sight).
   * `patch(entry)` mutates the entry. Returns the entry, or null for an
   * unnamed sender.
   */
  _touchViewer({ userId, username, nickname, avatarUrl }, patch) {
    const clean = sanitizeUsername(username);
    if (clean === 'izleyici') return null;
    const key = usernameKey(clean);
    const now = Date.now();
    let entry = this.viewers.get(key);
    if (!entry) {
      entry = {
        username: clean,
        nickname: clean,
        userId: null,
        avatarUrl: null,
        firstSeenAt: now,
        lastActiveAt: now,
        enteredAt: null,
        visits: 0,
        comments: 0,
        lastComment: null,
        lastCommentAt: null,
        likes: 0,
        follows: 0,
        shares: 0,
        gifts: 0,
        coins: 0,
        houses: 0
      };
      this.viewers.set(key, entry);
      if (this.viewers.size > this.maxViewers) this._evictOldestViewer();
    }
    if (nickname && String(nickname).trim()) entry.nickname = String(nickname).trim().slice(0, 60);
    if (userId !== undefined && userId !== null && String(userId).trim()) entry.userId = String(userId).trim();
    if (typeof avatarUrl === 'string' && /^https:\/\//.test(avatarUrl)) entry.avatarUrl = avatarUrl;
    entry.lastActiveAt = now;
    if (patch) patch(entry, now);
    return entry;
  }

  _evictOldestViewer() {
    let oldestKey = null;
    let oldestAt = Infinity;
    for (const [key, v] of this.viewers) {
      if (v.lastActiveAt < oldestAt) {
        oldestAt = v.lastActiveAt;
        oldestKey = key;
      }
    }
    if (oldestKey) this.viewers.delete(oldestKey);
  }

  /**
   * A viewer entered the LIVE (TikTok member event). Only logged for the admin
   * panel; joining a city still needs a comment. Emits `viewer:enter`.
   */
  handleViewerEnter({ userId, username, nickname, avatarUrl = null } = {}) {
    const entry = this._touchViewer({ userId, username, nickname, avatarUrl }, (v, now) => {
      v.enteredAt = now;
      v.visits += 1;
    });
    if (!entry) return null;
    const event = {
      username: entry.username,
      nickname: entry.nickname,
      avatarUrl: entry.avatarUrl,
      visits: entry.visits,
      joinedCity: this._cityOfUsername(entry.username),
      timestamp: entry.enteredAt
    };
    this.emit('viewer:enter', event);
    return event;
  }

  /**
   * Picks viewers to call out on screen ("@zeynep, @mert: şehrinizi yazın!"):
   * seen at least `calloutMinAgeMs` ago, active within
   * `calloutActiveWithinMs`, without a city, called out fewer than
   * `calloutMaxPerRound` times this round; viewers called out less often
   * first, then the most recently active, at most `calloutMaxNames`. Emits
   * `viewer:callout` and returns it, or null.
   */
  nextCityCallout(now = Date.now()) {
    if (this.isIntermission()) return null;
    const withCity = new Set();
    for (const player of this.players.values()) withCity.add(usernameKey(player.username));
    const eligible = [];
    for (const [key, viewer] of this.viewers) {
      if (now - viewer.lastActiveAt > this.calloutActiveWithinMs) continue;
      if (withCity.has(key)) continue;
      if (now - viewer.firstSeenAt < this.calloutMinAgeMs) continue;
      const count = this.calloutCounts.get(key) || 0;
      if (count >= this.calloutMaxPerRound) continue;
      eligible.push({ key, viewer, count });
    }
    if (eligible.length === 0) return null;
    // Fair rotation: names not called out yet first, then the most active.
    eligible.sort((a, b) => a.count - b.count || b.viewer.lastActiveAt - a.viewer.lastActiveAt);
    const picks = eligible.slice(0, this.calloutMaxNames).map(({ key, viewer }) => [key, viewer]);
    for (const [key] of picks) this.calloutCounts.set(key, (this.calloutCounts.get(key) || 0) + 1);
    const event = {
      viewers: picks.map(([, v]) => ({ username: v.username, nickname: v.nickname })),
      round: this.round,
      timestamp: now
    };
    this.emit('viewer:callout', event);
    return event;
  }

  _cityOfUsername(username) {
    const key = this._findPlayerKeyByUsername(usernameKey(username));
    const player = key ? this.players.get(key) : null;
    const city = player ? this.cities.get(player.cityCode) : null;
    return city ? { code: city.code, name: city.name } : null;
  }

  /**
   * The audience log for the admin panel.
   * filter: all | joined | notJoined | live | test; sort: recent | comments |
   * likes | gifts | houses | name.
   */
  getViewers({ limit = 300, search = '', filter = 'all', sort = 'recent' } = {}) {
    const max = Math.max(1, Math.min(2000, Math.round(finiteOr(limit, 300))));
    const needle = typeof search === 'string' ? search.trim().toLocaleLowerCase('tr-TR') : '';
    const cityByName = new Map();
    for (const p of this.players.values()) {
      cityByName.set(usernameKey(p.username), p.cityCode);
    }
    const counts = { all: 0, joined: 0, notJoined: 0, live: 0, test: 0 };
    const totals = { comments: 0, likes: 0, gifts: 0, coins: 0 };
    const rows = [];
    for (const [key, v] of this.viewers) {
      const cityCode = cityByName.get(key) || null;
      const city = cityCode ? this.cities.get(cityCode) : null;
      const isTest = key.startsWith('test_');
      counts.all += 1;
      totals.comments += v.comments;
      totals.likes += v.likes;
      totals.gifts += v.gifts;
      totals.coins += v.coins;
      counts[city ? 'joined' : 'notJoined'] += 1;
      counts[isTest ? 'test' : 'live'] += 1;
      if (filter === 'joined' && !city) continue;
      if (filter === 'notJoined' && city) continue;
      if (filter === 'live' && isTest) continue;
      if (filter === 'test' && !isTest) continue;
      if (
        needle &&
        ![v.username, v.nickname, city?.name, v.lastComment].some((x) =>
          String(x || '').toLocaleLowerCase('tr-TR').includes(needle)
        )
      ) {
        continue;
      }
      rows.push({ ...v, isTest, cityCode: city?.code || null, cityName: city?.name || null });
    }
    const sorts = {
      comments: (a, b) => b.comments - a.comments,
      likes: (a, b) => b.likes - a.likes,
      gifts: (a, b) => b.coins - a.coins || b.gifts - a.gifts,
      houses: (a, b) => b.houses - a.houses,
      name: (a, b) => a.username.localeCompare(b.username, 'tr')
    };
    // Own keys only: `sort` comes from the query string ("hasOwnProperty").
    const by = typeof sort === 'string' && Object.hasOwn(sorts, sort) ? sorts[sort] : null;
    rows.sort((a, b) => (by ? by(a, b) : 0) || b.lastActiveAt - a.lastActiveAt);
    return { total: rows.length, counts, totals, viewers: rows.slice(0, max) };
  }

  getRecentComments(limit = 100) {
    const max = Math.max(1, Math.min(this.maxRecentComments, Math.round(finiteOr(limit, 100))));
    return this.recentComments.slice(0, max);
  }

  /**
   * True while a finished round waits for its automatic reset.
   */
  isIntermission() {
    return Boolean(this._nextRoundTimeout);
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
        lastBuilder: null,
        mayor: null,
        shieldUntil: 0,
        teamFireUntil: 0,
        likes: 0,
        likeProgress: 0,
        wins: this.cityWins.get(meta.code) || 0
      });
    }

    // Per-round like/follow/share usage per viewer (`${type}:${userId}` -> count).
    /** @type {Map<string, number>} */
    this.socialUsage = new Map();

    // Per-round "şehrini yaz" call-outs per viewer (username key -> count).
    /** @type {Map<string, number>} */
    this.calloutCounts = new Map();

    // Viewers keep their chosen city across rounds, so their gifts never get
    // auto-assigned to a random province after a round change.
    for (const player of this.players.values()) {
      const city = this.cities.get(player.cityCode);
      if (city) city.playersCount += 1;
    }

    /** @type {Map<string, { userId: string, username: string, nickname: string, avatarUrl: string | null, cityCode: string, cityName: string, housesBuilt: number, coinsSpent: number, giftsSent: number, combo: number, bestCombo: number, lastGiftAt: number }>} */
    this.builders = new Map();

    /** @type {Map<string, Map<string, { userId: string, username: string, nickname: string, houses: number }>>} */
    this.cityBuilders = new Map();

    /** @type {Map<string, Array<{ userId: string, ts: number }>>} */
    this.cityRecentBuilders = new Map();

    this.recentEvents = [];
    this.currentLeaderCode = null;
    this.stats = {
      totalHouses: 0,
      totalCoins: 0,
      totalGifts: 0,
      totalPlayers: this.players.size,
      activeCities: 0,
      takeoverCount: 0,
      sabotageCount: 0,
      shieldCount: 0,
      totalLikes: 0,
      totalFollows: 0,
      totalShares: 0
    };
  }

  _applyCityLevel(city) {
    const info = getCityLevel(city.houses);
    city.level = info.level;
    city.levelKey = info.key;
    city.levelLabel = info.label;
    city.buildingTier = info.buildingTier;
  }

  _serializeCity(city, now = Date.now()) {
    return {
      ...city,
      wins: this.cityWins.get(city.code) || 0,
      mayor: city.mayor ? { ...city.mayor } : null,
      shieldActive: city.shieldUntil > now,
      shieldRemainingSec: city.shieldUntil > now ? Math.ceil((city.shieldUntil - now) / 1000) : 0,
      teamFireActive: city.teamFireUntil > now,
      teamFireRemainingSec: city.teamFireUntil > now ? Math.ceil((city.teamFireUntil - now) / 1000) : 0
    };
  }

  _pushRecentEvent(entry) {
    this.recentEvents.unshift(entry);
    if (this.recentEvents.length > this.maxRecentEvents) {
      this.recentEvents.length = this.maxRecentEvents;
    }
  }

  /**
   * The key a viewer is stored under. Live TikTok events carry the viewer's
   * numeric id; the admin panel and old payloads may only know the username.
   * Without care the same person ends up twice in `players` (a second,
   * randomly auto-assigned copy). So:
   * - with an id: an entry stored under the bare username (created without
   *   an id) is merged into the id;
   * - with an id we have never seen: if a viewer with the same username is
   *   already playing, it is the same person (TikTok handles are unique).
   *   Live TikTok messages do not always carry the same id field for one
   *   person (e.g. a comment and a gift), which used to create a copy in
   *   the same city. The new id is remembered as an alias of that viewer;
   * - without an id: an existing viewer with the same username is reused.
   */
  _resolvePlayerKey(userId, username) {
    const cleanUsername = sanitizeUsername(username);
    const nameKey = usernameKey(cleanUsername);
    const id = userId === undefined || userId === null ? '' : String(userId).trim();
    if (id) {
      const alias = this.playerAliases.get(id);
      if (alias && this.players.has(alias)) return alias;
      if (alias) this.playerAliases.delete(id);
      if (id !== nameKey && cleanUsername !== 'izleyici' && this.players.has(nameKey)) {
        this._mergePlayerKeys(nameKey, id);
      }
      if (!this.players.has(id) && cleanUsername !== 'izleyici') {
        const sameName = this._findPlayerKeyByUsername(nameKey);
        if (sameName) {
          this.playerAliases.set(id, sameName);
          return sameName;
        }
      }
      return id;
    }
    if (this.players.has(nameKey)) return nameKey;
    if (cleanUsername !== 'izleyici') {
      const sameName = this._findPlayerKeyByUsername(nameKey);
      if (sameName) return sameName;
    }
    return nameKey;
  }

  _findPlayerKeyByUsername(nameKey) {
    if (!nameKey) return null;
    for (const player of this.players.values()) {
      if (usernameKey(player.username) === nameKey) return player.userId;
    }
    return null;
  }

  /** Moves everything stored under `fromKey` to `toKey` (merging counters). */
  _mergePlayerKeys(fromKey, toKey) {
    if (fromKey === toKey) return;
    const from = this.players.get(fromKey);
    if (from) {
      this.players.delete(fromKey);
      if (this.players.has(toKey)) {
        const fromCity = this.cities.get(from.cityCode);
        if (fromCity) fromCity.playersCount = Math.max(0, fromCity.playersCount - 1);
      } else {
        this.players.set(toKey, { ...from, userId: toKey });
      }
      this.stats.totalPlayers = this.players.size;
    }

    const fromBuilder = this.builders.get(fromKey);
    if (fromBuilder) {
      this.builders.delete(fromKey);
      const target = this.builders.get(toKey);
      if (target) {
        target.housesBuilt += fromBuilder.housesBuilt || 0;
        target.coinsSpent += fromBuilder.coinsSpent || 0;
        target.giftsSent += fromBuilder.giftsSent || 0;
        target.bestCombo = Math.max(target.bestCombo || 0, fromBuilder.bestCombo || 0);
        target.lastGiftAt = Math.max(target.lastGiftAt || 0, fromBuilder.lastGiftAt || 0);
      } else {
        this.builders.set(toKey, { ...fromBuilder, userId: toKey });
      }
    }

    for (const [code, map] of this.cityBuilders.entries()) {
      const entry = map.get(fromKey);
      if (entry) {
        map.delete(fromKey);
        const target = map.get(toKey);
        if (target) target.houses += entry.houses || 0;
        else map.set(toKey, { ...entry, userId: toKey });
      }
      const city = this.cities.get(code);
      const merged = map.get(toKey);
      // The merged viewer is the mayor if either half was, or if the
      // combined houses now beat the current mayor.
      if (
        city &&
        merged &&
        (!city.mayor || [fromKey, toKey].includes(city.mayor.userId) || merged.houses > city.mayor.houses)
      ) {
        city.mayor = { userId: toKey, username: merged.username, nickname: merged.nickname, houses: merged.houses };
      }
    }

    // Team fire counts distinct builders: one person must not count twice.
    for (const list of this.cityRecentBuilders.values()) {
      for (const item of list) {
        if (item.userId === fromKey) item.userId = toKey;
      }
    }

    for (const [key, value] of Array.from(this.socialUsage.entries())) {
      const sep = key.indexOf(':');
      if (sep < 0 || key.slice(sep + 1) !== fromKey) continue;
      const type = key.slice(0, sep);
      this.socialUsage.delete(key);
      const targetKey = `${type}:${toKey}`;
      this.socialUsage.set(targetKey, (this.socialUsage.get(targetKey) || 0) + value);
    }
  }

  _pickAutoAssignCityCode(excludeCode = null) {
    const active = [];
    for (const city of this.cities.values()) {
      if (city.code !== excludeCode && (city.houses > 0 || city.playersCount > 0)) {
        active.push(city.code);
      }
    }
    if (active.length > 0) {
      return active[Math.floor(Math.random() * active.length)];
    }
    const pool = TURKEY_CITIES.filter((city) => city.code !== excludeCode);
    return pool[Math.floor(Math.random() * pool.length)].code;
  }

  _recalculateActiveCities() {
    let active = 0;
    for (const city of this.cities.values()) {
      if (city.houses > 0) active += 1;
    }
    this.stats.activeCities = active;
  }

  getTimerState() {
    const isGoldenMinute =
      this.roundDurationSec > 0 &&
      this.roundRemainingSec > 0 &&
      this.roundRemainingSec <= GOLDEN_MINUTE_THRESHOLD_SEC;

    return {
      round: this.round,
      durationSec: this.roundDurationSec,
      remainingSec: this.roundRemainingSec,
      running: this.roundTimerRunning,
      autoRestart: this.autoRestart,
      isGoldenMinute,
      multiplier: isGoldenMinute ? 2 : 1
    };
  }

  configureRoundTimer({ durationSec, running, finishNow, autoRestart } = {}) {
    if (typeof autoRestart === 'boolean') {
      this.autoRestart = autoRestart;
      // Switching the auto mode alone never ends the champion screen early.
      if (durationSec === undefined && running === undefined && finishNow !== true) {
        const timerState = this.getTimerState();
        this.emit('timer:tick', timerState);
        return timerState;
      }
    }

    if (this._nextRoundTimeout) {
      // The previous round already ended: "Turu Bitir" again is a no-op, any
      // other timer change starts the next round right away (and replays
      // gifts queued during the champion overlay).
      if (finishNow === true) return this.lastRoundSummary;
      this.resetRound();
    }

    if (durationSec !== undefined) {
      const parsed = Math.max(0, Math.min(3600, Math.round(Number(durationSec) || 0)));
      this.roundDurationSec = parsed;
      this.roundRemainingSec = parsed;
      if (parsed === 0) {
        this._stopTimerInterval();
      }
    }

    if (finishNow === true) {
      return this.finishRound();
    }

    if (typeof running === 'boolean') {
      if (running && this.roundDurationSec > 0) {
        if (this.roundRemainingSec <= 0) {
          this.roundRemainingSec = this.roundDurationSec;
        }
        this._startTimerInterval();
      } else {
        this._stopTimerInterval();
      }
    }

    const timerState = this.getTimerState();
    this.emit('timer:tick', timerState);
    return timerState;
  }

  _startTimerInterval() {
    if (this.roundDurationSec <= 0) return;
    if (this._roundInterval) {
      this.roundTimerRunning = true;
      return;
    }
    this.roundTimerRunning = true;
    this._roundInterval = setInterval(() => {
      if (!this.roundTimerRunning || this.roundDurationSec <= 0) return;
      this.roundRemainingSec = Math.max(0, this.roundRemainingSec - 1);
      const timerState = this.getTimerState();
      this.emit('timer:tick', timerState);

      if (this.roundRemainingSec <= 0) {
        this.finishRound();
      }
    }, 1000);
    this._roundInterval.unref?.();
  }

  _stopTimerInterval() {
    this.roundTimerRunning = false;
    if (this._roundInterval) {
      clearInterval(this._roundInterval);
      this._roundInterval = null;
    }
  }

  finishRound() {
    this._stopTimerInterval();
    const now = Date.now();
    const topCities = this.getTopCities(10, now);
    const topBuilders = this.getTopBuilders(10);
    const champion = topCities.length > 0 && topCities[0].houses > 0 ? topCities[0] : null;
    const mvp = topBuilders.length > 0 ? topBuilders[0] : null;

    if (champion) {
      const prevWins = this.cityWins.get(champion.code) || 0;
      const nextWins = prevWins + 1;
      this.cityWins.set(champion.code, nextWins);
      const cityObj = this.cities.get(champion.code);
      if (cityObj) cityObj.wins = nextWins;
      champion.wins = nextWins;

      if (this.winStreak.code === champion.code) {
        this.winStreak = {
          code: champion.code,
          name: champion.name,
          count: this.winStreak.count + 1
        };
      } else {
        this.winStreak = {
          code: champion.code,
          name: champion.name,
          count: 1
        };
      }
    }

    const summary = {
      id: ++this.eventSeq,
      type: 'round:ended',
      round: this.round,
      champion,
      mvp,
      winStreak: { ...this.winStreak },
      topCities: topCities.slice(0, 3),
      topBuilders: topBuilders.slice(0, 3),
      stats: { ...this.stats },
      nextRoundInSec: Math.round(this.autoAdvanceDelayMs / 1000),
      timestamp: now
    };

    this.lastRoundSummary = summary;
    this.emit('round:ended', summary);

    if (this.autoAdvanceDelayMs > 0) {
      if (this._nextRoundTimeout) clearTimeout(this._nextRoundTimeout);
      this._nextRoundTimeout = setTimeout(() => {
        this._nextRoundTimeout = null;
        this.resetRound();
      }, this.autoAdvanceDelayMs);
      this._nextRoundTimeout.unref?.();
    }

    return summary;
  }

  destroy() {
    this._pendingGifts = [];
    this._stopTimerInterval();
    if (this._nextRoundTimeout) {
      clearTimeout(this._nextRoundTimeout);
      this._nextRoundTimeout = null;
    }
  }

  getTopCities(limit = 10, now = Date.now()) {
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
        buildingTier: city.buildingTier,
        wins: this.cityWins.get(city.code) || 0,
        mayor: city.mayor ? { ...city.mayor } : null,
        shieldActive: city.shieldUntil > now,
        teamFireActive: city.teamFireUntil > now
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
      .map((builder, idx) => {
        let citiesCount = 0;
        let primaryCityCode = builder.cityCode;
        let primaryCityName = builder.cityName;
        let primaryCityHouses = 0;
        for (const [code, map] of this.cityBuilders.entries()) {
          const entry = map.get(builder.userId);
          if (entry && entry.houses > 0) {
            citiesCount += 1;
            if (entry.houses > primaryCityHouses) {
              primaryCityHouses = entry.houses;
              primaryCityCode = code;
              primaryCityName = this.cities.get(code)?.name || builder.cityName;
            }
          }
        }
        return {
          rank: idx + 1,
          userId: builder.userId,
          username: builder.username,
          nickname: builder.nickname,
          avatarUrl: builder.avatarUrl,
          cityCode: primaryCityCode,
          cityName: primaryCityName,
          currentCityHouses: primaryCityHouses,
          citiesCount: Math.max(1, citiesCount),
          housesBuilt: builder.housesBuilt,
          coinsSpent: builder.coinsSpent,
          giftsSent: builder.giftsSent,
          combo: builder.combo,
          bestCombo: builder.bestCombo
        };
      });
  }

  /**
   * Viewers and their teams for the admin / test panel, newest first.
   * `search` matches username, nickname or city name (tr-TR, case-insensitive).
   */
  getPlayers({ limit = 200, search = '' } = {}) {
    const max = Math.max(1, Math.min(1000, Math.round(finiteOr(limit, 200))));
    const needle = typeof search === 'string' ? search.trim().toLocaleLowerCase('tr-TR') : '';
    const matches = [];
    for (const p of this.players.values()) {
      const cityName = this.cities.get(p.cityCode)?.name || '';
      if (
        needle &&
        ![p.username, p.nickname, cityName].some((v) => String(v || '').toLocaleLowerCase('tr-TR').includes(needle))
      ) {
        continue;
      }
      matches.push({
        userId: p.userId,
        username: p.username,
        nickname: p.nickname,
        cityCode: p.cityCode,
        cityName,
        joinedAt: p.joinedAt
      });
    }
    matches.sort((a, b) => (b.joinedAt || 0) - (a.joinedAt || 0));
    return { total: matches.length, players: matches.slice(0, max) };
  }

  getCloseRace(topCities = null) {
    const list = topCities || this.getTopCities(3);
    if (list.length < 2) return null;
    const leader = list[0];
    const challenger = list[1];
    if (leader.houses < CLOSE_RACE_MIN_LEADER_HOUSES || challenger.houses <= 0) {
      return null;
    }
    const gap = leader.houses - challenger.houses;
    if (gap > CLOSE_RACE_MAX_GAP) return null;
    return {
      leader: { code: leader.code, name: leader.name, houses: leader.houses },
      challenger: { code: challenger.code, name: challenger.name, houses: challenger.houses },
      gap
    };
  }

  _updateCityMayor(city, { userId, username, nickname, housesAdded }) {
    let map = this.cityBuilders.get(city.code);
    if (!map) {
      map = new Map();
      this.cityBuilders.set(city.code, map);
    }

    let entry = map.get(userId);
    if (!entry) {
      entry = { userId, username, nickname, houses: 0 };
      map.set(userId, entry);
    }
    entry.houses += housesAdded;
    entry.username = username;
    entry.nickname = nickname;

    const prevMayorId = city.mayor?.userId || null;
    if (!city.mayor || entry.houses > city.mayor.houses || prevMayorId === userId) {
      city.mayor = {
        userId: entry.userId,
        username: entry.username,
        nickname: entry.nickname,
        houses: entry.houses
      };
    }

    return Boolean(prevMayorId && prevMayorId !== city.mayor.userId);
  }

  _updateTeamFire(city, userId, now) {
    let list = this.cityRecentBuilders.get(city.code);
    if (!list) {
      list = [];
      this.cityRecentBuilders.set(city.code, list);
    }

    const cutoff = now - TEAM_FIRE_WINDOW_MS;
    list = list.filter((item) => item.ts >= cutoff);
    list.push({ userId, ts: now });
    this.cityRecentBuilders.set(city.code, list);

    const distinctUsers = new Set(list.map((item) => item.userId));
    const wasActive = city.teamFireUntil > now;
    if (distinctUsers.size >= TEAM_FIRE_MIN_PLAYERS) {
      city.teamFireUntil = Math.max(city.teamFireUntil, now + TEAM_FIRE_DURATION_MS);
      return { active: true, triggered: !wasActive, distinctCount: distinctUsers.size };
    }
    return { active: wasActive, triggered: false, distinctCount: distinctUsers.size };
  }

  _detectTakeover(topCities, triggerInfo, now) {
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
          triggerPlayer: triggerInfo,
          timestamp: now
        };
      }
      this.currentLeaderCode = newLeader.code;
    } else {
      // Every city is back at 0 (sabotage): the next first house is a fresh
      // lead, not a takeover from an empty city.
      this.currentLeaderCode = null;
    }

    return takeoverEvent;
  }

  /**
   * Handles a viewer comment to join or switch their active city.
   * Returns the join event payload or null if the comment did not match a province.
   */
  handleComment({ userId, username, nickname, avatarUrl = null, text }) {
    const matchedCity = matchCityFromComment(text);
    const joinEvent = this._handleCityComment({ userId, username, nickname, avatarUrl, text }, matchedCity);
    this._logComment({ userId, username, nickname, avatarUrl, text }, matchedCity, joinEvent);
    return joinEvent;
  }

  /** Adds a chat message to the audience log and `recentComments`. */
  _logComment({ userId, username, nickname, avatarUrl, text }, matchedCity, joinEvent) {
    const message = String(text ?? '').trim().slice(0, 300);
    if (!message) return;
    const entry = this._touchViewer({ userId, username, nickname, avatarUrl }, (v, now) => {
      v.comments += 1;
      v.lastComment = message;
      v.lastCommentAt = now;
    });
    const comment = {
      id: ++this.commentSeq,
      username: entry?.username || sanitizeUsername(username),
      nickname: entry?.nickname || sanitizeUsername(username),
      avatarUrl: entry?.avatarUrl || null,
      text: message,
      cityCode: matchedCity?.code || null,
      cityName: matchedCity?.name || null,
      joinResult: !matchedCity ? 'none' : joinEvent?.unchanged ? 'same' : joinEvent?.switched ? 'switched' : 'joined',
      isTest: String(entry?.username || '').startsWith('test_'),
      // Asks how the game works (answered on the overlay, onboarding.js).
      isQuestion: !matchedCity && isGameQuestion(message),
      timestamp: Date.now()
    };
    // The city the viewer plays for after this comment (also when the
    // comment itself named no city).
    const playerCity = this._cityOfUsername(comment.username);
    comment.playerCityCode = playerCity?.code || null;
    comment.playerCityName = playerCity?.name || null;
    this.recentComments.unshift(comment);
    if (this.recentComments.length > this.maxRecentComments) this.recentComments.length = this.maxRecentComments;
    this.emit('chat:message', comment);
  }

  _handleCityComment({ userId, username, nickname, avatarUrl = null }, matchedCity) {
    if (!matchedCity) return null;

    const cleanUsername = sanitizeUsername(username);
    const resolvedUserId = this._resolvePlayerKey(userId, cleanUsername);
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
      city: this._serializeCity(targetCity, now),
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
   * Handles a TikTok gift (or simulated gift): build, sabotage, or city shield.
   */
  handleGift(payload = {}) {
    const result = this._processGift(payload);
    // Queued gifts are logged when they are replayed in the next round.
    if (result && !result.queued) {
      const repeat = Math.max(1, Math.min(500, Math.round(Number(payload.repeatCount) || 1)));
      const gift = resolveGift(payload);
      const event = result.buildEvent;
      this._touchViewer(payload, (v) => {
        v.gifts += repeat;
        v.coins += Math.max(0, (gift.coins || 0) * repeat);
        if (event?.type === 'city:build') v.houses += Math.max(0, event.housesAdded || 0);
      });
    }
    return result;
  }

  _processGift({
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
    if (this.isIntermission()) {
      if (this._pendingGifts.length >= MAX_PENDING_GIFTS) return null;
      this._pendingGifts.push({ userId, username, nickname, avatarUrl, giftId, giftName, diamondCount, repeatCount, cityCode });
      // No public event for a queued gift: tell the StateStore to save it.
      this.emit('state:changed');
      return { queued: true, buildEvent: null, takeoverEvent: null };
    }

    const safeRepeat = Math.max(1, Math.min(500, Math.round(Number(repeatCount) || 1)));
    const cleanUsername = sanitizeUsername(username);
    const resolvedUserId = this._resolvePlayerKey(userId, cleanUsername);
    const displayNick = (nickname && String(nickname).trim()) || cleanUsername;
    const now = Date.now();

    const gift = resolveGift({ giftId, giftName, diamondCount });
    const action = gift.action || 'build';

    // For build/shield gifts an explicit cityCode is the sender's city; for
    // sabotage gifts it is the attack target, never the sender's own team.
    const explicitCityCode = resolveCityCode(cityCode);

    // Determine sender's city: explicit cityCode -> player's joined city -> auto-assign
    let senderCityCode = action === 'sabotage' ? null : explicitCityCode;

    let autoAssigned = false;
    const existingPlayer = this.players.get(resolvedUserId);

    if (!senderCityCode && existingPlayer) {
      senderCityCode = existingPlayer.cityCode;
    }

    if (!senderCityCode) {
      if (!this.autoAssignOnGift) {
        return null;
      }
      // A viewer without a team who attacks a city is never auto-assigned to it.
      senderCityCode = this._pickAutoAssignCityCode(action === 'sabotage' ? explicitCityCode : null);
      autoAssigned = true;
    }

    // Auto-start the round timer on the first gift the game accepts (an
    // ignored gift from a viewer without a team must not start it).
    if (this.roundDurationSec > 0 && !this.roundTimerRunning && this.roundRemainingSec > 0) {
      this._startTimerInterval();
    }

    if (!existingPlayer) {
      const joinedCity = this.cities.get(senderCityCode);
      joinedCity.playersCount += 1;
      this.players.set(resolvedUserId, {
        userId: resolvedUserId,
        username: cleanUsername,
        nickname: displayNick,
        avatarUrl,
        cityCode: senderCityCode,
        joinedAt: now
      });
      this.stats.totalPlayers = this.players.size;
    }

    // Dispatch tactical shield or sabotage actions
    if (action === 'shield') {
      return this._handleShieldGift({
        userId: resolvedUserId,
        username: cleanUsername,
        nickname: displayNick,
        avatarUrl,
        cityCode: senderCityCode,
        gift,
        repeatCount: safeRepeat,
        now
      });
    }

    if (action === 'sabotage') {
      return this._handleSabotageGift({
        userId: resolvedUserId,
        username: cleanUsername,
        nickname: displayNick,
        avatarUrl,
        senderCityCode,
        explicitTargetCode: explicitCityCode,
        gift,
        repeatCount: safeRepeat,
        now
      });
    }

    // Standard build flow (with Golden Minute 2x and Team Fire 1.5x multipliers)
    const city = this.cities.get(senderCityCode);
    const timerState = this.getTimerState();
    const teamFireInfo = this._updateTeamFire(city, resolvedUserId, now);
    const totalMultiplier =
      (timerState.isGoldenMinute ? 2 : 1) * (teamFireInfo.active ? TEAM_FIRE_MULTIPLIER : 1);

    const baseHouses = gift.houses * safeRepeat;
    const housesAdded = Math.max(1, Math.round(baseHouses * totalMultiplier));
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

    const mayorChanged = this._updateCityMayor(city, {
      userId: resolvedUserId,
      username: cleanUsername,
      nickname: displayNick,
      housesAdded
    });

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

    const topCities = this.getTopCities(10, now);
    const topBuilders = this.getTopBuilders(10);
    const closeRace = this.getCloseRace(topCities);

    const takeoverEvent = this._detectTakeover(
      topCities,
      {
        userId: resolvedUserId,
        username: cleanUsername,
        nickname: displayNick,
        giftName: gift.label,
        housesAdded
      },
      now
    );

    const visualTier = resolveBuildingTier(housesAdded);
    const serializedCity = this._serializeCity(city, now);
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
        effect: gift.effect,
        action: 'build'
      },
      repeatCount: safeRepeat,
      housesAdded,
      coinsAdded,
      multiplier: totalMultiplier,
      isGoldenMinute: timerState.isGoldenMinute,
      teamFireActive: teamFireInfo.active,
      teamFireTriggered: teamFireInfo.triggered,
      mayorChanged,
      visualTier,
      combo: builder.combo,
      leveledUp: city.level > previousLevel,
      city: serializedCity,
      topCities,
      topBuilders,
      closeRace,
      timer: timerState,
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
      repeatCount: safeRepeat,
      housesAdded,
      multiplier: totalMultiplier,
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
        cityCode: takeoverEvent.newLeader.code,
        cityName: takeoverEvent.newLeader.name,
        previousCityName: takeoverEvent.previousLeader?.name || null,
        houses: takeoverEvent.newLeader.houses,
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
   * Handles a free TikTok interaction: `like` (with `count` likes), `follow`
   * or `share`. Only viewers who already chose a city are rewarded (a like
   * never auto-assigns a random city), each viewer is capped per round, and
   * nothing is counted between rounds.
   *
   * Returns null when ignored, otherwise `{ accepted, housesAdded, buildEvent, takeoverEvent }`
   * (`buildEvent` is null while a city is still collecting likes for its next house).
   */
  handleSocial({ type, userId, username, nickname, avatarUrl = null, count = 1 }) {
    // Own keys only: `type` may come from outside ("__proto__", "constructor").
    const rule =
      this.socialRewards && typeof type === 'string' && Object.hasOwn(this.socialRewards, type)
        ? this.socialRewards[type]
        : null;
    if (!rule) return null;

    // Logged for the admin panel even when it earns nothing (no city yet).
    const socialUnits = type === 'like' ? Math.max(0, Math.min(10000, Math.round(finiteOr(count, 1)))) : 1;
    const viewerEntry = this._touchViewer({ userId, username, nickname, avatarUrl }, (v) => {
      if (type === 'like') v.likes += socialUnits;
      if (type === 'follow') v.follows += 1;
      if (type === 'share') v.shares += 1;
    });
    // Likes that build nothing emit no other event: tell the admin panel
    // (and the auto-save) that the audience log changed.
    if (viewerEntry) {
      this.emit('viewer:activity', { type, username: viewerEntry.username, count: socialUnits, timestamp: Date.now() });
    }
    if (this.isIntermission()) return null;

    const cleanUsername = sanitizeUsername(username);
    const resolvedUserId = this._resolvePlayerKey(userId, cleanUsername);
    const player = this.players.get(resolvedUserId);
    if (!player) return null;
    const city = this.cities.get(player.cityCode);
    if (!city) return null;

    const displayNick = (nickname && String(nickname).trim()) || player.nickname || cleanUsername;
    const now = Date.now();
    const usageKey = `${type}:${resolvedUserId}`;
    const used = this.socialUsage.get(usageKey) || 0;

    let housesAdded = 0;
    let units = 0;

    if (type === 'like') {
      const requested = Math.max(0, Math.min(10000, Math.round(finiteOr(count, 1))));
      units = Math.min(requested, Math.max(0, rule.maxLikesPerUserPerRound - used));
      if (units <= 0) return null;
      city.likes += units;
      this.stats.totalLikes += units;
      const perHouse = Math.max(1, Math.round(rule.likesPerHouse));
      city.likeProgress += units;
      housesAdded = Math.floor(city.likeProgress / perHouse);
      city.likeProgress %= perHouse;
      // The viewer's first like of the round builds a free house right away.
      if (used === 0) housesAdded += Math.max(0, Math.round(finiteOr(rule.firstLikeHouses, 0)));
    } else {
      if (used >= rule.maxPerUserPerRound) return null;
      units = 1;
      housesAdded = Math.max(0, Math.round(rule.houses));
      if (type === 'follow') this.stats.totalFollows += 1;
      if (type === 'share') this.stats.totalShares += 1;
    }

    this.socialUsage.set(usageKey, used + units);

    if (housesAdded <= 0) {
      return { accepted: true, housesAdded: 0, buildEvent: null, takeoverEvent: null };
    }

    if (viewerEntry) viewerEntry.houses += housesAdded;
    const previousLevel = city.level;
    city.houses += housesAdded;
    city.lastBuiltAt = now;
    city.lastBuilder = cleanUsername;
    this._applyCityLevel(city);
    this.stats.totalHouses += housesAdded;
    this._recalculateActiveCities();

    const topCities = this.getTopCities(10, now);
    const meta = SOCIAL_GIFT_META[type];
    const takeoverEvent = this._detectTakeover(
      topCities,
      {
        userId: resolvedUserId,
        username: cleanUsername,
        nickname: displayNick,
        giftName: meta.label,
        housesAdded
      },
      now
    );

    const visualTier = resolveBuildingTier(housesAdded);
    const buildEvent = {
      id: ++this.eventSeq,
      type: 'city:build',
      round: this.round,
      source: type,
      socialCount: units,
      userId: resolvedUserId,
      username: cleanUsername,
      nickname: displayNick,
      avatarUrl,
      cityCode: city.code,
      cityName: city.name,
      autoAssigned: false,
      gift: {
        ...meta,
        coins: 0,
        houses: housesAdded,
        tier: visualTier,
        effect: null,
        action: 'build'
      },
      repeatCount: 1,
      housesAdded,
      coinsAdded: 0,
      multiplier: 1,
      isGoldenMinute: false,
      teamFireActive: city.teamFireUntil > now,
      teamFireTriggered: false,
      mayorChanged: false,
      visualTier,
      combo: 0,
      leveledUp: city.level > previousLevel,
      city: this._serializeCity(city, now),
      topCities,
      topBuilders: this.getTopBuilders(10),
      closeRace: this.getCloseRace(topCities),
      timer: this.getTimerState(),
      stats: { ...this.stats },
      timestamp: now
    };

    this._pushRecentEvent({
      id: buildEvent.id,
      type: 'build',
      source: type,
      username: cleanUsername,
      nickname: displayNick,
      cityCode: city.code,
      cityName: city.name,
      giftId: meta.id,
      giftLabel: meta.label,
      giftEmoji: meta.emoji,
      repeatCount: 1,
      housesAdded,
      multiplier: 1,
      visualTier,
      combo: 0,
      autoAssigned: false,
      timestamp: now
    });

    if (takeoverEvent) {
      this._pushRecentEvent({
        id: takeoverEvent.id,
        type: 'takeover',
        username: cleanUsername,
        nickname: displayNick,
        cityCode: takeoverEvent.newLeader.code,
        cityName: takeoverEvent.newLeader.name,
        previousCityName: takeoverEvent.previousLeader?.name || null,
        houses: takeoverEvent.newLeader.houses,
        timestamp: now
      });
    }

    this.emit('city:build', buildEvent);
    if (takeoverEvent) this.emit('city:takeover', takeoverEvent);

    return { accepted: true, housesAdded, buildEvent, takeoverEvent };
  }

  _handleShieldGift({ userId, username, nickname, avatarUrl, cityCode, gift, repeatCount, now }) {
    const city = this.cities.get(cityCode);
    const addedMs = (gift.shieldSeconds || 30) * 1000 * repeatCount;
    const baseTime = Math.max(now, city.shieldUntil || 0);
    city.shieldUntil = Math.min(now + MAX_SHIELD_DURATION_MS, baseTime + addedMs);

    const coinsAdded = gift.coins * repeatCount;
    city.coins += coinsAdded;
    this.stats.totalCoins += coinsAdded;
    this.stats.totalGifts += repeatCount;
    this.stats.shieldCount += 1;

    const topCities = this.getTopCities(10, now);
    const topBuilders = this.getTopBuilders(10);
    const closeRace = this.getCloseRace(topCities);
    const serializedCity = this._serializeCity(city, now);

    const shieldEvent = {
      id: ++this.eventSeq,
      type: 'city:shield',
      round: this.round,
      userId,
      username,
      nickname,
      avatarUrl,
      cityCode: city.code,
      cityName: city.name,
      gift: {
        id: gift.id,
        name: gift.name,
        label: gift.label,
        emoji: gift.emoji,
        coins: gift.coins,
        action: 'shield'
      },
      repeatCount,
      shieldSeconds: serializedCity.shieldRemainingSec,
      city: serializedCity,
      topCities,
      topBuilders,
      closeRace,
      stats: { ...this.stats },
      timestamp: now
    };

    this._pushRecentEvent({
      id: shieldEvent.id,
      type: 'shield',
      username,
      nickname,
      cityCode: city.code,
      cityName: city.name,
      giftLabel: gift.label,
      giftEmoji: gift.emoji,
      shieldSeconds: serializedCity.shieldRemainingSec,
      timestamp: now
    });

    this.emit('city:shield', shieldEvent);
    return { buildEvent: shieldEvent, shieldEvent, takeoverEvent: null };
  }

  _handleSabotageGift({
    userId,
    username,
    nickname,
    avatarUrl,
    senderCityCode,
    explicitTargetCode,
    gift,
    repeatCount,
    now
  }) {
    const rivals = this.getTopCities(10, now).filter(
      (c) => c.houses > 0 && c.code !== senderCityCode
    );
    let targetCode =
      explicitTargetCode && CITIES_BY_CODE.has(explicitTargetCode) && explicitTargetCode !== senderCityCode
        ? explicitTargetCode
        : null;

    // Attack the strongest rival (#1, or #2 when the sender's own city leads).
    // With no rival on the board the gift fizzles: a viewer's sabotage must
    // never damage their own city.
    const fizzled = !targetCode && rivals.length === 0;
    if (!targetCode) {
      targetCode = fizzled ? senderCityCode : rivals[0].code;
    }

    const targetCity = this.cities.get(targetCode);
    const coinsAdded = gift.coins * repeatCount;
    this.stats.totalCoins += coinsAdded;
    this.stats.totalGifts += repeatCount;
    this.stats.sabotageCount += 1;

    const blocked = !fizzled && targetCity.shieldUntil > now;
    let damage = 0;

    if (!fizzled && !blocked && targetCity.houses > 0) {
      damage = Math.min(targetCity.houses, gift.houses * repeatCount);
      targetCity.houses = Math.max(0, targetCity.houses - damage);
      this.stats.totalHouses = Math.max(0, this.stats.totalHouses - damage);

      const nextLevelInfo = getCityLevel(targetCity.houses);
      targetCity.level = nextLevelInfo.level;
      targetCity.levelKey = nextLevelInfo.key;
      targetCity.levelLabel = nextLevelInfo.label;
      targetCity.buildingTier = nextLevelInfo.buildingTier;
      this._recalculateActiveCities();
    }

    const topCities = this.getTopCities(10, now);
    const topBuilders = this.getTopBuilders(10);
    const closeRace = this.getCloseRace(topCities);

    const takeoverEvent = !blocked
      ? this._detectTakeover(
          topCities,
          {
            userId,
            username,
            nickname,
            giftName: gift.label,
            housesAdded: -damage
          },
          now
        )
      : null;

    const sabotageEvent = {
      id: ++this.eventSeq,
      type: 'city:sabotage',
      round: this.round,
      userId,
      username,
      nickname,
      avatarUrl,
      attackerCityCode: senderCityCode,
      cityCode: targetCity.code,
      cityName: targetCity.name,
      gift: {
        id: gift.id,
        name: gift.name,
        label: gift.label,
        emoji: gift.emoji,
        coins: gift.coins,
        houses: gift.houses,
        effect: gift.effect,
        action: 'sabotage'
      },
      repeatCount,
      damage,
      blocked,
      fizzled,
      city: this._serializeCity(targetCity, now),
      topCities,
      topBuilders,
      closeRace,
      stats: { ...this.stats },
      timestamp: now
    };

    this._pushRecentEvent({
      id: sabotageEvent.id,
      type: 'sabotage',
      username,
      nickname,
      cityCode: targetCity.code,
      cityName: targetCity.name,
      giftLabel: gift.label,
      giftEmoji: gift.emoji,
      damage,
      blocked,
      fizzled,
      timestamp: now
    });

    if (takeoverEvent) {
      this._pushRecentEvent({
        id: takeoverEvent.id,
        type: 'takeover',
        username,
        nickname,
        cityCode: takeoverEvent.newLeader.code,
        cityName: takeoverEvent.newLeader.name,
        previousCityName: takeoverEvent.previousLeader?.name || null,
        houses: takeoverEvent.newLeader.houses,
        timestamp: now
      });
    }

    this.emit('city:sabotage', sabotageEvent);
    if (takeoverEvent) {
      this.emit('city:takeover', takeoverEvent);
    }

    return { buildEvent: sabotageEvent, sabotageEvent, takeoverEvent };
  }

  /**
   * Resets the current round, clears city houses & leaderboards, and increments round number.
   */
  resetRound() {
    this._stopTimerInterval();
    if (this._nextRoundTimeout) {
      clearTimeout(this._nextRoundTimeout);
      this._nextRoundTimeout = null;
    }
    this.round += 1;
    this.startedAt = Date.now();
    this.roundRemainingSec = this.roundDurationSec;
    this._initRoundState();
    // Auto mode: the new round's countdown starts at once (also after a
    // manual "Yeni tur"), so the streamer never has to press Start.
    if (this.autoRestart && this.roundDurationSec > 0) this._startTimerInterval();
    const snapshot = this.getSnapshot();
    this.emit('round:reset', snapshot);

    const pending = this._pendingGifts;
    this._pendingGifts = [];
    for (const gift of pending) {
      this.handleGift(gift);
    }

    return pending.length > 0 ? this.getSnapshot() : snapshot;
  }

  /**
   * Returns everything needed to resume the broadcast after a restart
   * (written to `data/state.json` by `StateStore`).
   */
  exportState() {
    const cities = {};
    for (const [code, city] of this.cities.entries()) {
      if (city.houses > 0 || city.coins > 0 || city.likes > 0 || city.mayor) {
        cities[code] = {
          houses: city.houses,
          coins: city.coins,
          likes: city.likes,
          likeProgress: city.likeProgress,
          lastBuiltAt: city.lastBuiltAt,
          lastBuilder: city.lastBuilder,
          mayor: city.mayor ? { ...city.mayor } : null,
          shieldUntil: city.shieldUntil,
          teamFireUntil: city.teamFireUntil
        };
      }
    }

    const cityBuilders = {};
    for (const [code, map] of this.cityBuilders.entries()) {
      cityBuilders[code] = Array.from(map.values(), (entry) => ({ ...entry }));
    }

    return {
      schemaVersion: STATE_SCHEMA_VERSION,
      savedAt: Date.now(),
      round: this.round,
      startedAt: this.startedAt,
      eventSeq: this.eventSeq,
      intermission: this.isIntermission(),
      timer: {
        durationSec: this.roundDurationSec,
        remainingSec: this.roundRemainingSec,
        running: this.roundTimerRunning,
        autoRestart: this.autoRestart
      },
      cityWins: Object.fromEntries(this.cityWins),
      winStreak: { ...this.winStreak },
      lastRoundSummary: this.lastRoundSummary,
      currentLeaderCode: this.currentLeaderCode,
      players: Array.from(this.players.values(), (p) => ({ ...p })),
      builders: Array.from(this.builders.values(), (b) => ({ ...b })),
      cityBuilders,
      cities,
      socialUsage: Object.fromEntries(this.socialUsage),
      calloutCounts: Object.fromEntries(this.calloutCounts),
      recentEvents: this.recentEvents.slice(),
      stats: { ...this.stats },
      pendingGifts: this._pendingGifts.slice(),
      // Audience log for the admin panel (most recently active first).
      viewers: Array.from(this.viewers.values())
        .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
        .slice(0, 2000)
        .map((v) => ({ ...v })),
      recentComments: this.recentComments.slice(0, 100),
      commentSeq: this.commentSeq
    };
  }

  /**
   * Restores a state written by `exportState()`. Unknown or malformed data is
   * ignored (returns false) so a damaged save file never blocks startup.
   * The round timer is restored paused: it resumes with the next gift or
   * from the Streamer Panel.
   */
  importState(data) {
    if (!data || typeof data !== 'object' || data.schemaVersion !== STATE_SCHEMA_VERSION) {
      return false;
    }

    this._stopTimerInterval();
    if (this._nextRoundTimeout) {
      clearTimeout(this._nextRoundTimeout);
      this._nextRoundTimeout = null;
    }

    this.round = Math.max(1, Math.round(finiteOr(data.round, 1)));
    this.startedAt = finiteOr(data.startedAt, Date.now());
    this.eventSeq = Math.max(0, Math.round(finiteOr(data.eventSeq, 0)));

    this.cityWins = new Map();
    for (const [code, wins] of Object.entries(data.cityWins || {})) {
      if (CITIES_BY_CODE.has(code) && finiteOr(wins, 0) > 0) {
        this.cityWins.set(code, Math.round(Number(wins)));
      }
    }
    this.winStreak =
      data.winStreak && typeof data.winStreak === 'object'
        ? { code: data.winStreak.code ?? null, name: data.winStreak.name ?? null, count: finiteOr(data.winStreak.count, 0) }
        : { code: null, name: null, count: 0 };
    this.lastRoundSummary = data.lastRoundSummary || null;

    const duration = Math.max(0, Math.min(3600, Math.round(finiteOr(data.timer?.durationSec, this.roundDurationSec))));
    this.roundDurationSec = duration;
    this.roundRemainingSec = Math.max(0, Math.min(duration, Math.round(finiteOr(data.timer?.remainingSec, duration))));
    if (typeof data.timer?.autoRestart === 'boolean') this.autoRestart = data.timer.autoRestart;

    this.players = new Map();
    this.playerAliases = new Map();
    for (const p of Array.isArray(data.players) ? data.players : []) {
      if (p && p.userId && CITIES_BY_CODE.has(p.cityCode)) {
        this.players.set(String(p.userId), { ...p, userId: String(p.userId) });
      }
    }

    // Rebuilds the per-round maps and recounts playersCount from `players`.
    this._initRoundState();

    for (const [code, saved] of Object.entries(data.cities || {})) {
      const city = this.cities.get(code);
      if (!city || !saved) continue;
      city.houses = Math.max(0, Math.round(finiteOr(saved.houses, 0)));
      city.coins = Math.max(0, Math.round(finiteOr(saved.coins, 0)));
      city.likes = Math.max(0, Math.round(finiteOr(saved.likes, 0)));
      city.likeProgress = Math.max(0, Math.round(finiteOr(saved.likeProgress, 0)));
      city.lastBuiltAt = saved.lastBuiltAt ?? null;
      city.lastBuilder = saved.lastBuilder ?? null;
      city.mayor = saved.mayor ? { ...saved.mayor } : null;
      city.shieldUntil = finiteOr(saved.shieldUntil, 0);
      city.teamFireUntil = finiteOr(saved.teamFireUntil, 0);
      this._applyCityLevel(city);
    }

    for (const b of Array.isArray(data.builders) ? data.builders : []) {
      if (b && b.userId) this.builders.set(String(b.userId), { ...b });
    }
    for (const [code, entries] of Object.entries(data.cityBuilders || {})) {
      if (!this.cities.has(code) || !Array.isArray(entries)) continue;
      const map = new Map();
      for (const entry of entries) {
        if (entry && entry.userId) map.set(String(entry.userId), { ...entry });
      }
      this.cityBuilders.set(code, map);
    }
    for (const [key, value] of Object.entries(data.socialUsage || {})) {
      this.socialUsage.set(key, finiteOr(value, 0));
    }
    for (const [key, value] of Object.entries(data.calloutCounts || {})) {
      this.calloutCounts.set(key, Math.max(0, finiteOr(value, 0)));
    }

    this.recentEvents = Array.isArray(data.recentEvents)
      ? data.recentEvents.slice(0, this.maxRecentEvents)
      : [];
    this.currentLeaderCode = this.cities.has(data.currentLeaderCode) ? data.currentLeaderCode : null;
    // Older saves can hold the same viewer twice: under the TikTok id and the
    // bare username, or under two different TikTok ids. Keep one entry per
    // username (a TikTok id over a bare username, then the earliest join).
    const byName = new Map();
    for (const player of Array.from(this.players.values())) {
      const nameKey = usernameKey(player.username);
      if (!nameKey || nameKey === 'izleyici') continue;
      if (!byName.has(nameKey)) byName.set(nameKey, []);
      byName.get(nameKey).push(player);
    }
    for (const [nameKey, group] of byName) {
      if (group.length < 2) continue;
      group.sort(
        (a, b) => Number(a.userId === nameKey) - Number(b.userId === nameKey) || (a.joinedAt || 0) - (b.joinedAt || 0)
      );
      const keep = group[0].userId;
      for (const other of group.slice(1)) {
        this._mergePlayerKeys(other.userId, keep);
        if (other.userId !== nameKey) this.playerAliases.set(other.userId, keep);
      }
    }

    this.stats = { ...this.stats, ...(data.stats || {}), totalPlayers: this.players.size };
    this._recalculateActiveCities();

    this._pendingGifts = Array.isArray(data.pendingGifts)
      ? data.pendingGifts.slice(0, MAX_PENDING_GIFTS)
      : [];

    // Audience log (optional: saves from older versions have none).
    this.viewers = new Map();
    for (const v of Array.isArray(data.viewers) ? data.viewers : []) {
      const name = typeof v?.username === 'string' ? sanitizeUsername(v.username) : 'izleyici';
      if (name === 'izleyici') continue;
      const num = (x) => Math.max(0, finiteOr(x, 0));
      const viewerKey = usernameKey(name);
      if (this.viewers.has(viewerKey)) continue; // same handle saved twice (older versions)
      this.viewers.set(viewerKey, {
        username: name,
        nickname: typeof v.nickname === 'string' ? v.nickname.slice(0, 60) : name,
        userId: v.userId ? String(v.userId) : null,
        avatarUrl: typeof v.avatarUrl === 'string' && /^https:\/\//.test(v.avatarUrl) ? v.avatarUrl : null,
        firstSeenAt: num(v.firstSeenAt),
        lastActiveAt: num(v.lastActiveAt),
        enteredAt: v.enteredAt ? num(v.enteredAt) : null,
        visits: num(v.visits),
        comments: num(v.comments),
        lastComment: typeof v.lastComment === 'string' ? v.lastComment.slice(0, 300) : null,
        lastCommentAt: v.lastCommentAt ? num(v.lastCommentAt) : null,
        likes: num(v.likes),
        follows: num(v.follows),
        shares: num(v.shares),
        gifts: num(v.gifts),
        coins: num(v.coins),
        houses: num(v.houses)
      });
    }
    this.recentComments = Array.isArray(data.recentComments)
      ? data.recentComments.filter((c) => c && typeof c.text === 'string').slice(0, this.maxRecentComments)
      : [];
    this.commentSeq = Math.max(finiteOr(data.commentSeq, 0), ...this.recentComments.map((c) => finiteOr(c.id, 0)), 0);

    // Saved during the champion overlay: start the next round right away
    // (this also replays the queued gifts).
    if (data.intermission) {
      this.resetRound();
      // Replayed gifts auto-start the timer; a restored timer stays paused
      // until the streamer is back.
      this._stopTimerInterval();
    }

    return true;
  }

  /**
   * Returns a complete JSON-serializable state snapshot for HTTP & WebSocket sync.
   */
  getSnapshot(extra = {}) {
    const now = Date.now();
    const citiesObj = {};
    for (const [code, city] of this.cities.entries()) {
      citiesObj[code] = this._serializeCity(city, now);
    }

    const topCities = this.getTopCities(10, now);

    return {
      round: this.round,
      startedAt: this.startedAt,
      leaderCode: this.currentLeaderCode,
      cities: citiesObj,
      topCities,
      topBuilders: this.getTopBuilders(10),
      closeRace: this.getCloseRace(topCities),
      timer: this.getTimerState(),
      winStreak: { ...this.winStreak },
      lastRoundSummary: this.lastRoundSummary,
      recentEvents: this.recentEvents.slice(0, 25),
      stats: { ...this.stats },
      giftCatalog: GIFT_CATALOG,
      cityLevels: CITY_LEVELS,
      ...extra
    };
  }
}
