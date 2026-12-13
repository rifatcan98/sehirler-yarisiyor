import { EventEmitter } from 'node:events';
import { TURKEY_CITIES } from './cities-data.js';

export const SIMULATOR_SPEEDS = Object.freeze({
  slow: { key: 'slow', label: 'Yavaş', intervalMs: 2400 },
  normal: { key: 'normal', label: 'Normal', intervalMs: 1200 },
  fast: { key: 'fast', label: 'Hızlı', intervalMs: 550 },
  chaos: { key: 'chaos', label: 'Kaos', intervalMs: 240 }
});

const TURKISH_USERNAMES = [
  'emirhan_34',
  'zeynep_izmir',
  'kerem_ankara',
  'elif_bursa',
  'mertcan_61',
  'selin_antalya',
  'furkan_urfa',
  'berfin_diyar',
  'yusuf_konya',
  'damla_adana',
  'arda_eskisehir',
  'ayse_gaziantep',
  'batuhan_samsun',
  'ece_mugla',
  'onur_kayseri',
  'melisa_mersin',
  'kaan_trabzon',
  'irem_canakkale',
  'burak_kocaeli',
  'deniz_hatay',
  'baris_van',
  'hilal_erzurum',
  'emre_sivas',
  'nazli_denizli'
];

// Popular Turkish provinces weighted higher so battles stay exciting, while all 81 remain reachable
export const FEATURED_CITY_COMMENTS = Object.freeze([
  'İstanbul',
  '!katil 34',
  'Ankara',
  '!katıl 06',
  'İzmir',
  'Bursa',
  'Antalya',
  'Adana',
  'Trabzon',
  'Konya',
  'Gaziantep',
  'antep',
  'Şanlıurfa',
  'urfa',
  'Diyarbakır',
  'Samsun',
  'Eskişehir',
  'Mersin',
  'Kayseri',
  'Muğla',
  'Çanakkale',
  'Hatay',
  'Erzurum',
  'Van',
  'Kocaeli',
  'izmit',
  'Kahramanmaraş',
  'maras',
  'Rize',
  'Iğdır',
  'Ağrı'
]);

export const WEIGHTED_GIFTS = Object.freeze([
  { giftId: 'rose', weight: 38, maxRepeat: 5 },
  { giftId: 'tiktok', weight: 18, maxRepeat: 4 },
  { giftId: 'ice_cream', weight: 13, maxRepeat: 3 },
  { giftId: 'finger_heart', weight: 14, maxRepeat: 3 },
  { giftId: 'perfume', weight: 4.5, maxRepeat: 2 },
  { giftId: 'doughnut', weight: 3, maxRepeat: 2 },
  { giftId: 'storm', weight: 3.5, maxRepeat: 1 },
  { giftId: 'shield', weight: 2.5, maxRepeat: 1 },
  { giftId: 'galaxy', weight: 1.4, maxRepeat: 1 },
  { giftId: 'meteor', weight: 0.7, maxRepeat: 1 },
  { giftId: 'lion', weight: 0.4, maxRepeat: 1 }
]);

// Upper bound for distinct bot viewers, so long chaos-speed demo sessions do
// not grow the player list without limit.
export const MAX_SIM_VIEWERS = 150;

const TOTAL_GIFT_WEIGHT = WEIGHTED_GIFTS.reduce((sum, g) => sum + g.weight, 0);

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function pickWeightedGift() {
  let roll = Math.random() * TOTAL_GIFT_WEIGHT;
  for (const item of WEIGHTED_GIFTS) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return WEIGHTED_GIFTS[0];
}

/**
 * Realistic Turkish TikTok Live demo simulator for testing, studio previews,
 * and offline demonstrations without needing a live TikTok broadcast.
 */
export class DemoSimulator extends EventEmitter {
  constructor(gameEngine) {
    super();
    this.engine = gameEngine;
    this.enabled = false;
    this.speed = 'normal';
    this.timer = null;
    this.joinedUsers = new Set();
  }

  getStatus() {
    return {
      enabled: this.enabled,
      speed: this.speed,
      intervalMs: SIMULATOR_SPEEDS[this.speed].intervalMs
    };
  }

  setConfig({ enabled, speed } = {}) {
    if (typeof speed === 'string' && SIMULATOR_SPEEDS[speed]) {
      this.speed = speed;
    }

    const nextEnabled =
      typeof enabled === 'boolean' ? enabled : this.enabled;

    if (nextEnabled) {
      this.start(this.speed);
    } else {
      this.stop();
    }

    return this.getStatus();
  }

  start(speed = this.speed) {
    if (SIMULATOR_SPEEDS[speed]) {
      this.speed = speed;
    }

    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    this.enabled = true;

    // Seed an immediate wave of viewers if round is empty
    if (this.engine.stats.totalPlayers < 4) {
      for (let i = 0; i < 4; i += 1) {
        this._spawnComment();
      }
    }

    const { intervalMs } = SIMULATOR_SPEEDS[this.speed];
    this.timer = setInterval(() => this.tick(), intervalMs);
    this.timer.unref?.();

    const status = this.getStatus();
    this.emit('status', status);
    return status;
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const changed = this.enabled;
    this.enabled = false;
    const status = this.getStatus();
    if (changed) {
      this.emit('status', status);
    }
    return status;
  }

  tick() {
    // 30% join/switch comments, 70% gifts
    const shouldComment =
      this.joinedUsers.size < 6 ||
      (this.joinedUsers.size < MAX_SIM_VIEWERS && Math.random() < 0.3);

    if (shouldComment) {
      this._spawnComment();
    } else if (Math.random() < 0.15) {
      this._spawnSocial();
    } else {
      this._spawnGift();
    }
  }

  // Likes come in batches like on TikTok; follows and shares are rarer.
  _spawnSocial() {
    const pool = Array.from(this.joinedUsers);
    if (pool.length === 0 || typeof this.engine.handleSocial !== 'function') return;
    const username = pickRandom(pool);
    const roll = Math.random();
    const type = roll < 0.8 ? 'like' : roll < 0.92 ? 'follow' : 'share';
    this.engine.handleSocial({
      type,
      userId: `sim_${username}`,
      username,
      nickname: username,
      count: type === 'like' ? 15 + Math.floor(Math.random() * 60) : 1
    });
  }

  _spawnComment() {
    const unjoined = TURKISH_USERNAMES.filter((u) => !this.joinedUsers.has(u));
    let username;
    if (unjoined.length > 0) {
      username = pickRandom(unjoined);
    } else {
      // Always spawn a fresh viewer so existing builders stay loyal to their city
      let candidate;
      let attempts = 0;
      do {
        const base = pickRandom(TURKISH_USERNAMES);
        candidate = `${base}_${10 + Math.floor(Math.random() * 89)}`;
        attempts += 1;
      } while (this.joinedUsers.has(candidate) && attempts < 10);
      username = candidate;
    }

    const useAll81 = Math.random() < 0.35;
    const text = useAll81
      ? pickRandom(TURKEY_CITIES).name
      : pickRandom(FEATURED_CITY_COMMENTS);

    this.joinedUsers.add(username);
    this.engine.handleComment({
      userId: `sim_${username}`,
      username,
      nickname: username,
      text
    });
  }

  _spawnGift() {
    const pool = Array.from(this.joinedUsers);
    const username =
      pool.length > 0 ? pickRandom(pool) : pickRandom(TURKISH_USERNAMES);
    const giftSpec = pickWeightedGift();
    const repeatCount =
      giftSpec.maxRepeat > 1
        ? 1 + Math.floor(Math.random() * giftSpec.maxRepeat)
        : 1;

    this.engine.handleGift({
      userId: `sim_${username}`,
      username,
      nickname: username,
      giftId: giftSpec.giftId,
      repeatCount
    });
  }
}
