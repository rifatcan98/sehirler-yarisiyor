import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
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
import { TikTokBridge } from '../server/tiktok-bridge.js';
import { createAppServer } from '../server/index.js';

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
});
