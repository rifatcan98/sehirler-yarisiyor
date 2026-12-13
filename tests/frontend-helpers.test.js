import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TURKEY_CITIES } from '../server/cities-data.js';
// Browser module: importing it only defines functions (no DOM access at load).
import { withDative } from '../public/js/hud-controller.js';

describe('withDative(): Turkish dative suffix for city names (public/js/hud-controller.js)', () => {
  it('follows vowel harmony and adds the buffer "y" after a vowel', () => {
    const cases = {
      İstanbul: "İstanbul'a",
      İzmir: "İzmir'e",
      Ankara: "Ankara'ya",
      Rize: "Rize'ye",
      Iğdır: "Iğdır'a",
      Gümüşhane: "Gümüşhane'ye",
      Muğla: "Muğla'ya",
      Şanlıurfa: "Şanlıurfa'ya",
      Diyarbakır: "Diyarbakır'a",
      Çorum: "Çorum'a",
      Ordu: "Ordu'ya",
      Düzce: "Düzce'ye",
      Kırklareli: "Kırklareli'ye",
      Van: "Van'a",
      Muş: "Muş'a",
      Bitlis: "Bitlis'e",
      Ünye: "Ünye'ye",
      Hakkari: "Hakkari'ye",
      Hakkâri: "Hakkâri'ye",
      Elazığ: "Elazığ'a",
      Kütahya: "Kütahya'ya",
      // No province ends on ü; districts cover the front-rounded vowel.
      Göynük: "Göynük'e",
      Ürgüp: "Ürgüp'e"
    };
    for (const [name, expected] of Object.entries(cases)) {
      assert.equal(withDative(name), expected, name);
    }
  });

  it("gives every one of the 81 provinces a valid suffix ('a, 'e, 'ya, 'ye)", () => {
    for (const city of TURKEY_CITIES) {
      const result = withDative(city.name);
      assert.ok(result.startsWith(`${city.name}'`), city.name);
      assert.match(result.slice(city.name.length), /^'(y?[ae])$/, city.name);
      const endsWithVowel = /[aıoueiöüâîû]$/i.test(city.name.toLocaleLowerCase('tr-TR'));
      assert.equal(result.includes("'y"), endsWithVowel, `${city.name}: buffer y only after a vowel`);
    }
  });

  it('handles empty and padded input', () => {
    assert.equal(withDative(''), '');
    assert.equal(withDative(null), '');
    assert.equal(withDative('  İzmir '), "İzmir'e");
  });
});

// ---------------------------------------------------------------------------
// Newcomer onboarding (public/js/onboarding.js)
// ---------------------------------------------------------------------------
import {
  HOW_TO_STEPS,
  HOW_TO_TIPS,
  TOAST_KINDS,
  WelcomeQueue,
  displayName,
  formatCallout,
  formatQuestionAnswer,
  formatWelcome,
  isBoardEmpty
} from '../public/js/onboarding.js';
import { GIFT_CATALOG } from '../server/gift-catalog.js';
import {
  DEFAULT_SOCIAL_REWARDS,
  GOLDEN_MINUTE_THRESHOLD_SEC,
  TEAM_FIRE_MIN_PLAYERS,
  TEAM_FIRE_MULTIPLIER,
  TEAM_FIRE_WINDOW_MS
} from '../server/game-engine.js';
import { matchCityFromComment } from '../server/cities-data.js';

describe('Onboarding: welcome toast batching (WelcomeQueue, formatWelcome)', () => {
  const timing = { welcomeMinIntervalMs: 8000, welcomeRepeatAfterMs: 600000, welcomeMaxPending: 3 };

  it('greets one newcomer, or a returning viewer with their city', () => {
    assert.deepEqual(formatWelcome({ viewers: [{ username: 'ali_34', nickname: 'Ali' }] }), {
      title: 'Hoş geldin Ali!',
      text: '👉 Şehrini yorumlara yaz, takımına katıl'
    });
    assert.deepEqual(formatWelcome({ viewers: [{ username: 'ece', nickname: '', city: 'İzmir' }] }), {
      title: 'Tekrar hoş geldin @ece!',
      text: 'İzmir takımı seni bekliyor 💪'
    });
    assert.equal(formatWelcome({ viewers: [] }), null);
    assert.equal(formatWelcome(null), null);
  });

  it('batches viewers who enter together: two names, then "ve N kişi daha"', () => {
    const q = new WelcomeQueue(timing);
    for (const u of ['ali', 'ece', 'mert']) q.add({ username: u, nickname: u.toUpperCase() }, 1000);
    q.add({ username: 'zeynep' }, 1000); // over welcomeMaxPending → counted
    const batch = q.next(2000);
    assert.equal(batch.viewers.length, 3);
    assert.equal(batch.extra, 1);
    assert.deepEqual(formatWelcome(batch), {
      title: 'Hoş geldiniz ALI, ECE ve 2 kişi daha!',
      text: '👉 Şehrinizi yorumlara yazın, takımınıza katılın'
    });
  });

  it('shows at most one toast per interval and never greets the same viewer twice in a row', () => {
    const q = new WelcomeQueue(timing);
    assert.equal(q.add({ username: 'Ali' }, 0), true);
    assert.equal(q.add({ username: 'ali' }, 10), false, 'same handle (any case) already waiting');
    assert.ok(q.next(100));
    assert.equal(q.add({ username: 'ALI' }, 5000), false, 'greeted a moment ago');
    q.add({ username: 'ece' }, 5000);
    assert.equal(q.next(5000), null, 'too soon after the last toast');
    assert.equal(q.next(8100).viewers[0].username, 'ece');
    assert.equal(q.add({ username: 'ali' }, 700000), true, 'greeted again after 10 minutes');
    assert.equal(q.add({ username: '' }, 700000), false, 'no name, no toast');
  });

  it('shows nicknames, cuts long ones without breaking emoji', () => {
    assert.equal(displayName({ username: 'ali_34', nickname: 'Ali' }), 'Ali');
    assert.equal(displayName({ username: 'ali_34', nickname: 'ali_34' }), '@ali_34');
    assert.equal(displayName({ username: 'x', nickname: '🔥'.repeat(30) }), `${'🔥'.repeat(19)}…`);
  });

  it('knows when the board is empty (rules card stays on until the first house)', () => {
    assert.equal(isBoardEmpty({ topCities: [] }), true);
    assert.equal(isBoardEmpty({ topCities: [{ code: '34', houses: 0 }] }), true);
    assert.equal(isBoardEmpty({ topCities: [{ code: '34', houses: 3 }] }), false);
  });
});

describe('Onboarding: the rules on screen match the game', () => {
  const gift = (id) => GIFT_CATALOG.find((g) => g.id === id);
  const all = [...HOW_TO_STEPS.flatMap((s) => [s.title, s.text, s.short]), ...HOW_TO_TIPS].join('\n');

  it('the example comments really join a city', () => {
    assert.equal(matchCityFromComment('İzmir')?.code, '35');
    assert.equal(matchCityFromComment('34')?.code, '34');
    assert.match(HOW_TO_STEPS[0].text, /İzmir, 34/);
  });

  it('gift values, likes, follows and shares are the real rewards', () => {
    for (const [id, emoji] of [['rose', '🌹'], ['doughnut', '🍩'], ['galaxy', '🌌'], ['lion', '🦁']]) {
      assert.ok(all.includes(`${emoji}`) && all.includes(`+${gift(id).houses}`), `${id} +${gift(id).houses}`);
    }
    assert.match(all, new RegExp(`🌹 Gül \\+${gift('rose').houses} · 🍩 Donut \\+${gift('doughnut').houses} · 🌌 Galaksi \\+${gift('galaxy').houses} · 🦁 Aslan \\+${gift('lion').houses}`));
    const { like, follow, share } = DEFAULT_SOCIAL_REWARDS;
    assert.match(all, new RegExp(`ilk beğenin \\+${like.firstLikeHouses} ev, şehirde her ${like.likesPerHouse} beğeni \\+1 ev`));
    assert.match(all, new RegExp(`Takip et \\+${follow.houses} ev · 🔁 Paylaş \\+${share.houses} ev`));
  });

  it('sabotage, shield, golden minute and team fire numbers match the engine', () => {
    assert.match(all, new RegExp(`Fırtına -${gift('storm').houses}, ☄️ Meteor -${gift('meteor').houses} ev`));
    assert.match(all, new RegExp(`Kalkan ${gift('shield').shieldSeconds} sn`));
    assert.match(all, new RegExp(`Son ${GOLDEN_MINUTE_THRESHOLD_SEC} saniye 2x Altın Dakika`));
    assert.match(
      all,
      new RegExp(`${TEAM_FIRE_WINDOW_MS / 1000} sn içinde ${TEAM_FIRE_MIN_PLAYERS} kişi aynı şehre hediye atarsa ${TEAM_FIRE_MULTIPLIER}x`)
    );
  });
});

describe('Onboarding: answers to game questions and "şehrini yaz" call-outs', () => {
  it('answers a question by name, without quoting the comment; uses the team when known', () => {
    assert.deepEqual(formatQuestionAnswer({ username: 'zeynep_06', nickname: 'Zeynep' }), {
      title: 'Zeynep, şöyle oynanır:',
      text: '1️⃣ Yoruma şehrini yaz (İzmir, 34) · 2️⃣ Beğen · 3️⃣ Hediye gönder = ev'
    });
    assert.deepEqual(formatQuestionAnswer({ username: 'ali', city: 'Ankara' }), {
      title: '@ali, Ankara takımındasın!',
      text: "❤️ Beğen ve 🎁 hediye gönder: Ankara'ya ev kurulur"
    });
    assert.match(formatQuestionAnswer({ username: 'x', city: 'İzmir' }).text, /İzmir'e ev kurulur/, 'vowel harmony');
    assert.equal(formatQuestionAnswer({ username: '' }), null);
  });

  it('calls out up to three viewers without a city', () => {
    assert.deepEqual(formatCallout([{ username: 'mert', nickname: 'Mert' }]), {
      title: 'Mert, şehrini yaz!',
      text: '👉 Yoruma şehrini yaz (İzmir, 34), takımına katıl'
    });
    const many = formatCallout(['a', 'b', 'c', 'd'].map((u) => ({ username: u })));
    assert.equal(many.title, '@a, @b, @c: şehrinizi yazın!');
    assert.equal(formatCallout([]), null);
    assert.equal(formatCallout(null), null);
  });

  it('a question is answered before welcomes, welcomes before call-outs', () => {
    const order = Object.entries(TOAST_KINDS).sort((a, b) => a[1].priority - b[1].priority).map(([k]) => k);
    assert.deepEqual(order, ['question', 'welcome', 'callout']);
  });
});
