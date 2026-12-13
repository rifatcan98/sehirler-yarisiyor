import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EventEmitter } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import {
  TURKEY_CITIES,
  CITIES_BY_CODE,
  matchCityFromComment,
  normalizeTurkishText,
  resolveCityCode
} from '../server/cities-data.js';
import { resolveGift } from '../server/gift-catalog.js';
import { GameEngine, getCityLevel } from '../server/game-engine.js';
import { DemoSimulator, FEATURED_CITY_COMMENTS, MAX_SIM_VIEWERS, WEIGHTED_GIFTS } from '../server/simulator.js';
import { isGameQuestion } from '../server/chat-intents.js';
import { TikTokBridge } from '../server/tiktok-bridge.js';
import { createAppServer, normalizePublicUrl } from '../server/index.js';
import { StateStore } from '../server/state-store.js';
import { checkControlAccess, isLoopbackAddress, isProxiedRequest } from '../server/security.js';

describe('cities-data: 81 Turkish provinces & tr-TR matching', () => {
  it('contains all 81 provinces with unique plate codes 01..81', () => {
    assert.equal(TURKEY_CITIES.length, 81);
    assert.equal(CITIES_BY_CODE.size, 81);

    for (let i = 1; i <= 81; i += 1) {
      const code = String(i).padStart(2, '0');
      const city = CITIES_BY_CODE.get(code);
      assert.ok(city, `Missing plate ${code}`);
      assert.equal(city.plate, i);
      assert.ok(city.name.length > 0);
      assert.ok(city.region.length > 0);
    }

    assert.equal(CITIES_BY_CODE.get('01').name, 'Adana');
    assert.equal(CITIES_BY_CODE.get('34').name, 'İstanbul');
    assert.equal(CITIES_BY_CODE.get('63').name, 'Şanlıurfa');
    assert.equal(CITIES_BY_CODE.get('76').name, 'Iğdır');
    assert.equal(CITIES_BY_CODE.get('81').name, 'Düzce');
  });

  it('normalizes Turkish İ/I/ı/i/ş/ğ/ç/ö/ü accurately', () => {
    assert.equal(normalizeTurkishText('İSTANBUL'), 'istanbul');
    assert.equal(normalizeTurkishText('IĞDIR'), 'igdir');
    assert.equal(normalizeTurkishText('DİYARBAKIR'), 'diyarbakir');
    assert.equal(normalizeTurkishText('ŞANLIURFA'), 'sanliurfa');
    assert.equal(normalizeTurkishText('ÇANAKKALE'), 'canakkale');
    assert.equal(normalizeTurkishText('MUĞLA'), 'mugla');
    assert.equal(normalizeTurkishText('AĞRI'), 'agri');
  });

  it('matches official Turkish names, ASCII spellings, commands, plates, and aliases', () => {
    const cases = [
      ['İstanbul', '34'],
      ['istanbul', '34'],
      ['İSTANBUL', '34'],
      ['!katil 34', '34'],
      ['!katıl istanbul', '34'],
      ['!sehir Ankara', '06'],
      ['!şehir izmir', '35'],
      ['06', '06'],
      ['61', '61'],
      ['Şanlıurfa', '63'],
      ['urfa', '63'],
      ['antep', '27'],
      ['maras', '46'],
      ['Maraş', '46'],
      ['afyon', '03'],
      ['icel', '33'],
      ['İçel', '33'],
      ['izmit', '41'],
      ['adapazari', '54'],
      ['antakya', '31'],
      ['ist', '34'],
      ['Diyarbakır', '21'],
      ['Iğdır', '76'],
      ['Ağrı', '04'],
      ['Muğla', '48'],
      ['Çanakkale', '17']
    ];

    for (const [input, expectedCode] of cases) {
      const matched = matchCityFromComment(input);
      assert.ok(matched, `Expected "${input}" to match ${expectedCode}`);
      assert.equal(matched.code, expectedCode, `Mismatch for "${input}"`);
    }
  });

  it('does not falsely match partial words or random chat numbers', () => {
    assert.equal(matchCityFromComment('bunu cok isterim'), null);
    assert.equal(matchCityFromComment('34 yasindayim selamlar'), null);
    assert.equal(matchCityFromComment('harika yayin'), null);
    assert.equal(matchCityFromComment('99'), null);
  });

  it('only treats whole command keywords as commands (no "sehirde 5" / "ilk 34" matches)', () => {
    assert.equal(matchCityFromComment('sehirde 5 kisiyiz'), null);
    assert.equal(matchCityFromComment('ilk 34 yorum benden'), null);
    assert.equal(matchCityFromComment('ilginc 06'), null);
    assert.equal(matchCityFromComment('katilmak istiyorum 61'), null);
    assert.equal(matchCityFromComment('!katil hadi 34'), null);

    assert.equal(matchCityFromComment('!KATİL 34')?.code, '34');
    assert.equal(matchCityFromComment('!KATIL ANKARA')?.code, '06');
    assert.equal(matchCityFromComment('/şehir Iğdır')?.code, '76');
    assert.equal(matchCityFromComment('!katıl:35')?.code, '35');
    assert.equal(matchCityFromComment('!il 81')?.code, '81');
    assert.equal(matchCityFromComment('!katil 61 hadi trabzon')?.code, '61');
    assert.equal(matchCityFromComment('!katil eski sehir')?.code, '26');
  });

  it('resolves explicit city values from plate codes, names, and aliases', () => {
    assert.equal(resolveCityCode('34'), '34');
    assert.equal(resolveCityCode(6), '06');
    assert.equal(resolveCityCode('İZMİR'), '35');
    assert.equal(resolveCityCode('urfa'), '63');
    assert.equal(resolveCityCode('99'), null);
    assert.equal(resolveCityCode(''), null);
    assert.equal(resolveCityCode(null), null);
    assert.equal(resolveCityCode('harika yayin'), null);
  });
});

describe('gift-catalog & city levels', () => {
  it('resolves known gifts and unknown TikTok gifts via diamondCount', () => {
    const rose = resolveGift({ giftId: 'rose' });
    assert.equal(rose.houses, 1);
    assert.equal(rose.tier, 'kulube');

    const fingerHeart = resolveGift({ giftId: 'finger_heart' });
    assert.equal(fingerHeart.houses, 3);
    assert.equal(fingerHeart.tier, 'ev');

    const galaxy = resolveGift({ giftId: 'galaxy' });
    assert.equal(galaxy.houses, 60);
    assert.equal(galaxy.tier, 'gokdelen');

    const lion = resolveGift({ giftId: 'lion' });
    assert.equal(lion.houses, 250);
    assert.equal(lion.tier, 'anit');

    const custom = resolveGift({ giftId: 99999, giftName: 'Custom Crown', diamondCount: 40 });
    assert.equal(custom.houses, 20);
    assert.equal(custom.tier, 'apartman');
  });

  it('computes city levels from 0 (Boş) to 5 (Başkent)', () => {
    assert.equal(getCityLevel(0).level, 0);
    assert.equal(getCityLevel(1).label, 'Köy');
    assert.equal(getCityLevel(5).label, 'Kasaba');
    assert.equal(getCityLevel(20).label, 'İlçe');
    assert.equal(getCityLevel(50).label, 'Metropol');
    assert.equal(getCityLevel(150).label, 'Başkent');
  });
});

describe('GameEngine: joins, gifts, combos, rankings, and #1 takeovers', () => {
  it('tracks joins, city switching, gift building, combos, and leader takeovers', () => {
    const engine = new GameEngine();
    const takeovers = [];
    engine.on('city:takeover', (evt) => takeovers.push(evt));

    // Player 1 joins Istanbul
    const join1 = engine.handleComment({ username: 'emir', text: '!katil İstanbul' });
    assert.equal(join1.cityCode, '34');
    assert.equal(engine.cities.get('34').playersCount, 1);

    // Player 1 sends 2 Roses -> +2 houses in Istanbul (leader = 34, no takeover yet)
    const gift1 = engine.handleGift({ username: 'emir', giftId: 'rose', repeatCount: 2 });
    assert.equal(gift1.buildEvent.housesAdded, 2);
    assert.equal(gift1.buildEvent.combo, 2);
    assert.equal(gift1.takeoverEvent, null);
    assert.equal(engine.currentLeaderCode, '34');

    // Player 2 joins Ankara and sends Finger Heart -> +3 houses -> overtakes Istanbul!
    engine.handleComment({ username: 'zeynep', text: 'Ankara' });
    const gift2 = engine.handleGift({ username: 'zeynep', giftId: 'finger_heart', repeatCount: 1 });
    assert.equal(gift2.buildEvent.cityCode, '06');
    assert.equal(gift2.buildEvent.housesAdded, 3);
    assert.ok(gift2.takeoverEvent, 'Expected Ankara to trigger #1 takeover');
    assert.equal(gift2.takeoverEvent.newLeader.code, '06');
    assert.equal(gift2.takeoverEvent.previousLeader.code, '34');
    assert.equal(takeovers.length, 1);

    // Player 1 switches to İzmir; old Istanbul houses remain
    const switchJoin = engine.handleComment({ username: 'emir', text: '!sehir izmir' });
    assert.equal(switchJoin.switched, true);
    assert.equal(switchJoin.previousCityCode, '34');
    assert.equal(engine.cities.get('34').playersCount, 0);
    assert.equal(engine.cities.get('34').houses, 2);
    assert.equal(engine.cities.get('35').playersCount, 1);

    // Reset increments round and clears houses, but viewers keep their city
    const resetSnap = engine.resetRound();
    assert.equal(resetSnap.round, 2);
    assert.equal(resetSnap.stats.totalHouses, 0);
    assert.ok(resetSnap.topCities.every((city) => city.houses === 0));
    assert.equal(resetSnap.stats.totalPlayers, engine.players.size);
    assert.equal(engine.players.get('emir').cityCode, '35');
    assert.equal(resetSnap.cities['35'].playersCount, 1);
  });
});

describe('TikTokBridge: streak-delta gift deduplication', () => {
  it('applies only positive deltas for streakable gifts (giftType === 1)', () => {
    const bridge = new TikTokBridge();

    const step1 = bridge.processGiftPayload({
      user: { userId: 'u1', uniqueId: 'ali_34', nickname: 'Ali' },
      giftId: 5655,
      giftName: 'Rose',
      diamondCount: 1,
      giftType: 1,
      repeatCount: 1,
      repeatEnd: false,
      groupId: 'grp-1'
    });
    assert.equal(step1.repeatCount, 1);

    const step2 = bridge.processGiftPayload({
      user: { userId: 'u1', uniqueId: 'ali_34', nickname: 'Ali' },
      giftId: 5655,
      giftName: 'Rose',
      diamondCount: 1,
      giftType: 1,
      repeatCount: 3,
      repeatEnd: false,
      groupId: 'grp-1'
    });
    assert.equal(step2.repeatCount, 2);

    // Duplicate repeatCount should be ignored
    const dup = bridge.processGiftPayload({
      user: { userId: 'u1', uniqueId: 'ali_34', nickname: 'Ali' },
      giftId: 5655,
      giftName: 'Rose',
      diamondCount: 1,
      giftType: 1,
      repeatCount: 3,
      repeatEnd: false,
      groupId: 'grp-1'
    });
    assert.equal(dup, null);

    // Final streak end at 5 -> delta 2, total applied = 1 + 2 + 2 = 5
    const step3 = bridge.processGiftPayload({
      user: { userId: 'u1', uniqueId: 'ali_34', nickname: 'Ali' },
      giftId: 5655,
      giftName: 'Rose',
      diamondCount: 1,
      giftType: 1,
      repeatCount: 5,
      repeatEnd: true,
      groupId: 'grp-1'
    });
    assert.equal(step3.repeatCount, 2);
    assert.equal(bridge.streakTracker.size, 0);
  });
});

describe('HTTP REST API & WebSocket server integration', () => {
  const instance = createAppServer();
  let baseUrl;
  let wsUrl;

  after(async () => {
    await instance.close();
  });

  it('serves health, state, simulation endpoints, reset, and live WebSocket events', async () => {
    await new Promise((resolve) => {
      instance.server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = instance.server.address();
    baseUrl = `http://127.0.0.1:${port}`;
    wsUrl = `ws://127.0.0.1:${port}`;

    // Connect WebSocket and wait for initial state:sync
    const received = [];
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.once('error', reject);
      ws.on('message', (raw) => {
        const msg = JSON.parse(String(raw));
        received.push(msg);
        if (msg.type === 'state:sync' && received.length === 1) {
          resolve();
        }
      });
    });

    assert.equal(received[0].type, 'state:sync');
    assert.equal(Object.keys(received[0].data.cities).length, 81);

    // GET /api/health
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.mode, 'idle');

    // POST /api/simulate/comment
    const joinRes = await fetch(`${baseUrl}/api/simulate/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'can_34', text: '!katil İstanbul' })
    });
    const joinBody = await joinRes.json();
    assert.equal(joinBody.ok, true);
    assert.equal(joinBody.matched, true);
    assert.equal(joinBody.event.cityCode, '34');

    // POST /api/simulate/gift
    const giftRes = await fetch(`${baseUrl}/api/simulate/gift`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'can_34', giftId: 'galaxy', repeatCount: 1 })
    });
    const giftBody = await giftRes.json();
    assert.equal(giftBody.ok, true);
    assert.equal(giftBody.event.housesAdded, 60);
    assert.equal(giftBody.event.city.levelLabel, 'Metropol');

    // POST /api/simulate/bot (start & stop)
    const botStartRes = await fetch(`${baseUrl}/api/simulate/bot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true, speed: 'fast' })
    });
    const botStart = await botStartRes.json();
    assert.equal(botStart.ok, true);
    assert.equal(botStart.simulation.enabled, true);
    assert.equal(botStart.simulation.speed, 'fast');

    const botStopRes = await fetch(`${baseUrl}/api/simulate/bot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false })
    });
    const botStop = await botStopRes.json();
    assert.equal(botStop.simulation.enabled, false);

    // POST /api/game/reset
    const resetRes = await fetch(`${baseUrl}/api/game/reset`, { method: 'POST' });
    const resetBody = await resetRes.json();
    assert.equal(resetBody.ok, true);
    assert.equal(resetBody.state.round, 2);

    // Allow final WS frames to flush
    await new Promise((r) => setTimeout(r, 80));
    const types = received.map((m) => m.type);
    assert.ok(types.includes('player:join'), 'Expected player:join over WS');
    assert.ok(types.includes('city:build'), 'Expected city:build over WS');
    assert.ok(types.includes('sim:status'), 'Expected sim:status over WS');

    ws.close();
  });
});

describe('v1.1 Competition Pack: Sabotage, Shield, Mayor, Team Fire, Close Race & Round Timer', () => {
  it('supports sabotage, shield deflection, city mayors, team fire (1.5x), and close-race tension', () => {
    const engine = new GameEngine({ roundDurationSec: 300, autoAdvanceDelayMs: 0 });
    try {
      // İstanbul builds 12 houses via 2 users
      engine.handleComment({ userId: 'u1', username: 'emir', text: 'İstanbul' });
      engine.handleComment({ userId: 'u2', username: 'selin', text: 'İstanbul' });
      engine.handleComment({ userId: 'u3', username: 'kaan', text: 'İstanbul' });

      engine.handleGift({ userId: 'u1', username: 'emir', giftId: 'doughnut', repeatCount: 1 }); // +10
      engine.handleGift({ userId: 'u2', username: 'selin', giftId: 'rose', repeatCount: 2 }); // +2

      // 3rd distinct builder triggers Team Fire (1.5x) on İstanbul
      const fireBuild = engine.handleGift({ userId: 'u3', username: 'kaan', giftId: 'doughnut', repeatCount: 1 });
      assert.equal(fireBuild.buildEvent.teamFireActive, true);
      assert.equal(fireBuild.buildEvent.teamFireTriggered, true);
      assert.equal(fireBuild.buildEvent.housesAdded, 15); // 10 * 1.5
      assert.equal(fireBuild.buildEvent.city.mayor.username, 'kaan'); // 15 > 10

      // Ankara builds 20 houses -> close race (27 vs 20 -> gap 7 <= 10)
      engine.handleComment({ userId: 'a1', username: 'ankara_pro', text: 'Ankara' });
      const ankaraBuild = engine.handleGift({ userId: 'a1', username: 'ankara_pro', giftId: 'doughnut', repeatCount: 2 });
      assert.ok(ankaraBuild.buildEvent.closeRace, 'Expected closeRace when gap <= 10');
      assert.equal(ankaraBuild.buildEvent.closeRace.gap, 7);

      // Ankara sends Storm sabotage against #1 İstanbul (-5 houses -> 22)
      const stormRes = engine.handleGift({ userId: 'a1', username: 'ankara_pro', giftId: 'storm', repeatCount: 1 });
      assert.equal(stormRes.sabotageEvent.cityCode, '34');
      assert.equal(stormRes.sabotageEvent.blocked, false);
      assert.equal(stormRes.sabotageEvent.damage, 5);
      assert.equal(engine.cities.get('34').houses, 22);

      // İstanbul activates Shield (30s) -> next Meteor is blocked!
      const shieldRes = engine.handleGift({ userId: 'u1', username: 'emir', giftId: 'shield', repeatCount: 1 });
      assert.equal(shieldRes.shieldEvent.cityCode, '34');
      assert.equal(shieldRes.shieldEvent.city.shieldActive, true);

      const blockedMeteor = engine.handleGift({ userId: 'a1', username: 'ankara_pro', giftId: 'meteor', repeatCount: 1 });
      assert.equal(blockedMeteor.sabotageEvent.cityCode, '34');
      assert.equal(blockedMeteor.sabotageEvent.blocked, true);
      assert.equal(blockedMeteor.sabotageEvent.damage, 0);
      assert.equal(engine.cities.get('34').houses, 22);
    } finally {
      engine.destroy();
    }
  });

  it('activates 2x Golden Minute in last 60s and awards Champion + Win Streak on round end', () => {
    const engine = new GameEngine({ roundDurationSec: 45, autoAdvanceDelayMs: 0 });
    try {
      const timerState = engine.getTimerState();
      assert.equal(timerState.isGoldenMinute, true);
      assert.equal(timerState.multiplier, 2);

      engine.handleComment({ userId: 'u1', username: 'izmirli', text: 'İzmir' });
      const res = engine.handleGift({ userId: 'u1', username: 'izmirli', giftId: 'doughnut', repeatCount: 1 });
      assert.equal(res.buildEvent.isGoldenMinute, true);
      assert.equal(res.buildEvent.housesAdded, 20); // 10 * 2x

      const summary = engine.finishRound();
      assert.equal(summary.champion.code, '35');
      assert.equal(summary.mvp.username, 'izmirli');
      assert.equal(summary.winStreak.code, '35');
      assert.equal(summary.winStreak.count, 1);
      assert.equal(engine.cityWins.get('35'), 1);
    } finally {
      engine.destroy();
    }
  });
});

describe('GameEngine: explicit city targets, round transitions & queued gifts', () => {
  it('accepts city names as cityCode and uses sabotage cityCode only as the target', () => {
    const engine = new GameEngine({ roundDurationSec: 0, autoAdvanceDelayMs: 0 });
    try {
      const build = engine.handleGift({ userId: 'b1', username: 'bursali', giftId: 'doughnut', cityCode: 'Bursa' });
      assert.equal(build.buildEvent.cityCode, '16');
      assert.equal(engine.players.get('b1').cityCode, '16');

      engine.handleComment({ userId: 'k1', username: 'konyali', text: 'Konya' });
      engine.handleGift({ userId: 'k1', username: 'konyali', giftId: 'rose', repeatCount: 3 });

      // A brand-new viewer attacks Konya explicitly: Konya loses houses, but the
      // attacker must NOT be registered as a Konya player.
      const storm = engine.handleGift({ userId: 'x1', username: 'yeni', giftId: 'storm', cityCode: 'konya' });
      assert.equal(storm.sabotageEvent.cityCode, '42');
      assert.equal(storm.sabotageEvent.damage, 3);
      assert.notEqual(engine.players.get('x1').cityCode, '42');
      assert.equal(engine.cities.get('42').playersCount, 1);

      // Konya is at 0, so Bursa has no rival: its own storm (even when
      // explicitly aimed at itself) fizzles instead of destroying Bursa houses.
      const selfStorm = engine.handleGift({ userId: 'b1', username: 'bursali', giftId: 'storm', cityCode: '16' });
      assert.equal(selfStorm.sabotageEvent.fizzled, true);
      assert.equal(selfStorm.sabotageEvent.damage, 0);
      assert.equal(engine.cities.get('16').houses, 10);

      // Once a rival exists, the explicit self-target falls back to that rival.
      engine.handleGift({ userId: 'k1', username: 'konyali', giftId: 'finger_heart' });
      const rivalStorm = engine.handleGift({ userId: 'b1', username: 'bursali', giftId: 'storm', cityCode: '16' });
      assert.equal(rivalStorm.sabotageEvent.cityCode, '42');
      assert.equal(rivalStorm.sabotageEvent.fizzled, false);
      assert.equal(engine.cities.get('16').houses, 10);
    } finally {
      engine.destroy();
    }
  });

  it('keeps viewer cities across rounds and replays gifts sent during the champion overlay', async () => {
    const engine = new GameEngine({ roundDurationSec: 300, autoAdvanceDelayMs: 40 });
    try {
      engine.handleComment({ userId: 'u1', username: 'trabzonlu', text: 'Trabzon' });
      engine.handleGift({ userId: 'u1', username: 'trabzonlu', giftId: 'rose', repeatCount: 2 });

      const summary = engine.finishRound();
      assert.equal(summary.champion.code, '61');
      assert.equal(engine.isIntermission(), true);

      const queued = engine.handleGift({ userId: 'u1', username: 'trabzonlu', giftId: 'doughnut' });
      assert.equal(queued.queued, true);
      assert.equal(queued.buildEvent, null);

      // The engine's timers are unref'd, so keep the event loop alive while waiting.
      const keepAlive = setTimeout(() => {}, 5000);
      await new Promise((resolve) => engine.once('round:reset', resolve));
      clearTimeout(keepAlive);
      // The replay runs synchronously right after the round:reset emit.
      assert.equal(engine.round, 2);
      assert.equal(engine.isIntermission(), false);
      assert.equal(engine.players.get('u1').cityCode, '61');
      assert.equal(engine.cities.get('61').houses, 10);
      assert.equal(engine.stats.totalPlayers, 1);
      assert.equal(engine.cities.get('61').playersCount, 1);
    } finally {
      engine.destroy();
    }
  });

  it('starts the next round immediately when the timer is changed during the overlay', () => {
    const engine = new GameEngine({ roundDurationSec: 300, autoAdvanceDelayMs: 60000 });
    try {
      engine.handleComment({ userId: 'u1', username: 'vanli', text: 'Van' });
      engine.handleGift({ userId: 'u1', username: 'vanli', giftId: 'rose' });
      const summary = engine.finishRound();

      assert.equal(engine.configureRoundTimer({ finishNow: true }), summary);
      assert.equal(engine.round, 1);

      engine.handleGift({ userId: 'u1', username: 'vanli', giftId: 'finger_heart' });
      engine.configureRoundTimer({ durationSec: 180 });
      assert.equal(engine.round, 2);
      assert.equal(engine.isIntermission(), false);
      assert.equal(engine.cities.get('65').houses, 3);
      assert.equal(engine.getTimerState().durationSec, 180);
    } finally {
      engine.destroy();
    }
  });

  it('auto mode ("Otomatik yeni tur") starts every new round\'s countdown by itself', async () => {
    const engine = new GameEngine({ roundDurationSec: 300, autoAdvanceDelayMs: 40 });
    try {
      assert.equal(engine.getTimerState().autoRestart, false);
      engine.handleComment({ userId: 'u1', username: 'vanli', text: 'Van' });
      engine.handleGift({ userId: 'u1', username: 'vanli', giftId: 'rose' });
      engine.finishRound();
      assert.equal(engine.isIntermission(), true);

      // Switching the mode alone keeps the champion screen on.
      const ticks = [];
      engine.on('timer:tick', (t) => ticks.push(t));
      const state = engine.configureRoundTimer({ autoRestart: true });
      assert.equal(state.autoRestart, true);
      assert.equal(ticks.at(-1).autoRestart, true);
      assert.equal(engine.isIntermission(), true);
      assert.equal(engine.round, 1);

      // The automatic reset after the champion screen starts the countdown.
      const keepAlive = setTimeout(() => {}, 5000);
      const snapshot = await new Promise((resolve) => engine.once('round:reset', resolve));
      clearTimeout(keepAlive);
      assert.equal(engine.round, 2);
      assert.equal(snapshot.timer.running, true);
      assert.equal(snapshot.timer.remainingSec, 300);
      assert.equal(engine.getTimerState().running, true);

      // A manual "Yeni tur" in auto mode runs too.
      engine.resetRound();
      assert.equal(engine.getTimerState().running, true);

      // Off: the new round waits for the first gift / Start again.
      engine.configureRoundTimer({ autoRestart: false });
      assert.equal(engine.getTimerState().running, true, 'switching off does not pause the running round');
      engine.resetRound();
      assert.equal(engine.getTimerState().running, false);

      // Endless rounds ("Süresiz") never get a countdown.
      engine.configureRoundTimer({ autoRestart: true, durationSec: 0 });
      engine.resetRound();
      assert.equal(engine.getTimerState().running, false);
    } finally {
      engine.destroy();
    }
  });

  it('saves the auto mode with the game; a restored timer stays paused', () => {
    const engine = new GameEngine({ roundDurationSec: 180, autoAdvanceDelayMs: 0 });
    const restored = new GameEngine({ autoAdvanceDelayMs: 0 });
    try {
      engine.configureRoundTimer({ autoRestart: true });
      engine.finishRound();
      const saved = JSON.parse(JSON.stringify(engine.exportState()));
      assert.equal(saved.timer.autoRestart, true);
      assert.equal(restored.importState(saved), true);
      assert.equal(restored.getTimerState().autoRestart, true);
      assert.equal(restored.getTimerState().running, false);
    } finally {
      engine.destroy();
      restored.destroy();
    }
  });
});

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'sehirler-test-'));
}

async function listen(instance) {
  await new Promise((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${instance.server.address().port}`;
}

function postJson(url, body, headers = {}) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body || {})
  });
}

describe('v1.2 Persistence: exportState / importState & StateStore', () => {
  it('restores houses, players, mayors, builders, wins and stats after a restart', () => {
    const engine = new GameEngine({ roundDurationSec: 300, autoAdvanceDelayMs: 0 });
    const restored = new GameEngine({ roundDurationSec: 180, autoAdvanceDelayMs: 0 });
    try {
      engine.handleComment({ userId: 'u1', username: 'izmirli', text: 'İzmir' });
      engine.handleComment({ userId: 'u2', username: 'ankarali', text: 'Ankara' });
      engine.handleGift({ userId: 'u1', username: 'izmirli', giftId: 'doughnut' });
      engine.finishRound(); // İzmir wins round 1
      engine.resetRound();
      engine.handleGift({ userId: 'u2', username: 'ankarali', giftId: 'finger_heart', repeatCount: 2 });
      engine.handleGift({ userId: 'u1', username: 'izmirli', giftId: 'rose' });
      engine.handleSocial({ type: 'like', userId: 'u1', username: 'izmirli', count: 40 });

      const saved = JSON.parse(JSON.stringify(engine.exportState()));
      assert.equal(restored.importState(saved), true);

      assert.equal(restored.round, 2);
      assert.equal(restored.players.size, 2);
      assert.equal(restored.players.get('u1').cityCode, '35');
      assert.equal(restored.cities.get('06').houses, 6);
      assert.equal(restored.cities.get('06').levelLabel, 'Kasaba');
      assert.equal(restored.cities.get('06').mayor.username, 'ankarali');
      assert.equal(restored.cities.get('06').playersCount, 1);
      assert.equal(restored.cities.get('35').houses, 2); // rose + first-like house
      assert.equal(restored.cities.get('35').likeProgress, 40);
      assert.equal(restored.cityWins.get('35'), 1);
      assert.equal(restored.winStreak.code, '35');
      assert.equal(restored.currentLeaderCode, '06');
      assert.equal(restored.stats.totalHouses, engine.stats.totalHouses);
      assert.equal(restored.stats.totalLikes, 40);
      assert.equal(restored.getTopBuilders(1)[0].username, 'ankarali');
      assert.equal(restored.recentEvents.length, engine.recentEvents.length);
      assert.equal(restored.eventSeq, engine.eventSeq);

      // Timer comes back paused with the saved duration.
      const timer = restored.getTimerState();
      assert.equal(timer.durationSec, 300);
      assert.equal(timer.running, false);

      // The restored game keeps playing normally.
      const next = restored.handleGift({ userId: 'u1', username: 'izmirli', giftId: 'galaxy' });
      assert.equal(next.buildEvent.cityCode, '35');
      assert.ok(next.takeoverEvent, 'İzmir should take the lead from Ankara');
      assert.ok(next.buildEvent.id > engine.eventSeq);
    } finally {
      engine.destroy();
      restored.destroy();
    }
  });

  it('rejects unknown data and starts the next round when saved during the champion overlay', () => {
    const engine = new GameEngine({ roundDurationSec: 300, autoAdvanceDelayMs: 60000 });
    const restored = new GameEngine({ autoAdvanceDelayMs: 60000 });
    try {
      assert.equal(restored.importState(null), false);
      assert.equal(restored.importState({ schemaVersion: 999 }), false);

      engine.handleComment({ userId: 'u1', username: 'vanli', text: 'Van' });
      engine.handleGift({ userId: 'u1', username: 'vanli', giftId: 'rose' });
      engine.finishRound();
      engine.handleGift({ userId: 'u1', username: 'vanli', giftId: 'finger_heart' }); // queued

      assert.equal(restored.importState(JSON.parse(JSON.stringify(engine.exportState()))), true);
      assert.equal(restored.isIntermission(), false);
      assert.equal(restored.round, 2);
      assert.equal(restored.cities.get('65').houses, 3, 'queued gift replayed in the new round');
      assert.equal(restored.cityWins.get('65'), 1);
    } finally {
      engine.destroy();
      restored.destroy();
    }
  });

  it('writes atomically, throttles saves and moves a corrupt file aside', async () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'nested', 'state.json');
    const silent = { warn() {} };
    try {
      const store = new StateStore({ filePath, minIntervalMs: 30, logger: silent });
      assert.equal(store.load(), null);

      let calls = 0;
      for (let i = 0; i < 5; i += 1) {
        store.scheduleSave(() => {
          calls += 1;
          return { schemaVersion: 1, value: i };
        });
      }
      assert.equal(fs.existsSync(filePath), false, 'nothing written synchronously');
      const keepAlive = setTimeout(() => {}, 5000);
      await new Promise((resolve) => setTimeout(resolve, 80));
      clearTimeout(keepAlive);
      assert.equal(calls, 1, 'a burst of changes produces a single write');
      assert.deepEqual(store.load(), { schemaVersion: 1, value: 4 });
      assert.equal(fs.existsSync(`${filePath}.tmp`), false);
      assert.ok(store.getStatus().lastSavedAt);

      fs.writeFileSync(filePath, '{ bozuk json', 'utf8');
      assert.equal(store.load(), null);
      assert.equal(fs.existsSync(filePath), false);
      assert.ok(fs.readdirSync(path.dirname(filePath)).some((f) => f.startsWith('state.corrupt-')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('createAppServer restores the saved game on startup and saves on close', async () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'state.json');
    try {
      const first = createAppServer({ persistence: { filePath } });
      assert.equal(first.restored, false);
      const baseUrl = await listen(first);
      await postJson(`${baseUrl}/api/simulate/comment`, { username: 'bursali', text: '!katil 16' });
      await postJson(`${baseUrl}/api/simulate/gift`, { username: 'bursali', giftId: 'doughnut' });
      await first.close();
      assert.ok(fs.existsSync(filePath));

      const second = createAppServer({ persistence: { filePath } });
      try {
        assert.equal(second.restored, true);
        const url = await listen(second);
        const state = await (await fetch(`${url}/api/state`)).json();
        assert.equal(state.cities['16'].houses, 10);
        assert.equal(state.leaderCode, '16');
        const health = await (await fetch(`${url}/api/health`)).json();
        assert.equal(health.persistence.enabled, true);
        assert.equal(health.persistence.restored, true);
        assert.equal(health.version, JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
      } finally {
        await second.close();
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('v1.2 Free interactions: likes, follows & shares', () => {
  it('turns likes into houses city-wide, caps each viewer and ignores viewers without a city', () => {
    const engine = new GameEngine({
      roundDurationSec: 0,
      // Only the city-wide 100-like counter here; the first-like house has its own test.
      socialRewards: { like: { firstLikeHouses: 0, likesPerHouse: 100, maxLikesPerUserPerRound: 150 } }
    });
    try {
      assert.equal(engine.handleSocial({ type: 'like', userId: 'x', username: 'yabanci', count: 500 }), null);
      assert.equal(engine.players.size, 0, 'likes never auto-assign a city');

      engine.handleComment({ userId: 'a', username: 'ayse', text: 'Konya' });
      engine.handleComment({ userId: 'b', username: 'berk', text: '42' });

      const builds = [];
      engine.on('city:build', (e) => builds.push(e));

      const partial = engine.handleSocial({ type: 'like', userId: 'a', username: 'ayse', count: 60 });
      assert.deepEqual(
        { accepted: partial.accepted, housesAdded: partial.housesAdded, buildEvent: partial.buildEvent },
        { accepted: true, housesAdded: 0, buildEvent: null }
      );

      const done = engine.handleSocial({ type: 'like', userId: 'b', username: 'berk', count: 60 });
      assert.equal(done.housesAdded, 1, 'likes from different viewers add up');
      assert.equal(done.buildEvent.source, 'like');
      assert.equal(done.buildEvent.gift.label, 'Beğeni');
      assert.equal(done.buildEvent.coinsAdded, 0);
      assert.equal(engine.cities.get('42').houses, 1);
      assert.equal(engine.cities.get('42').likeProgress, 20);
      assert.equal(builds.length, 1);
      assert.ok(done.takeoverEvent === null, 'first leader is not a takeover');
      assert.equal(engine.currentLeaderCode, '42');

      // Cap: ayse already used 60 of 150 likes this round.
      const capped = engine.handleSocial({ type: 'like', userId: 'a', username: 'ayse', count: 1000 });
      assert.equal(capped.housesAdded, 1);
      assert.equal(engine.cities.get('42').likes, 210);
      assert.equal(engine.handleSocial({ type: 'like', userId: 'a', username: 'ayse', count: 10 }), null);

      // Likes are not gifts: no builder, mayor or coin credit.
      assert.equal(engine.getTopBuilders(10).length, 0);
      assert.equal(engine.cities.get('42').mayor, null);
      assert.equal(engine.stats.totalLikes, 210);

      // New round: caps and progress reset.
      engine.resetRound();
      assert.equal(engine.cities.get('42').likeProgress, 0);
      assert.ok(engine.handleSocial({ type: 'like', userId: 'a', username: 'ayse', count: 10 }));
    } finally {
      engine.destroy();
    }
  });

  it('gives a joined viewer one free house for their first like of each round', () => {
    const engine = new GameEngine({ roundDurationSec: 0, autoAdvanceDelayMs: 0 });
    try {
      // Not joined yet: no house, and the free house is still available later.
      assert.equal(engine.handleSocial({ type: 'like', userId: 'k', username: 'konyali', count: 3 }), null);
      engine.handleComment({ userId: 'k', username: 'konyali', text: 'Konya' });

      const first = engine.handleSocial({ type: 'like', userId: 'k', username: 'konyali', count: 1 });
      assert.equal(first.housesAdded, 1);
      assert.equal(first.buildEvent.source, 'like');
      assert.equal(engine.cities.get('42').houses, 1);

      // More likes only count towards the city's 100-like house.
      assert.equal(engine.handleSocial({ type: 'like', userId: 'k', username: 'konyali', count: 5 }).housesAdded, 0);
      assert.equal(engine.cities.get('42').houses, 1);

      // Every viewer gets their own free house.
      engine.handleComment({ userId: 'm', username: 'mersinli', text: 'Konya' });
      assert.equal(engine.handleSocial({ type: 'like', userId: 'm', username: 'mersinli', count: 1 }).housesAdded, 1);
      assert.equal(engine.cities.get('42').houses, 2);

      // Again in the next round.
      engine.resetRound();
      assert.equal(engine.handleSocial({ type: 'like', userId: 'k', username: 'konyali', count: 1 }).housesAdded, 1);
    } finally {
      engine.destroy();
    }
  });

  it('rewards follows once and shares up to 3 times per round, and ignores them between rounds', () => {
    const engine = new GameEngine({ roundDurationSec: 0, autoAdvanceDelayMs: 60000 });
    try {
      engine.handleComment({ userId: 'r', username: 'rizeli', text: 'Rize' });
      assert.equal(engine.handleSocial({ type: 'follow', userId: 'r', username: 'rizeli' }).housesAdded, 1);
      assert.equal(engine.handleSocial({ type: 'follow', userId: 'r', username: 'rizeli' }), null);
      for (let i = 0; i < 3; i += 1) {
        assert.equal(engine.handleSocial({ type: 'share', userId: 'r', username: 'rizeli' }).housesAdded, 1);
      }
      assert.equal(engine.handleSocial({ type: 'share', userId: 'r', username: 'rizeli' }), null);
      assert.equal(engine.cities.get('53').houses, 4);
      assert.equal(engine.stats.totalFollows, 1);
      assert.equal(engine.stats.totalShares, 3);
      assert.equal(engine.handleSocial({ type: 'unknown', userId: 'r', username: 'rizeli' }), null);

      engine.finishRound();
      assert.equal(engine.handleSocial({ type: 'like', userId: 'r', username: 'rizeli', count: 500 }), null);

      const off = new GameEngine({ socialRewards: false });
      off.handleComment({ userId: 'r', username: 'rizeli', text: 'Rize' });
      assert.equal(off.handleSocial({ type: 'follow', userId: 'r', username: 'rizeli' }), null);
      off.destroy();
    } finally {
      engine.destroy();
    }
  });

  it('TikTokBridge normalizes like / follow / share payloads', () => {
    const bridge = new TikTokBridge();
    const user = { uniqueId: 'canli_izleyici', userId: '777', nickname: 'Canlı İzleyici' };
    assert.deepEqual(bridge.extractSocialPayload('like', { user, likeCount: 15, totalLikeCount: 9000 }), {
      type: 'like',
      userId: '777',
      username: 'canli_izleyici',
      nickname: 'Canlı İzleyici',
      avatarUrl: null,
      count: 15
    });
    assert.equal(bridge.extractSocialPayload('like', { user, likeCount: 0 }), null);
    assert.equal(bridge.extractSocialPayload('follow', { user }).count, 1);
    assert.equal(bridge.extractSocialPayload('share', {}), null);
    assert.equal(bridge.extractSocialPayload('share', null), null);
  });

  it('POST /api/simulate/social rewards joined viewers', async () => {
    const instance = createAppServer();
    try {
      const baseUrl = await listen(instance);
      const bad = await postJson(`${baseUrl}/api/simulate/social`, { username: 'x', type: 'gift' });
      assert.equal(bad.status, 400);

      const notJoined = await (await postJson(`${baseUrl}/api/simulate/social`, { username: 'x', type: 'follow' })).json();
      assert.equal(notJoined.accepted, false);

      await postJson(`${baseUrl}/api/simulate/comment`, { username: 'x', text: 'Sinop' });
      const res = await (await postJson(`${baseUrl}/api/simulate/social`, { username: 'x', type: 'like', count: 100 })).json();
      assert.equal(res.accepted, true);
      assert.equal(res.housesAdded, 2); // first like of the round + 100 likes
      assert.equal(res.event.cityCode, '57');
    } finally {
      await instance.close();
    }
  });
});

describe('v1.2 Control panel security', () => {
  it('only allows control from loopback, same-origin requests or a valid admin token', () => {
    assert.equal(isLoopbackAddress('127.0.0.1'), true);
    assert.equal(isLoopbackAddress('::1'), true);
    assert.equal(isLoopbackAddress('::ffff:127.0.0.1'), true);
    assert.equal(isLoopbackAddress('192.168.1.20'), false);
    assert.equal(isLoopbackAddress(undefined), false);

    const host = 'localhost:3000';
    assert.equal(checkControlAccess({ remoteAddress: '127.0.0.1', headers: { host } }).ok, true);
    assert.equal(
      checkControlAccess({ remoteAddress: '127.0.0.1', headers: { host, origin: 'http://localhost:3000' } }).ok,
      true
    );
    // A malicious web page open on the streamer's PC (CSRF).
    assert.equal(
      checkControlAccess({ remoteAddress: '127.0.0.1', headers: { host, origin: 'https://kotu-site.example' } }).status,
      403
    );
    assert.equal(
      checkControlAccess({ remoteAddress: '127.0.0.1', headers: { host, 'sec-fetch-site': 'cross-site' } }).status,
      403
    );
    assert.equal(checkControlAccess({ remoteAddress: '127.0.0.1', headers: { host, origin: 'null' } }).status, 403);

    // Another device on the Wi-Fi.
    const lan = { remoteAddress: '192.168.1.20', headers: { host: '192.168.1.10:3000' } };
    assert.equal(checkControlAccess(lan).status, 403);
    assert.equal(checkControlAccess({ ...lan, adminToken: 'gizli' }).status, 403);
    assert.equal(
      checkControlAccess({ ...lan, adminToken: 'gizli', headers: { ...lan.headers, 'x-admin-token': 'gizli' } }).ok,
      true
    );
    assert.equal(
      checkControlAccess({ ...lan, adminToken: 'gizli', headers: { ...lan.headers, authorization: 'Bearer gizli' } }).ok,
      true
    );
    assert.equal(
      checkControlAccess({ ...lan, adminToken: 'gizli', headers: { ...lan.headers, 'x-admin-token': 'yanlis' } }).status,
      401
    );
    // A token never enables a cross-site request.
    assert.equal(
      checkControlAccess({
        ...lan,
        adminToken: 'gizli',
        headers: { ...lan.headers, 'x-admin-token': 'gizli', origin: 'https://kotu-site.example' }
      }).status,
      403
    );
  });

  it('guards POST /api/* while GET endpoints and static files stay open', async () => {
    const instance = createAppServer({ adminToken: 'gizli-anahtar', allowLoopbackControl: false });
    try {
      const baseUrl = await listen(instance);
      assert.equal((await fetch(`${baseUrl}/api/state`)).status, 200);
      assert.equal((await fetch(`${baseUrl}/api/health`)).status, 200);
      assert.equal((await fetch(`${baseUrl}/`)).status, 200);

      const denied = await postJson(`${baseUrl}/api/game/reset`, {});
      assert.equal(denied.status, 403);
      assert.equal((await denied.json()).ok, false);
      assert.equal(instance.engine.round, 1);

      const wrong = await postJson(`${baseUrl}/api/game/reset`, {}, { 'X-Admin-Token': 'yanlis' });
      assert.equal(wrong.status, 401);

      const allowed = await postJson(`${baseUrl}/api/game/reset`, {}, { 'X-Admin-Token': 'gizli-anahtar' });
      assert.equal(allowed.status, 200);
      assert.equal(instance.engine.round, 2);

      // Form-encoded cross-site POST (classic CSRF) is refused even with no JSON body.
      const csrf = await fetch(`${baseUrl}/api/game/reset`, {
        method: 'POST',
        headers: { Origin: 'https://kotu-site.example', 'Content-Type': 'text/plain', 'X-Admin-Token': 'gizli-anahtar' },
        body: 'x'
      });
      assert.equal(csrf.status, 403);
      assert.equal(instance.engine.round, 2);
    } finally {
      await instance.close();
    }
  });
});

describe('Cloudflare Tunnel (TikTok LIVE Studio)', () => {
  it('never treats tunneled / proxied requests as the local streamer PC', () => {
    assert.equal(isProxiedRequest({ host: 'localhost:3000' }), false);
    assert.equal(isProxiedRequest({ 'cf-connecting-ip': '203.0.113.9' }), true);
    assert.equal(isProxiedRequest({ 'x-forwarded-for': '203.0.113.9' }), true);

    // cloudflared runs on the streamer PC, so tunnel traffic arrives from 127.0.0.1.
    const host = 'abc-def.trycloudflare.com';
    const tunneled = {
      remoteAddress: '127.0.0.1',
      headers: { host, origin: `https://${host}`, 'cf-connecting-ip': '203.0.113.9', 'cf-ray': '8f00-IST' }
    };
    assert.equal(checkControlAccess(tunneled).status, 403);
    assert.equal(checkControlAccess({ ...tunneled, adminToken: 'gizli' }).status, 403);
    assert.equal(
      checkControlAccess({ ...tunneled, adminToken: 'gizli', headers: { ...tunneled.headers, 'x-admin-token': 'gizli' } })
        .ok,
      true
    );
    // The real local panel keeps working.
    assert.equal(checkControlAccess({ remoteAddress: '127.0.0.1', headers: { host: 'localhost:3000' } }).ok, true);
  });

  it('refuses POST /api/* through the tunnel and exposes publicUrl in health & state', async () => {
    assert.equal(normalizePublicUrl('https://abc-def.trycloudflare.com/'), 'https://abc-def.trycloudflare.com');
    assert.equal(normalizePublicUrl('javascript:alert(1)'), null);
    assert.equal(normalizePublicUrl(''), null);
    assert.equal(normalizePublicUrl(undefined), null);

    const instance = createAppServer({ publicUrl: 'https://abc-def.trycloudflare.com/' });
    try {
      const baseUrl = await listen(instance);
      const health = await (await fetch(`${baseUrl}/api/health`)).json();
      assert.equal(health.publicUrl, 'https://abc-def.trycloudflare.com');
      const state = await (await fetch(`${baseUrl}/api/state`)).json();
      assert.equal(state.publicUrl, 'https://abc-def.trycloudflare.com');

      const viaTunnel = await postJson(`${baseUrl}/api/game/reset`, {}, { 'CF-Connecting-IP': '203.0.113.9' });
      assert.equal(viaTunnel.status, 403);
      assert.equal(instance.engine.round, 1);

      const local = await postJson(`${baseUrl}/api/game/reset`, {});
      assert.equal(local.status, 200);
      assert.equal(instance.engine.round, 2);
    } finally {
      await instance.close();
    }

    const plain = createAppServer();
    try {
      assert.equal(plain.getFullState().publicUrl, null);
    } finally {
      await plain.close();
    }
  });
});

describe('v1.2.1 Stability: malformed input never crashes the server', () => {
  it('survives a malformed WebSocket frame and keeps serving other clients', async () => {
    const instance = createAppServer();
    await new Promise((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
    const { port } = instance.server.address();
    try {
      const net = await import('node:net');
      // A client frame without the mandatory mask bit makes `ws` emit 'error'
      // on the socket; without a listener this used to kill the whole process.
      await new Promise((resolve) => {
        const socket = net.connect(port, '127.0.0.1', () => {
          socket.write(
            `GET / HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
              'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n'
          );
        });
        socket.once('data', () => socket.write(Buffer.from([0x81, 0x02, 0x68, 0x69])));
        socket.on('close', resolve);
        socket.on('error', resolve);
      });
      await new Promise((resolve) => setTimeout(resolve, 50));

      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(res.status, 200);
      const ws = new WebSocket(`ws://127.0.0.1:${port}`);
      const first = await new Promise((resolve, reject) => {
        ws.once('message', (raw) => resolve(JSON.parse(String(raw))));
        ws.once('error', reject);
      });
      assert.equal(first.type, 'state:sync');
      ws.close();
    } finally {
      await instance.close();
    }
  });

  it('ignores social types that are not own reward rules (no NaN houses)', () => {
    const engine = new GameEngine();
    engine.handleComment({ userId: 'u1', username: 'ayse', text: 'İzmir' });
    for (const type of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      assert.equal(engine.handleSocial({ type, userId: 'u1', username: 'ayse' }), null);
    }
    const izmir = engine.cities.get('35');
    assert.equal(izmir.houses, 0);
    assert.ok(Number.isFinite(engine.stats.totalHouses));
    engine.destroy();
  });
});

describe('v1.3 Admin panel: player list', () => {
  it('lists viewers newest first with their city, filtered by search', () => {
    const engine = new GameEngine();
    engine.handleComment({ userId: 'u1', username: 'ayse_35', text: 'İzmir' });
    engine.handleComment({ userId: 'u2', username: 'mert_34', text: '!katil 34' });
    engine.handleComment({ userId: 'u1', username: 'ayse_35', text: 'Ankara' });

    const all = engine.getPlayers();
    assert.equal(all.total, 2);
    assert.deepEqual(
      all.players.map((p) => [p.username, p.cityCode, p.cityName]),
      [['ayse_35', '06', 'Ankara'], ['mert_34', '34', 'İstanbul']]
    );

    const byName = engine.getPlayers({ search: 'MERT' });
    assert.deepEqual(byName.players.map((p) => p.username), ['mert_34']);
    assert.equal(byName.total, 1);
    const byCity = engine.getPlayers({ search: 'ankara' });
    assert.deepEqual(byCity.players.map((p) => p.username), ['ayse_35']);
    assert.equal(engine.getPlayers({ limit: 1 }).players.length, 1);
    engine.destroy();
  });

  it('GET /api/players and /admin are served', async () => {
    const instance = createAppServer();
    await new Promise((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${instance.server.address().port}`;
    try {
      await fetch(`${base}/api/simulate/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'test_izm', text: 'İzmir' })
      });
      const res = await fetch(`${base}/api/players?search=test_&limit=5`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.ok, true);
      assert.equal(body.total, 1);
      assert.equal(body.players[0].cityName, 'İzmir');

      const admin = await fetch(`${base}/admin`);
      assert.equal(admin.status, 200);
      assert.match(await admin.text(), /Admin/);
    } finally {
      await instance.close();
    }
  });
});

describe('Live viewers are never duplicated', () => {
  it('treats a new TikTok id with a known username as the same viewer', () => {
    const engine = new GameEngine({ autoAdvanceDelayMs: 0 });
    try {
      engine.handleComment({ userId: '7290000000000000001', username: 'cancangfb', nickname: 'Can', text: 'İstanbul' });
      // The same person reaches us with another id (e.g. a gift message).
      engine.handleGift({ userId: '7290000000000000999', username: 'CanCangfb', giftId: 'rose', repeatCount: 2 });
      engine.handleGift({ userId: '7290000000000000999', username: 'cancangfb', giftId: 'rose' });

      const { total, players } = engine.getPlayers();
      assert.equal(total, 1);
      assert.equal(players[0].cityName, 'İstanbul');
      assert.equal(engine.cities.get('34').playersCount, 1);
      assert.equal(engine.cities.get('34').houses, 3);
      assert.equal(engine.getTopBuilders(10).length, 1);

      // A different person is still a different viewer.
      engine.handleComment({ userId: '7290000000000000777', username: 'ok2329', text: 'Adana' });
      assert.equal(engine.getPlayers().total, 2);
    } finally {
      engine.destroy();
    }
  });

  it('cleans up viewers saved twice under different ids', () => {
    const engine = new GameEngine({ autoAdvanceDelayMs: 0 });
    const restored = new GameEngine({ autoAdvanceDelayMs: 0 });
    try {
      engine.handleComment({ userId: 'a-1', username: 'ok2329', text: 'Adana' });
      const saved = engine.exportState();
      saved.players.push({ ...saved.players[0], userId: 'a-2', joinedAt: saved.players[0].joinedAt + 1000 });
      assert.equal(restored.importState(saved), true);
      assert.equal(restored.getPlayers().total, 1);
      assert.equal(restored.getPlayers().players[0].userId, 'a-1');
      assert.equal(restored.cities.get('01').playersCount, 1);
    } finally {
      engine.destroy();
      restored.destroy();
    }
  });
});

describe('Audience log for the admin panel (viewers & comments)', () => {
  it('records entries, every comment, likes and gifts per viewer, joined or not', () => {
    const engine = new GameEngine({ autoAdvanceDelayMs: 0 });
    const chats = [];
    const entries = [];
    engine.on('chat:message', (c) => chats.push(c));
    engine.on('viewer:enter', (e) => entries.push(e));
    try {
      engine.handleViewerEnter({ userId: '1', username: 'yeni_gelen', nickname: 'Yeni', avatarUrl: 'https://p16.example/a.webp' });
      engine.handleComment({ userId: '1', username: 'yeni_gelen', text: 'selam herkese' });
      engine.handleSocial({ type: 'like', userId: '1', username: 'yeni_gelen', count: 12 });
      engine.handleComment({ userId: '2', username: 'trabzonlu', text: 'Trabzon' });
      engine.handleSocial({ type: 'like', userId: '2', username: 'trabzonlu', count: 1 });
      engine.handleGift({ userId: '2', username: 'trabzonlu', giftId: 'doughnut', repeatCount: 2 });

      assert.equal(entries.length, 1);
      assert.equal(entries[0].username, 'yeni_gelen');
      assert.equal(chats.length, 2);
      assert.deepEqual(
        chats.map((c) => [c.username, c.joinResult, c.cityName]),
        [['yeni_gelen', 'none', null], ['trabzonlu', 'joined', 'Trabzon']]
      );
      assert.equal(engine.getRecentComments(10)[0].text, 'Trabzon');

      const all = engine.getViewers();
      assert.deepEqual(all.counts, { all: 2, joined: 1, notJoined: 1, live: 2, test: 0 });
      const newcomer = engine.getViewers({ filter: 'notJoined' }).viewers[0];
      assert.equal(newcomer.username, 'yeni_gelen');
      assert.equal(newcomer.visits, 1);
      assert.equal(newcomer.comments, 1);
      assert.equal(newcomer.lastComment, 'selam herkese');
      assert.equal(newcomer.likes, 12, 'likes without a city are still logged');
      assert.equal(newcomer.houses, 0);
      assert.equal(newcomer.cityName, null);
      assert.equal(newcomer.avatarUrl, 'https://p16.example/a.webp');

      const builder = engine.getViewers({ sort: 'gifts' }).viewers[0];
      assert.equal(builder.username, 'trabzonlu');
      assert.equal(builder.cityName, 'Trabzon');
      assert.equal(builder.gifts, 2);
      assert.ok(builder.coins > 0);
      assert.equal(builder.houses, engine.cities.get('61').houses, 'first-like house + doughnut houses');
      assert.equal(engine.getViewers({ search: 'herkese' }).viewers[0].username, 'yeni_gelen');

      // Kept across rounds and through a restart.
      engine.resetRound();
      const restored = new GameEngine({ autoAdvanceDelayMs: 0 });
      assert.equal(restored.importState(JSON.parse(JSON.stringify(engine.exportState()))), true);
      assert.equal(restored.getViewers().total, 2);
      assert.equal(restored.getViewers({ filter: 'notJoined' }).viewers[0].likes, 12);
      assert.equal(restored.getRecentComments(5).length, 2);
      restored.handleComment({ username: 'trabzonlu', text: 'hadi' });
      assert.equal(restored.getRecentComments(1)[0].id, 3);
      restored.destroy();
    } finally {
      engine.destroy();
    }
  });

  it('serves GET /api/viewers and /api/comments and broadcasts chat:message', async () => {
    const instance = createAppServer();
    try {
      const baseUrl = await listen(instance);
      const ws = new WebSocket(baseUrl.replace('http', 'ws'));
      const chat = new Promise((resolve) => {
        ws.on('message', (raw) => {
          const msg = JSON.parse(String(raw));
          if (msg.type === 'chat:message') resolve(msg.data);
        });
      });
      await new Promise((resolve) => ws.once('open', resolve));
      await postJson(`${baseUrl}/api/simulate/comment`, { username: 'izmirli', text: 'İzmir' });
      const broadcast = await chat;
      assert.equal(broadcast.cityName, 'İzmir');
      ws.close();

      const viewers = await (await fetch(`${baseUrl}/api/viewers?filter=joined`)).json();
      assert.equal(viewers.ok, true);
      assert.equal(viewers.viewers[0].username, 'izmirli');
      assert.equal(viewers.viewers[0].cityName, 'İzmir');
      const comments = await (await fetch(`${baseUrl}/api/comments?limit=5`)).json();
      assert.equal(comments.comments[0].text, 'İzmir');
    } finally {
      await instance.close();
    }
  });
});

describe('Audit fixes: chat matching & round logic', () => {
  it('never reads a plate from a command word without ! or / ("il 1. sırada")', () => {
    assert.equal(matchCityFromComment('şehir 10 numara'), null);
    assert.equal(matchCityFromComment('il 1. sırada'), null);
    assert.equal(matchCityFromComment('katil 34 olsun'), null);
    // City names after a bare command word still work, as do prefixed plates.
    assert.equal(matchCityFromComment('şehir ankara')?.code, '06');
    assert.equal(matchCityFromComment('!şehir 10')?.code, '10');
    assert.equal(matchCityFromComment('/il 1')?.code, '01');
  });

  it('forgets the leader when every city is back at 0 (no fake takeover)', () => {
    const engine = new GameEngine({ autoAdvanceDelayMs: 0 });
    engine.handleComment({ userId: 'i1', username: 'ist_fan', text: 'İstanbul' });
    engine.handleComment({ userId: 'a1', username: 'ank_fan', text: 'Ankara' });
    engine.handleGift({ userId: 'i1', username: 'ist_fan', giftId: 'rose', repeatCount: 3 });
    const storm = engine.handleGift({ userId: 'a1', username: 'ank_fan', giftId: 'storm' });
    assert.equal(storm.sabotageEvent.cityCode, '34');
    assert.equal(engine.getSnapshot().cities['34'].houses, 0);
    const build = engine.handleGift({ userId: 'a1', username: 'ank_fan', giftId: 'rose' });
    assert.equal(build.takeoverEvent, null);
    assert.equal(engine.getSnapshot().leaderCode, '06');
  });

  it('an ignored gift (autoAssignOnGift: false) does not start the round timer', () => {
    const engine = new GameEngine({ autoAssignOnGift: false, roundDurationSec: 300 });
    try {
      assert.equal(engine.handleGift({ userId: 'z', username: 'yabanci', giftId: 'rose' }), null);
      assert.equal(engine.roundTimerRunning, false);
    } finally {
      engine.destroy?.();
    }
  });
});

describe('Audit fixes: TikTokBridge ignores superseded connections', () => {
  // connect() awaits disconnect() before it creates the connection.
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const chat = (text, handle = 'eski_izleyici') => ({ comment: text, user: { uniqueId: handle, userId: '7' } });

  function fakeBridge() {
    const conns = [];
    class FakeConnection extends EventEmitter {
      constructor(username) {
        super();
        this.username = username;
        this.disconnected = false;
        this.ready = new Promise((resolve, reject) => {
          this.resolve = resolve;
          this.reject = reject;
        });
        conns.push(this);
      }
      connect() {
        return this.ready;
      }
      async disconnect() {
        this.disconnected = true;
      }
    }
    return { conns, bridge: new TikTokBridge({ logger: null, ConnectionClass: FakeConnection }) };
  }

  it('a slow earlier connect does not overwrite the newer connection', async () => {
    const { conns, bridge } = fakeBridge();
    const first = bridge.connect('ilk_yayinci');
    await tick();
    const second = bridge.connect('ikinci_yayinci');
    await tick();
    conns[1].resolve({ roomId: '2' });
    await second;
    conns[0].resolve({ roomId: '1' });
    await assert.rejects(first);
    assert.equal(bridge.getStatus().state, 'connected');
    assert.equal(bridge.getStatus().username, 'ikinci_yayinci');
    assert.equal(bridge.getStatus().roomId, '2');
    assert.equal(conns[0].disconnected, true);
  });

  it('events and errors from a disconnected connection are dropped', async () => {
    const { conns, bridge } = fakeBridge();
    const comments = [];
    bridge.on('comment', (c) => comments.push(c));
    const pending = bridge.connect('yayinci');
    await tick();
    conns[0].resolve({ roomId: '1' });
    await pending;
    conns[0].emit('chat', chat('İzmir'));
    assert.equal(comments.length, 1);

    await bridge.disconnect();
    conns[0].emit('chat', chat('Ankara'));
    conns[0].emit('error', new Error('eski bağlantı hatası'));
    conns[0].emit('streamEnd');
    assert.equal(comments.length, 1);
    assert.equal(bridge.getStatus().state, 'disconnected');
  });
});

describe('Audit fixes: hardening', () => {
  it('GET /api/viewers?sort= ignores Object.prototype names instead of throwing', () => {
    const engine = new GameEngine({});
    engine.handleComment({ userId: 'a', username: 'ali', text: '34' });
    engine.handleComment({ userId: 'b', username: 'veli', text: '06' });
    for (const sort of ['hasOwnProperty', 'valueOf', 'toString', 'constructor', '__proto__']) {
      assert.equal(engine.getViewers({ sort }).total, 2, sort);
    }
    assert.deepEqual(
      engine.getViewers({ sort: 'name' }).viewers.map((v) => v.username),
      ['ali', 'veli']
    );
  });

  it('signals a save for gifts queued between rounds and for likes that build nothing', () => {
    const engine = new GameEngine({ autoAdvanceDelayMs: 60_000 });
    try {
      const changes = [];
      engine.on('state:changed', () => changes.push('changed'));
      engine.on('viewer:activity', (e) => changes.push(e));
      engine.handleComment({ userId: 'u1', username: 'trabzonlu', text: 'Trabzon' });
      engine.handleGift({ userId: 'u1', username: 'trabzonlu', giftId: 'rose' });
      engine.finishRound();
      changes.length = 0;
      assert.equal(engine.handleGift({ userId: 'u1', username: 'trabzonlu', giftId: 'doughnut' }).queued, true);
      assert.equal(changes.length, 1, 'queued gift must be saved');

      // A like from a viewer without a city is only logged, but still saved.
      changes.length = 0;
      engine.handleSocial({ type: 'like', userId: 'x', username: 'sehirsiz', count: 5 });
      assert.equal(changes.length, 1, 'audience log change must be saved');
      assert.equal(changes[0].username, 'sehirsiz');
      assert.equal(changes[0].type, 'like');
    } finally {
      engine.destroy();
    }
  });
});

describe('Audit fixes: viewer identity', () => {
  it('treats Istanbul_34 and istanbul_34 as one viewer (tr-TR I → ı)', () => {
    const engine = new GameEngine({});
    engine.handleComment({ username: 'Istanbul_34', text: '34' });
    engine.handleComment({ username: 'istanbul_34', text: '35' });
    assert.equal(engine.getViewers({}).total, 1);
    assert.equal(engine.getPlayers().total, 1);
    assert.equal(engine.getPlayers().players[0].cityCode, '35');
  });

  it('a viewer merged under a new id counts once for team fire', () => {
    const engine = new GameEngine({});
    engine.handleComment({ username: 'ali', text: 'Trabzon' });
    engine.handleComment({ userId: '2', username: 'veli', text: 'Trabzon' });
    engine.handleGift({ username: 'ali', giftId: 'rose' });
    engine.handleGift({ userId: '2', username: 'veli', giftId: 'rose' });
    // Same "ali", now with a TikTok id: merged, still two real builders.
    const res = engine.handleGift({ userId: '1', username: 'ali', giftId: 'rose' });
    assert.equal(res.buildEvent.teamFireActive, false);
    assert.equal(engine.getPlayers().total, 2);
  });

  it('a handle made only of @ is not logged as an empty viewer', () => {
    const engine = new GameEngine({});
    engine.handleComment({ username: '@@@', text: 'merhaba' });
    assert.equal(engine.getViewers({}).total, 0);
  });
});

describe('Audit fixes: restore', () => {
  it('a state saved between rounds restores with the gifts replayed and the timer paused', () => {
    const engine = new GameEngine({ roundDurationSec: 300, autoAdvanceDelayMs: 60_000 });
    const restored = new GameEngine({ roundDurationSec: 300, autoAdvanceDelayMs: 60_000 });
    try {
      engine.handleComment({ userId: 'u1', username: 'trabzonlu', text: 'Trabzon' });
      engine.handleGift({ userId: 'u1', username: 'trabzonlu', giftId: 'rose' });
      engine.finishRound();
      engine.handleGift({ userId: 'u1', username: 'trabzonlu', giftId: 'doughnut' });
      assert.equal(restored.importState(JSON.parse(JSON.stringify(engine.exportState()))), true);
      assert.equal(restored.getSnapshot().cities['61'].houses, 10);
      assert.equal(restored.roundTimerRunning, false);
    } finally {
      engine.destroy();
      restored.destroy();
    }
  });
});

describe('Audit fixes: gift names', () => {
  it('matches Turkish gift names in any case (FIRTINA, Fırtına)', () => {
    assert.equal(resolveGift({ giftName: 'FIRTINA' }).id, 'storm');
    assert.equal(resolveGift({ giftName: 'fırtına' }).id, 'storm');
    assert.equal(resolveGift({ giftId: 'TİKTOK' }).id, resolveGift({ giftName: 'TikTok' }).id);
  });
});

describe('Audit fixes: untested REST / WS paths', () => {
  class FakeConnection extends EventEmitter {
    async connect() {
      return { roomId: '42' };
    }
    async disconnect() {}
  }
  const instance = createAppServer({
    engine: new GameEngine({ maxViewers: 3, autoAdvanceDelayMs: 0 }),
    tiktok: new TikTokBridge({ logger: null, ConnectionClass: FakeConnection })
  });
  let baseUrl;
  const post = (p, body = {}) =>
    fetch(baseUrl + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  after(async () => {
    await instance.close();
  });

  it('enter, timer, tiktok connect/disconnect, viewer filters and eviction', async () => {
    await new Promise((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${instance.server.address().port}`;

    // POST /api/simulate/enter → WS viewer:enter
    const ws = new WebSocket(baseUrl.replace('http', 'ws'));
    const frames = [];
    await new Promise((resolve, reject) => {
      ws.once('error', reject);
      ws.on('message', (raw) => {
        frames.push(JSON.parse(String(raw)));
        resolve();
      });
    });
    const enter = await (await post('/api/simulate/enter', { username: 'canli_ali', nickname: 'Ali' })).json();
    assert.equal(enter.ok, true);
    assert.equal(enter.event.username, 'canli_ali');
    assert.equal((await post('/api/simulate/enter', {})).status, 400);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(frames.some((f) => f.type === 'viewer:enter' && f.data.username === 'canli_ali'));

    // A like without a city is only logged, but reaches the admin over WS.
    await post('/api/simulate/social', { username: 'canli_ali', type: 'like', count: 3 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(frames.some((f) => f.type === 'viewer:activity' && f.data.username === 'canli_ali'));
    ws.close();

    // getViewers live / test filters
    await post('/api/simulate/comment', { username: 'test_ist', text: '34' });
    const viewers = await (await fetch(`${baseUrl}/api/viewers?filter=test`)).json();
    assert.deepEqual(viewers.viewers.map((v) => v.username), ['test_ist']);
    assert.equal(viewers.counts.live, 1);
    assert.equal(viewers.counts.test, 1);
    const live = await (await fetch(`${baseUrl}/api/viewers?filter=live&sort=valueOf`)).json();
    assert.deepEqual(live.viewers.map((v) => v.username), ['canli_ali']);

    // maxViewers (3): the oldest activity is evicted
    await post('/api/simulate/enter', { username: 'ucuncu' });
    await post('/api/simulate/enter', { username: 'dorduncu' });
    const all = await (await fetch(`${baseUrl}/api/viewers`)).json();
    assert.equal(all.total, 3);
    assert.ok(!all.viewers.some((v) => v.username === 'canli_ali'));

    // POST /api/game/timer
    const timer = await (await post('/api/game/timer', { durationSec: 120, running: false })).json();
    assert.equal(timer.ok, true);
    assert.equal(timer.timer.durationSec, 120);
    assert.equal(timer.timer.running, false);
    assert.equal(timer.timer.autoRestart, false);
    const auto = await (await post('/api/game/timer', { autoRestart: true })).json();
    assert.equal(auto.timer.autoRestart, true);
    assert.equal(auto.timer.durationSec, 120);
    assert.equal((await (await fetch(`${baseUrl}/api/state`)).json()).timer.autoRestart, true);

    // POST /api/tiktok/connect / disconnect
    assert.equal((await post('/api/tiktok/connect', {})).status, 400);
    const conn = await (await post('/api/tiktok/connect', { username: '@yayinci' })).json();
    assert.equal(conn.tiktok.state, 'connected');
    assert.equal(conn.tiktok.roomId, '42');
    const disc = await (await post('/api/tiktok/disconnect')).json();
    assert.equal(disc.tiktok.state, 'disconnected');

    // POST /api/game/reset carries publicUrl like state:sync
    const reset = await (await post('/api/game/reset')).json();
    assert.ok('publicUrl' in reset.state);
  });
});

describe('Audit test gaps: aliased viewers, persistence, demo bot', () => {
  it('handleSocial: a known viewer arriving under a new TikTok id is one person', () => {
    const engine = new GameEngine({});
    engine.handleComment({ username: 'ali', text: 'İstanbul' }); // no id yet
    // Like with an id: same viewer, first like of the round builds +1.
    const first = engine.handleSocial({ type: 'like', userId: '99', username: 'ali', count: 1 });
    assert.equal(first.housesAdded, 1);
    assert.equal(engine.getPlayers().total, 1);
    // Same person again (id or name only): no second "first like".
    assert.equal(engine.handleSocial({ type: 'like', userId: '99', username: 'ali', count: 1 })?.housesAdded ?? 0, 0);
    assert.equal(engine.handleSocial({ type: 'like', username: 'ali', count: 1 })?.housesAdded ?? 0, 0);
    // Follow cap (1×/round) is shared across a third id and the bare name.
    assert.equal(engine.handleSocial({ type: 'follow', userId: 'abc', username: 'ali' }).housesAdded, 1);
    assert.equal(engine.handleSocial({ type: 'follow', username: 'ali' }), null);
    assert.equal(engine.getPlayers().total, 1);
    assert.equal(engine.getSnapshot().cities['34'].houses, 2);
    assert.equal(engine.getViewers({}).viewers[0].likes, 3);
  });

  it('a restart keeps social limits, the first-like flag, shields and team fire', () => {
    const engine = new GameEngine({ autoAdvanceDelayMs: 0 });
    const restored = new GameEngine({ autoAdvanceDelayMs: 0 });
    try {
      for (const [id, name] of [['1', 'emir'], ['2', 'selin'], ['3', 'kaan']]) {
        engine.handleComment({ userId: id, username: name, text: 'İstanbul' });
        engine.handleGift({ userId: id, username: name, giftId: 'rose' });
      }
      engine.handleGift({ userId: '1', username: 'emir', giftId: 'shield' });
      engine.handleSocial({ type: 'follow', userId: '1', username: 'emir' });
      engine.handleSocial({ type: 'like', userId: '2', username: 'selin', count: 40 });
      const before = engine.getSnapshot().cities['34'];
      assert.equal(before.shieldActive, true);
      assert.equal(before.teamFireActive, true);

      assert.equal(restored.importState(JSON.parse(JSON.stringify(engine.exportState()))), true);
      const after = restored.getSnapshot().cities['34'];
      assert.equal(after.shieldActive, true);
      assert.equal(after.teamFireActive, true);
      assert.equal(after.houses, before.houses);
      // Follow already used this round; selin's first like already paid out.
      assert.equal(restored.handleSocial({ type: 'follow', userId: '1', username: 'emir' }), null);
      const like = restored.handleSocial({ type: 'like', userId: '2', username: 'selin', count: 60 });
      assert.equal(like.housesAdded, 1, '40 + 60 likes = 1 house, no second first-like house');
      // The restored shield still blocks a meteor.
      restored.handleComment({ userId: '9', username: 'rakip', text: 'Ankara' });
      restored.handleGift({ userId: '9', username: 'rakip', giftId: 'rose' });
      const meteor = restored.handleGift({ userId: '9', username: 'rakip', giftId: 'meteor', cityCode: '34' });
      assert.equal(meteor.sabotageEvent.blocked, true);
    } finally {
      engine.destroy();
      restored.destroy();
    }
  });

  it('DemoSimulator: every bot comment joins a city and every bot gift exists', () => {
    for (const text of FEATURED_CITY_COMMENTS) {
      assert.ok(matchCityFromComment(text), `bot comment "${text}" matches no city`);
    }
    for (const { giftId } of WEIGHTED_GIFTS) {
      assert.equal(resolveGift({ giftId }).id, giftId, `bot gift "${giftId}" is not in the catalog`);
    }
  });

  it('DemoSimulator: start/stop, speeds, and a long chaos run stays within limits', () => {
    const engine = new GameEngine({ autoAdvanceDelayMs: 0 });
    const sim = new DemoSimulator(engine);
    const statuses = [];
    sim.on('status', (s) => statuses.push(s));
    try {
      const started = sim.setConfig({ enabled: true, speed: 'chaos' });
      assert.deepEqual(started, { enabled: true, speed: 'chaos', intervalMs: 240 });
      assert.ok(engine.getPlayers().total >= 4, 'start seeds a first wave of viewers');
      assert.equal(sim.setConfig({ speed: 'turbo' }).speed, 'chaos', 'unknown speed is ignored');

      for (let i = 0; i < 1500; i += 1) sim.tick();
      const players = engine.getPlayers({ limit: 1000 });
      assert.ok(players.total <= MAX_SIM_VIEWERS, `at most ${MAX_SIM_VIEWERS} bot viewers`);
      assert.equal(players.total, sim.joinedUsers.size, 'every bot viewer joined a city');
      assert.ok(players.players.every((p) => /^\d{2}$/.test(p.cityCode)));
      assert.ok(engine.getSnapshot().stats.totalHouses > 0, 'bot gifts built houses');

      sim.stop();
      sim.stop();
      assert.equal(sim.timer, null);
      assert.deepEqual(statuses.map((s) => s.enabled), [true, true, false], 'stop emits once');
    } finally {
      sim.stop();
      engine.destroy();
    }
  });
});

describe('Newcomer onboarding: game questions and "şehrini yaz" call-outs', () => {
  it('isGameQuestion: spots "how do I play" comments, ignores normal chat', () => {
    const questions = [
      'Nasıl oynanıyor?', 'nasıl oynanır', 'NE YAPIYORUZ', 'ne yapmam lazım', 'şehir nasıl seçilir?',
      'nasıl katılıyoruz', 'bu oyun ne ya', 'bu ne', 'kuralları anlamadım', 'oyun nasıl',
      'hediye ne işe yarıyor?', 'takıma nasıl katılırım', 'ev nasıl kurulur', 'beğenince ne oluyor?', 'kurallar ne'
    ];
    const chat = [
      'İzmir', '34', '!katil 34', 'nasılsın', 'ne güzel oyun', 'oyun çok güzel', 'bunu çok isterim',
      'şehrim kazanacak!', 'ne haber', 'kim kazanır?', 'bu ne güzel', '34 yaşındayım', 'Ankara hadi',
      'harika yayın', 'ne zaman bitiyor', 'oyun güzel mi?', 'nasıl gidiyor', '', null, 'x'.repeat(200) + ' nasıl oynanır'
    ];
    assert.deepEqual(questions.filter((t) => !isGameQuestion(t)), [], 'missed questions');
    assert.deepEqual(chat.filter((t) => isGameQuestion(t)), [], 'normal chat taken for a question');
  });

  it('chat:message says whether it is a question and which city the viewer plays for', () => {
    const engine = new GameEngine({});
    const messages = [];
    engine.on('chat:message', (m) => messages.push(m));
    engine.handleComment({ username: 'yeni', text: 'nasıl oynanıyor?' });
    engine.handleComment({ username: 'ali', text: 'İzmir' });
    engine.handleComment({ username: 'ali', text: 'ne yapıyoruz şimdi' });
    assert.deepEqual(
      messages.map((m) => [m.username, m.isQuestion, m.playerCityName]),
      [['yeni', true, null], ['ali', false, 'İzmir'], ['ali', true, 'İzmir']]
    );
    assert.equal(engine.getRecentComments()[0].isQuestion, true, '/api/comments carries it too');
  });

  it('nextCityCallout: viewers without a city after 60 s, max 3, twice per round, active only', () => {
    const engine = new GameEngine({ autoAdvanceDelayMs: 60_000 });
    try {
      const events = [];
      engine.on('viewer:callout', (e) => events.push(e));
      const t0 = Date.now();
      for (const name of ['zeynep', 'mert', 'ece', 'can']) engine.handleViewerEnter({ username: name });
      engine.handleComment({ username: 'ali', text: 'İzmir' }); // has a city: never called out
      assert.equal(engine.nextCityCallout(t0 + 30_000), null, 'not before 60 s');

      const first = engine.nextCityCallout(t0 + 61_000);
      assert.equal(first.viewers.length, 3, 'at most 3 names');
      assert.ok(!first.viewers.some((v) => v.username === 'ali'));
      const second = engine.nextCityCallout(t0 + 62_000);
      const third = engine.nextCityCallout(t0 + 63_000);
      const counts = {};
      for (const e of [first, second, third].filter(Boolean)) for (const v of e.viewers) counts[v.username] = (counts[v.username] || 0) + 1;
      assert.ok(Object.values(counts).every((n) => n <= 2), 'each name at most twice per round');
      assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 8, '4 viewers × 2');
      assert.ok(second.viewers.some((v) => !first.viewers.some((f) => f.username === v.username)), 'the 4th viewer is named in the 2nd call-out (fair rotation)');
      assert.equal(engine.nextCityCallout(t0 + 64_000), null, 'everyone called out twice');
      assert.equal(events.length, 3, 'emits viewer:callout');

      // Joining a city removes the viewer; long-inactive viewers are skipped.
      engine.resetRound();
      engine.handleComment({ username: 'zeynep', text: 'Ankara' });
      const fresh = engine.nextCityCallout(t0 + 65_000);
      assert.ok(!fresh.viewers.some((v) => v.username === 'zeynep'), 'zeynep joined Ankara');
      assert.equal(engine.nextCityCallout(t0 + 10 * 60_000), null, 'nobody active in the last 5 min');

      // Persisted: a restart does not call the same viewers out again.
      const restored = new GameEngine({});
      restored.importState(JSON.parse(JSON.stringify(engine.exportState())));
      assert.deepEqual(Object.fromEntries(restored.calloutCounts), Object.fromEntries(engine.calloutCounts));
      restored.destroy();

      engine.finishRound();
      assert.equal(engine.nextCityCallout(t0 + 66_000), null, 'no call-outs on the champion screen');
    } finally {
      engine.destroy();
    }
  });

  it('the server sends viewer:callout to every screen on a timer', async () => {
    const instance = createAppServer({ calloutIntervalMs: 60, engine: new GameEngine({ calloutMinAgeMs: 0 }) });
    try {
      await new Promise((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
      const base = `http://127.0.0.1:${instance.server.address().port}`;
      const ws = new WebSocket(base.replace('http', 'ws'));
      const frames = [];
      ws.on('message', (raw) => frames.push(JSON.parse(String(raw))));
      await new Promise((resolve, reject) => {
        ws.once('open', resolve);
        ws.once('error', reject);
      });
      await fetch(`${base}/api/simulate/enter`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'sehirsiz_selin', nickname: 'Selin' })
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
      const callout = frames.find((f) => f.type === 'viewer:callout');
      assert.ok(callout, 'viewer:callout broadcast');
      assert.deepEqual(callout.data.viewers, [{ username: 'sehirsiz_selin', nickname: 'Selin' }]);
      ws.close();
    } finally {
      await instance.close();
    }
  });
});
