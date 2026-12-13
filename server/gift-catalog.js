/**
 * TikTok Live gift catalog & coin-to-house scaling rules.
 * Maps popular TikTok gifts to visual building tiers and falls back
 * gracefully for any unknown/custom TikTok gift via diamondCount.
 */

import { normalizeTurkishText } from './cities-data.js';

export const BUILDING_TIERS = Object.freeze({
  kulube: { key: 'kulube', label: 'Kulübe', minHouses: 1 },
  ev: { key: 'ev', label: 'Müstakil Ev', minHouses: 3 },
  apartman: { key: 'apartman', label: 'Apartman', minHouses: 10 },
  gokdelen: { key: 'gokdelen', label: 'Gökdelen', minHouses: 50 },
  anit: { key: 'anit', label: 'Anıt', minHouses: 150 }
});

export const GIFT_CATALOG = Object.freeze([
  {
    id: 'rose',
    tiktokIds: [5655],
    name: 'Rose',
    label: 'Gül',
    emoji: '🌹',
    coins: 1,
    houses: 1,
    tier: 'kulube',
    effect: 'standard'
  },
  {
    id: 'tiktok',
    tiktokIds: [5269],
    name: 'TikTok',
    label: 'TikTok',
    emoji: '🎵',
    coins: 1,
    houses: 1,
    tier: 'kulube',
    effect: 'standard'
  },
  {
    id: 'ice_cream',
    tiktokIds: [5827],
    name: 'Ice Cream Cone',
    label: 'Dondurma',
    emoji: '🍦',
    coins: 1,
    houses: 1,
    tier: 'kulube',
    effect: 'standard'
  },
  {
    id: 'finger_heart',
    tiktokIds: [5487],
    name: 'Finger Heart',
    label: 'Parmak Kalp',
    emoji: '🫰',
    coins: 5,
    houses: 3,
    tier: 'ev',
    effect: 'pulse'
  },
  {
    id: 'perfume',
    tiktokIds: [5658],
    name: 'Perfume',
    label: 'Parfüm',
    emoji: '💐',
    coins: 20,
    houses: 12,
    tier: 'apartman',
    effect: 'highlight'
  },
  {
    id: 'doughnut',
    tiktokIds: [5879],
    name: 'Doughnut',
    label: 'Donut',
    emoji: '🍩',
    coins: 30,
    houses: 10,
    tier: 'apartman',
    effect: 'highlight'
  },
  {
    id: 'swan',
    tiktokIds: [6427],
    name: 'Swan',
    label: 'Kuğu',
    emoji: '🦢',
    coins: 50,
    houses: 12,
    tier: 'apartman',
    effect: 'highlight'
  },
  {
    id: 'galaxy',
    tiktokIds: [6793],
    name: 'Galaxy',
    label: 'Galaksi',
    emoji: '🌌',
    coins: 1000,
    houses: 60,
    tier: 'gokdelen',
    effect: 'burst'
  },
  {
    id: 'lion',
    tiktokIds: [6369],
    name: 'Lion',
    label: 'Aslan',
    emoji: '🦁',
    coins: 29999,
    houses: 250,
    tier: 'anit',
    effect: 'epic'
  },
  {
    id: 'universe',
    tiktokIds: [7168],
    name: 'TikTok Universe',
    label: 'Evren',
    emoji: '🪐',
    coins: 44999,
    houses: 250,
    tier: 'anit',
    effect: 'epic',
    action: 'build'
  },
  {
    id: 'storm',
    tiktokIds: [6064],
    name: 'Storm',
    label: 'Fırtına',
    emoji: '⛈️',
    coins: 15,
    houses: 5,
    tier: 'sabotage',
    effect: 'sabotage',
    action: 'sabotage'
  },
  {
    id: 'shield',
    tiktokIds: [6104],
    name: 'Shield',
    label: 'Kalkan',
    emoji: '🛡️',
    coins: 30,
    houses: 0,
    shieldSeconds: 30,
    tier: 'shield',
    effect: 'shield',
    action: 'shield'
  },
  {
    id: 'meteor',
    tiktokIds: [7032],
    name: 'Meteor',
    label: 'Meteor',
    emoji: '☄️',
    coins: 100,
    houses: 25,
    tier: 'sabotage',
    effect: 'meteor',
    action: 'sabotage'
  }
]);

const BY_ID = new Map();
const BY_TIKTOK_ID = new Map();
const BY_NAME = new Map();

for (const gift of GIFT_CATALOG) {
  BY_ID.set(gift.id, gift);
  // tr-TR safe keys: "FIRTINA", "Fırtına" and "firtina" are the same gift.
  BY_NAME.set(normalizeTurkishText(gift.name), gift);
  BY_NAME.set(normalizeTurkishText(gift.label), gift);
  for (const tid of gift.tiktokIds) {
    BY_TIKTOK_ID.set(tid, gift);
  }
}

/**
 * Determines visual building tier from houses added in a single gift event.
 */
export function resolveBuildingTier(housesAdded) {
  if (housesAdded >= 150) return 'anit';
  if (housesAdded >= 50) return 'gokdelen';
  if (housesAdded >= 10) return 'apartman';
  if (housesAdded >= 3) return 'ev';
  return 'kulube';
}

/**
 * Resolves a gift from internal id, TikTok numeric giftId, giftName, or fallback diamondCount.
 */
export function resolveGift({ giftId, giftName, diamondCount } = {}) {
  if (typeof giftId === 'string') {
    const key = giftId.trim().toLowerCase();
    if (BY_ID.has(key)) return BY_ID.get(key);
    const nameKey = normalizeTurkishText(giftId);
    if (BY_NAME.has(nameKey)) return BY_NAME.get(nameKey);
    const numericId = Number(key);
    if (Number.isFinite(numericId) && BY_TIKTOK_ID.has(numericId)) {
      return BY_TIKTOK_ID.get(numericId);
    }
  } else if (typeof giftId === 'number' && BY_TIKTOK_ID.has(giftId)) {
    return BY_TIKTOK_ID.get(giftId);
  }

  if (typeof giftName === 'string' && giftName.trim()) {
    const nameKey = normalizeTurkishText(giftName);
    if (BY_NAME.has(nameKey)) return BY_NAME.get(nameKey);
  }

  const coins = Math.max(1, Number.isFinite(Number(diamondCount)) ? Math.round(Number(diamondCount)) : 1);
  const houses = Math.max(1, Math.round(coins * 0.5));
  const tier = resolveBuildingTier(houses);
  const effect =
    tier === 'anit' ? 'epic' :
    tier === 'gokdelen' ? 'burst' :
    tier === 'apartman' ? 'highlight' :
    tier === 'ev' ? 'pulse' : 'standard';

  return {
    id: giftId ? String(giftId) : `custom_${coins}`,
    tiktokIds: [],
    name: giftName || 'Özel Hediye',
    label: giftName || 'Özel Hediye',
    emoji: '🎁',
    coins,
    houses,
    tier,
    effect,
    action: 'build'
  };
}
