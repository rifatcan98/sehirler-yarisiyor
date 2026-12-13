/**
 * Automated screen tests (`npm run test:ui`): open every broadcast layout and
 * the admin panel in a real headless Chromium and check what `npm test`
 * cannot see: console errors, elements that should be hidden but show,
 * overlays outside the stage (cropped in OBS / on the phone), banners on top
 * of each other, rows that wrap and admin scenarios that crash.
 *
 * Browser: `playwright-core` (devDependency, pure JS). Install Chromium once
 * with `npx playwright-core install chromium`, or point `CHROMIUM_PATH` at an
 * existing Chromium. Without a browser the tests are skipped locally; CI sets
 * `UI_TESTS_REQUIRED=1`, so there a missing browser is a failure.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../../server/index.js';
import { GameEngine } from '../../server/game-engine.js';

const REQUIRED = process.env.UI_TESTS_REQUIRED === '1';

/**
 * Classes in the markup that have no CSS rule on purpose. Any other class
 * without a rule is reported: that is how a renamed selector (CSS
 * `.gift-chip-compact` vs HTML `.gift-chip`) leaves a component unstyled.
 * A new JS-only hook class goes on this list.
 */
const CLASSES_WITHOUT_CSS = new Set([
  'brand-emblem', // header SVG, sized by its attributes
  'building-silhouette', // map marker SVG group (map-renderer.js)
  'join-cta-badge', // styled through .join-cta-pill
  'gift-item--sabotage', // gift legend modifiers, kept for hooks
  'gift-item--shield',
  'gift-item--social',
  'quick-social-btn', // streamer-panel.js hook
  'leaderboard-empty', // hud-controller.js hook, styled as .empty-state
  'pill', // admin: generic marker next to real styles
  'gifts--social', // admin.js hook
  'vw-table-card', // admin: layout wrapper
  'vw-detail' // admin-viewers.js hook (#vw-detail is styled)
]);

/** Classes used in the page that no stylesheet mentions (minus the list above). */
function classesWithoutCss(page) {
  return page.evaluate((allowed) => {
    const known = new Set();
    const walk = (rules) => {
      for (const rule of rules) {
        if (rule.selectorText) for (const m of rule.selectorText.matchAll(/\.([A-Za-z0-9_-]+)/g)) known.add(m[1]);
        if (rule.cssRules) walk(rule.cssRules);
      }
    };
    for (const sheet of document.styleSheets) {
      try {
        walk(sheet.cssRules);
      } catch {
        // cross-origin sheet: not ours
      }
    }
    const missing = new Set();
    for (const el of document.querySelectorAll('[class]')) {
      for (const c of el.classList) if (!known.has(c) && !allowed.includes(c)) missing.add(c);
    }
    return [...missing].sort();
  }, [...CLASSES_WITHOUT_CSS]);
}
const NO_BROWSER = 'Tarayıcı bulunamadı: "npx playwright-core install chromium" çalıştırın (ya da CHROMIUM_PATH verin).';

let chromium = null;
try {
  ({ chromium } = await import('playwright-core'));
} catch (err) {
  if (REQUIRED) throw err;
}

async function launchBrowser() {
  if (!chromium) return null;
  try {
    return await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  } catch (err) {
    if (REQUIRED) throw err;
    return null;
  }
}

async function startServer(options = {}) {
  const instance = createAppServer(options);
  await new Promise((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${instance.server.address().port}`;
  const post = async (url, body = {}) => {
    const res = await fetch(base + url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    return res.json();
  };
  return { instance, base, post };
}

/**
 * A page whose console errors, page errors and `[ws] ... işlenirken hata`
 * lines are collected. External requests (web fonts) are answered empty, so
 * the test runs offline and the same everywhere.
 */
async function openPage(browser, base, path, { viewport, mobile = false, userAgent } = {}) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, ...(userAgent ? { userAgent } : {}) });
  await context.route(
    (url) => !url.href.startsWith(base),
    (route) => route.fulfill({ status: 200, body: '' })
  );
  const page = await context.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' || /işlenirken hata/.test(msg.text())) errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  await page.goto(base + path);
  await page.waitForSelector('.province-path');
  await page.waitForTimeout(400);
  return { page, errors, close: () => context.close() };
}

/** Everything the screen checks need, measured inside the page. */
function inspect(page) {
  return page.evaluate(() => {
    const visible = (el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0 && r.width > 0 && r.height > 0;
    };
    const label = (el) => el.id || `${el.tagName.toLowerCase()}.${String(el.className).trim().split(/\s+/).join('.')}`;
    const app = document.getElementById('app');
    const stage = app.getBoundingClientRect();
    const view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    const box = {
      left: Math.max(stage.left, view.left),
      top: Math.max(stage.top, view.top),
      right: Math.min(stage.right, view.right),
      bottom: Math.min(stage.bottom, view.bottom)
    };
    const overlays = [
      '.broadcast-header',
      '.podium-card',
      '.gift-strip-compact',
      '.gift-chip',
      '.ticker-bar-compact',
      '.takeover-banner.is-visible',
      '.close-race-banner',
      '.howto-card',
      '.champion-card',
      '.welcome-toast.is-visible',
      '.rules-card.is-visible'
    ];
    const outside = [];
    for (const sel of overlays) {
      for (const el of document.querySelectorAll(sel)) {
        if (!visible(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.left < box.left - 1 || r.top < box.top - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1) {
          outside.push(`${label(el)} [${Math.round(r.left)},${Math.round(r.top)} → ${Math.round(r.right)},${Math.round(r.bottom)}]`);
        }
      }
    }
    const wrappedGiftRows = [...document.querySelectorAll('.gift-item')]
      .filter(visible)
      .filter((item) => {
        const tops = [...item.children].map((c) => c.getBoundingClientRect().top);
        return Math.max(...tops) - Math.min(...tops) > 12;
      })
      .map((item) => item.dataset.giftId);
    const overflowingChips = [...document.querySelectorAll('.gift-chip')]
      .filter(visible)
      .filter((chip) => chip.scrollWidth > chip.clientWidth + 1)
      .map((chip) => chip.textContent.trim());
    return {
      stage: app.dataset.stage || null,
      stageTall: app.dataset.stageTall === '1',
      provinces: document.querySelectorAll('.province-path').length,
      hiddenButShown: [...document.querySelectorAll('[hidden]')]
        .filter((el) => getComputedStyle(el).display !== 'none')
        .map(label),
      outside,
      wrappedGiftRows,
      overflowingChips,
      howtoVisible: [...document.querySelectorAll('.howto-card')].some(visible),
      phoneLive: document.body.dataset.phoneLive === '1'
    };
  });
}

const LAYOUTS = [
  { name: '16:9 stüdyo (1600×900)', path: '/', viewport: { width: 1600, height: 900 }, stage: 'fluid', legend: true },
  { name: 'OBS 9:16 (1080×1920)', path: '/?layout=9x16&obs=1', viewport: { width: 1080, height: 1920 }, stage: 'scaled', strip: true },
  { name: '9:16 geniş pencere (1600×900)', path: '/?layout=9x16', viewport: { width: 1600, height: 900 }, stage: 'scaled', strip: true },
  { name: 'telefon yatay (844×390)', path: '/?phone=1', viewport: { width: 844, height: 390 }, mobile: true, phone: true, strip: true },
  { name: 'telefon dikey (390×844)', path: '/?phone=1&orient=portrait', viewport: { width: 390, height: 844 }, mobile: true, phone: true, strip: true },
  { name: 'iPad yatay (1024×768)', path: '/?phone=1', viewport: { width: 1024, height: 768 }, mobile: true, phone: true, strip: true, tall: true }
];

describe('Ekran testleri: yayın düzenleri ve yönetici paneli (tests/ui)', () => {
  let browser = null;
  let game = null;
  let admin = null;
  let fresh = null; // empty board: the rules card is on
  let chatty = null; // game questions and call-outs (call-outs triggered by the test)

  before(async () => {
    browser = await launchBrowser();
    if (!browser) return;
    game = await startServer();
    admin = await startServer();
    fresh = await startServer();
    chatty = await startServer({ calloutIntervalMs: 0, engine: new GameEngine({ calloutMinAgeMs: 0 }) });
    await chatty.post('/api/simulate/comment', { username: 'ali', text: 'İzmir' });
    await chatty.post('/api/simulate/gift', { username: 'ali', giftId: 'rose' });
    // A board with a leader, a city with many houses and a 3rd city.
    for (const [username, text] of [['ali', '!katil 34'], ['veli', 'Ankara'], ['ayse', 'Hakkari']]) {
      await game.post('/api/simulate/comment', { username, text });
    }
    await game.post('/api/simulate/gift', { username: 'ali', giftId: 'doughnut', repeatCount: 2 });
    await game.post('/api/simulate/gift', { username: 'veli', giftId: 'rose', repeatCount: 15 });
    await game.post('/api/simulate/gift', { username: 'ayse', giftId: 'rose', repeatCount: 2 });
  });

  after(async () => {
    await browser?.close();
    await game?.instance.close();
    await admin?.instance.close();
    await fresh?.instance.close();
    await chatty?.instance.close();
  });

  for (const layout of LAYOUTS) {
    it(`${layout.name}: hata yok, gizli öğe görünmüyor, her şey sahnenin içinde`, async (t) => {
      if (!browser) return t.skip(NO_BROWSER);
      const { page, errors, close } = await openPage(browser, game.base, layout.path, layout);
      try {
        if (layout.phone) {
          await page.click('#phone-start-button');
          await page.waitForTimeout(300);
        }
        const r = await inspect(page);
        assert.deepEqual(errors, [], 'tarayıcı hatası');
        assert.equal(r.provinces, 81, '81 il haritada');
        assert.deepEqual(r.hiddenButShown, [], 'hidden olduğu halde görünen öğe');
        assert.deepEqual(await classesWithoutCss(page), [], 'HTML\'de kullanılıp CSS\'te karşılığı olmayan sınıf (stilsiz kalır)');
        assert.deepEqual(r.outside, [], 'sahnenin / ekranın dışına taşan öğe (OBS\'de ya da telefonda kesilir)');
        if (layout.stage) assert.equal(r.stage, layout.stage, 'sahne modu');
        if (layout.phone) assert.equal(r.phoneLive, true, '"Yayına Başla" sonrası yayın modu');
        if (layout.legend) assert.deepEqual(r.wrappedGiftRows, [], 'hediye rehberi satırı ikiye bölünmüş');
        if (layout.strip) assert.deepEqual(r.overflowingChips, [], 'hediye şeridinde taşan yazı');
        if (layout.tall) {
          assert.equal(r.stageTall, true, 'iPad: yüksek sahne');
          assert.equal(r.howtoVisible, true, 'iPad: "Nasıl oynanır?" kartı');
        }
      } finally {
        await close();
      }
    });
  }

  it('OBS 9:16: liderlik bandı açıkken "kıyasıya yarış" bandı gizli, ikisi de sahnede', async (t) => {
    if (!browser) return t.skip(NO_BROWSER);
    const { page, errors, close } = await openPage(browser, game.base, '/?layout=9x16&obs=1', {
      viewport: { width: 1080, height: 1920 }
    });
    const bannerState = () =>
      page.evaluate(() => {
        const vis = (el) => el && !el.hidden && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
        return {
          takeover: document.getElementById('takeover-banner').classList.contains('is-visible'),
          closeRace: vis(document.getElementById('close-race-banner'))
        };
      });
    try {
      // İstanbul 20 – Ankara 15: close race. Ankara +10 → 25: takeover, still close.
      assert.equal((await bannerState()).closeRace, true, 'kıyasıya yarış bandı görünmeli');
      await game.post('/api/simulate/gift', { username: 'veli', giftId: 'doughnut' });
      await page.waitForSelector('.takeover-banner.is-visible');
      await page.waitForTimeout(350); // banner transition
      assert.deepEqual(await bannerState(), { takeover: true, closeRace: false }, 'iki bant üst üste binmemeli');
      assert.deepEqual((await inspect(page)).outside, [], 'liderlik bandı sahnede');
      await page.waitForSelector('.takeover-banner:not(.is-visible)', { timeout: 8000 });
      assert.deepEqual(await bannerState(), { takeover: false, closeRace: true }, 'liderlik bandı kapanınca yarış bandı geri gelir');
      assert.deepEqual((await inspect(page)).outside, [], 'kıyasıya yarış bandı sahnede');
      assert.deepEqual(errors, [], 'tarayıcı hatası');
    } finally {
      await close();
    }
  });

  /** Rects of the onboarding parts and what they could cover, in page px. */
  const onboardingRects = (page) =>
    page.evaluate(() => {
      const rect = (el) => {
        if (!el) return null;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return null;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
      };
      return {
        map: rect(document.querySelector('.map-canvas-wrap')),
        rules: document.getElementById('rules-card').classList.contains('is-visible') ? rect(document.getElementById('rules-card')) : null,
        toast: rect(document.querySelector('.welcome-toast.is-visible')),
        toastText: document.getElementById('welcome-toast').textContent.replace(/\s+/g, ' ').trim(),
        covers: [...document.querySelectorAll('.podium-card, .broadcast-header, .gift-strip-compact, .ticker-bar-compact')]
          .map((el) => ({ name: el.className.split(' ')[0], r: rect(el) }))
          .filter((x) => x.r),
        ctaText: document.getElementById('join-cta-text')?.textContent || ''
      };
    });
  const inside = (a, b) => a.left >= b.left - 1 && a.top >= b.top - 1 && a.right <= b.right + 1 && a.bottom <= b.bottom + 1;
  const overlaps = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

  for (const layout of LAYOUTS) {
    it(`${layout.name}: boş haritada "Nasıl oynanır?" kartı ve hoş geldin bildirimi, hiçbir şeyi kapatmadan`, async (t) => {
      if (!browser) return t.skip(NO_BROWSER);
      const { page, errors, close } = await openPage(browser, fresh.base, layout.path, layout);
      try {
        if (layout.phone) await page.click('#phone-start-button');
        const tag = layout.name.replace(/\W+/g, '').slice(0, 12);
        await fresh.post('/api/simulate/enter', { username: `ali_${tag}`, nickname: 'Ali' });
        await fresh.post('/api/simulate/enter', { username: `ece_${tag}`, nickname: 'Ece' });
        await page.waitForSelector('.welcome-toast.is-visible', { timeout: 6000 });
        await page.waitForTimeout(350); // transition
        const r = await onboardingRects(page);
        assert.equal(r.toastText, '👋 Hoş geldiniz Ali, Ece! 👉 Şehrinizi yorumlara yazın, takımınıza katılın', 'birlikte girenler tek bildirimde');
        assert.ok(inside(r.toast, r.map), 'hoş geldin bildirimi haritanın içinde');
        if (layout.tall) {
          assert.equal(r.rules, null, 'iPad: kalıcı "Nasıl oynanır?" kartı varken harita kartı gizli');
        } else {
          assert.ok(r.rules, 'boş haritada kurallar kartı görünür');
          assert.ok(inside(r.rules, r.map), 'kurallar kartı haritanın içinde');
          assert.equal(overlaps(r.toast, r.rules), false, 'bildirim kurallar kartının üstüne binmiyor');
        }
        for (const { name, r: cover } of r.covers) {
          assert.equal(overlaps(r.toast, cover), false, `bildirim ${name} üstüne binmiyor`);
          if (r.rules) assert.equal(overlaps(r.rules, cover), false, `kurallar kartı ${name} üstüne binmiyor`);
        }
        assert.deepEqual((await inspect(page)).outside, [], 'sahnenin dışına taşan öğe');
        assert.deepEqual(errors, [], 'tarayıcı hatası');
      } finally {
        await close();
      }
    });
  }

  for (const layout of LAYOUTS) {
    it(`${layout.name}: oyun sorusuna cevap ve "şehrini yaz" çağrısı haritada, hiçbir şeyi kapatmadan`, async (t) => {
      if (!browser) return t.skip(NO_BROWSER);
      const { page, errors, close } = await openPage(browser, chatty.base, layout.path, layout);
      try {
        if (layout.phone) await page.click('#phone-start-button');
        // QA handle: no 8 s gap between toasts in the test.
        await page.evaluate(() => {
          window.__sehirlerApp.onboarding.timing.welcomeMinIntervalMs = 0;
        });
        const tag = layout.name.replace(/\W+/g, '').slice(0, 10);
        const toast = async (kind) => {
          await page.waitForSelector(`.welcome-toast[data-kind="${kind}"].is-visible`, { timeout: 6000 });
          await page.waitForTimeout(350);
          const r = await onboardingRects(page);
          assert.ok(inside(r.toast, r.map), `${kind}: haritanın içinde`);
          for (const { name, r: cover } of r.covers) assert.equal(overlaps(r.toast, cover), false, `${kind}: ${name} üstüne binmiyor`);
          if (r.rules) assert.equal(overlaps(r.toast, r.rules), false, `${kind}: kurallar kartının üstüne binmiyor`);
          await page.evaluate(() => window.__sehirlerApp.onboarding._hideWelcome());
          return r.toastText;
        };

        await chatty.post('/api/simulate/comment', { username: `soru_${tag}`, nickname: 'Zeynep', text: 'nasıl oynanıyor?' });
        assert.equal(await toast('question'), '💬 Zeynep, şöyle oynanır: 1️⃣ Yoruma şehrini yaz (İzmir, 34) · 2️⃣ Beğen · 3️⃣ Hediye gönder = ev');
        if (!layout.tall) assert.ok((await onboardingRects(page)).rules, 'soru kurallar kartını da açar');

        chatty.instance.engine.nextCityCallout(Date.now() + 1000);
        assert.match(await toast('callout'), /^📣 .*şehri(ni|nizi) yaz/);
        assert.deepEqual(errors, [], 'tarayıcı hatası');
      } finally {
        await close();
      }
    });
  }

  it('Karşılama ayarları: ?welcome=0&howto=0 kapatır, paneldeki düğmeler OBS linkine taşınır', async (t) => {
    if (!browser) return t.skip(NO_BROWSER);
    const off = await openPage(browser, fresh.base, '/?layout=9x16&obs=1&welcome=0&howto=0', { viewport: { width: 1080, height: 1920 } });
    try {
      await fresh.post('/api/simulate/enter', { username: 'kapali_test' });
      await off.page.waitForTimeout(2200);
      const r = await onboardingRects(off.page);
      assert.equal(r.rules, null, 'howto=0: kurallar kartı yok');
      assert.equal(r.toast, null, 'welcome=0: hoş geldin bildirimi yok');
      assert.deepEqual(off.errors, []);
    } finally {
      await off.close();
    }
    const studio = await openPage(browser, fresh.base, '/', { viewport: { width: 1600, height: 900 } });
    try {
      await studio.page.click('#btn-drawer-toggle');
      const url = () => studio.page.inputValue('#input-obs-url');
      assert.doesNotMatch(await url(), /welcome|howto/, 'açıkken linkte parametre yok');
      await studio.page.click('#btn-welcome-toggle');
      await studio.page.click('#btn-howto-toggle');
      assert.match(await url(), /welcome=0/);
      assert.match(await url(), /howto=0/);
      assert.equal(await studio.page.getAttribute('#btn-howto-toggle', 'aria-pressed'), 'false');
      assert.equal((await onboardingRects(studio.page)).rules, null, 'panelden kapatınca kurallar kartı gizlenir');
      assert.deepEqual(studio.errors, []);
    } finally {
      await studio.close();
    }
  });

  it('iPad Safari: tam ekran X tuşu varsayılan olarak yok, isteğe bağlı; başlık X\'in altında kalmıyor', async (t) => {
    if (!browser) return t.skip(NO_BROWSER);
    const IPAD_UA =
      'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    const ipad = { viewport: { width: 1024, height: 768 }, mobile: true, userAgent: IPAD_UA };
    const first = await openPage(browser, fresh.base, '/?phone=1', ipad);
    try {
      const box = await first.page.evaluate(() => {
        const r = document.getElementById('phone-start-button').getBoundingClientRect();
        return { bottom: r.bottom, height: innerHeight, notes: document.querySelector('.phone-start__notes').textContent };
      });
      assert.ok(box.bottom <= box.height, 'Yayına Başla düğmesi ekranda');
      assert.match(box.notes, /Ana Ekrana Ekle/, 'X\'siz yol: ana ekran uygulaması');
      assert.equal(await first.page.isChecked('#phone-start-ios-fullscreen'), false, 'Safari tam ekranı varsayılan kapalı');
      await first.page.click('#phone-start-button');
      await first.page.waitForTimeout(300);
      assert.equal(await first.page.evaluate(() => Boolean(document.fullscreenElement)), false, 'tam ekran istenmedi (X yok)');
      assert.deepEqual(await classesWithoutCss(first.page), []);
      assert.deepEqual(first.errors, []);
    } finally {
      await first.close();
    }
    const optIn = await openPage(browser, fresh.base, '/?phone=1', ipad);
    try {
      await optIn.page.check('#phone-start-ios-fullscreen');
      await optIn.page.click('#phone-start-button');
      await optIn.page.waitForTimeout(400);
      const r = await optIn.page.evaluate(() => ({
        saved: localStorage.getItem('sy_ios_fullscreen'),
        fullscreen: Boolean(document.fullscreenElement),
        marked: document.getElementById('app').dataset.iosFullscreen === '1',
        titleLeft: document.querySelector('.brand-emblem').getBoundingClientRect().left
      }));
      assert.equal(r.saved, '1', 'seçim hatırlanır');
      if (r.fullscreen) {
        assert.equal(r.marked, true, 'iOS tam ekran işareti');
        // Safari's X covers about the first 70 px from the left edge.
        assert.ok(r.titleLeft >= 70, `başlık X tuşunun sağında (${Math.round(r.titleLeft)} px)`);
      }
      assert.deepEqual(optIn.errors, []);
    } finally {
      await optIn.close();
    }
  });

  it('Otomatik yeni tur: yönetici paneli ve Yayıncı Paneli düğmesi sunucuya kaydeder', async (t) => {
    if (!browser) return t.skip(NO_BROWSER);
    const auto = await startServer();
    const studio = await openPage(browser, auto.base, '/', { viewport: { width: 1600, height: 900 } });
    try {
      await studio.page.click('#btn-drawer-toggle');
      assert.equal(await studio.page.getAttribute('#btn-auto-restart', 'aria-pressed'), 'false');
      await studio.page.click('#btn-auto-restart');
      await studio.page.waitForFunction(() => document.getElementById('btn-auto-restart').getAttribute('aria-pressed') === 'true');
      assert.equal((await (await fetch(`${auto.base}/api/state`)).json()).timer.autoRestart, true);
      assert.match(await studio.page.textContent('#btn-auto-restart'), /Açık/);
      assert.deepEqual(studio.errors, []);
    } finally {
      await studio.close();
    }
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.route(
      (url) => !url.href.startsWith(auto.base),
      (route) => route.fulfill({ status: 200, body: '' })
    );
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    try {
      await page.goto(`${auto.base}/admin`);
      await page.waitForFunction(() => document.getElementById('btn-auto-restart').getAttribute('aria-pressed') === 'true');
      await page.click('#btn-auto-restart');
      await page.waitForFunction(() => document.getElementById('btn-auto-restart').getAttribute('aria-pressed') === 'false');
      assert.equal((await (await fetch(`${auto.base}/api/state`)).json()).timer.autoRestart, false);
      assert.match(await page.textContent('#btn-auto-restart'), /Kapalı/);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
      await auto.instance.close();
    }
  });

  it('Yönetici paneli: senaryolar boş haritada çalışıyor, izleyici sekmesi doluyor', async (t) => {
    if (!browser) return t.skip(NO_BROWSER);
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.route(
      (url) => !url.href.startsWith(admin.base),
      (route) => route.fulfill({ status: 200, body: '' })
    );
    const page = await context.newPage();
    const errors = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    try {
      await page.goto(`${admin.base}/admin`);
      await page.waitForSelector('[data-scenario]');
      for (const title of ['Liderlik değişimi', 'Meteor: lideri vur', 'Kalkan engeli', 'Tur sonu + hediye kuyruğu']) {
        const button = page.locator('[data-scenario]', { hasText: title });
        await button.click();
        await page.waitForFunction((el) => !el.disabled, await button.elementHandle(), { timeout: 20000 });
        const result = await page.evaluate(() => ({
          tone: document.getElementById('result').className,
          text: document.getElementById('result').textContent.trim()
        }));
        assert.doesNotMatch(result.tone, /result--bad/, `"${title}" başarısız: ${result.text}`);
      }
      const hiddenButShown = await page.evaluate(() =>
        [...document.querySelectorAll('[hidden]')].filter((el) => getComputedStyle(el).display !== 'none').map((el) => el.id || el.className)
      );
      assert.deepEqual(hiddenButShown, [], 'hidden olduğu halde görünen öğe');
      await page.click('#tab-viewers');
      await page.waitForSelector('#vw-rows tr[data-user]');
      assert.deepEqual(await classesWithoutCss(page), [], 'HTML\'de kullanılıp CSS\'te karşılığı olmayan sınıf (stilsiz kalır)');
      assert.ok((await page.locator('#vw-rows tr[data-user]').count()) > 0, 'izleyici listesi');
      assert.deepEqual(errors, [], 'tarayıcı hatası');
    } finally {
      await context.close();
    }
  });
});
