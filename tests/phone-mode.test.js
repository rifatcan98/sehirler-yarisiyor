import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeLandscapeStage,
  computePhoneStage,
  computeStageScale,
  LANDSCAPE_STAGE_HEIGHT,
  LANDSCAPE_STAGE_WIDTH,
  STAGE_HEIGHT,
  TALL_LANDSCAPE_STAGE_HEIGHT
} from '../public/js/stage-scaler.js';
import { chooseQrVersion, encodeQr, qrToSvg } from '../public/js/qr-code.js';
import { planFullscreen } from '../public/js/phone-mode.js';
import { buildPhoneUrl, getLanAddresses } from '../server/network.js';
import { createAppServer } from '../server/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function gridHash(qr) {
  const text = qr.modules.map((row) => row.map((dark) => (dark ? 1 : 0)).join('')).join('\n');
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

describe('Phone broadcast mode: stage fills the phone screen', () => {
  it('stretches the 480 px stage to tall phones and letterboxes wider screens', () => {
    // Pixel 5 (393 × 727): full width, stage taller than the 853 px design.
    const pixel = computePhoneStage(393, 727);
    assert.ok(Math.abs(pixel.scale - 393 / 480) < 1e-9);
    assert.ok(Math.abs(pixel.height * pixel.scale - 727) < 1e-6);
    assert.ok(pixel.height > STAGE_HEIGHT);

    // iPhone home-screen app (390 × 844).
    const iphone = computePhoneStage(390, 844);
    assert.ok(Math.abs(iphone.height * iphone.scale - 844) < 1e-6);

    // Exactly 9:16 keeps the design height.
    const exact = computePhoneStage(540, 960);
    assert.ok(Math.abs(exact.height - STAGE_HEIGHT) < 1e-6);

    // Tablet (810 × 1080) is wider than 9:16: fit and letterbox, like OBS.
    const tablet = computePhoneStage(810, 1080);
    assert.equal(tablet.height, STAGE_HEIGHT);
    assert.equal(tablet.scale, computeStageScale(810, 1080));

    assert.equal(computePhoneStage(0, 800), null);
  });
});

describe('Phone landscape (TikTok mobile gaming LIVE streams sideways)', () => {
  it('fills a landscape phone screen with the 746.67 × 420 design', () => {
    // iPhone home-screen app held sideways (844 × 390): full height, stage widened.
    const iphone = computeLandscapeStage(844, 390);
    assert.ok(Math.abs(iphone.scale - 390 / LANDSCAPE_STAGE_HEIGHT) < 1e-9);
    assert.ok(Math.abs(iphone.height - LANDSCAPE_STAGE_HEIGHT) < 1e-9);
    assert.ok(iphone.width > LANDSCAPE_STAGE_WIDTH);
    assert.ok(Math.abs(iphone.width * iphone.scale - 844) < 1e-6);

    // Exactly 16:9 keeps the design size.
    const exact = computeLandscapeStage(1280, 720);
    assert.ok(Math.abs(exact.width - LANDSCAPE_STAGE_WIDTH) < 1e-6);
    assert.ok(Math.abs(exact.height - LANDSCAPE_STAGE_HEIGHT) < 1e-6);

    // Tablet sideways (1080 × 810, 4:3): full width, stage taller.
    const tablet = computeLandscapeStage(1080, 810);
    assert.ok(Math.abs(tablet.width - LANDSCAPE_STAGE_WIDTH) < 1e-6);
    assert.ok(tablet.height > LANDSCAPE_STAGE_HEIGHT);

    assert.equal(computeLandscapeStage(800, 0), null);

    // iPads (4:3, 1180 × 820) get the taller stage with the how-to card;
    // phones held sideways do not.
    assert.ok(computeLandscapeStage(1180, 820).height >= TALL_LANDSCAPE_STAGE_HEIGHT);
    assert.ok(computeLandscapeStage(1194, 834).height >= TALL_LANDSCAPE_STAGE_HEIGHT);
    assert.ok(computeLandscapeStage(844, 390).height < TALL_LANDSCAPE_STAGE_HEIGHT);
  });
});

describe('Phone mode fullscreen (iPad Safari draws an X it never hides)', () => {
  it('requests fullscreen on Android, never by default on iPad / iPhone', () => {
    assert.deepEqual(
      { ...planFullscreen({ available: true }), note: undefined },
      { request: true, offerIosToggle: false, note: undefined }
    );
    // iPad Safari: fullscreen exists, but its X stays on screen and on stream.
    const ipad = planFullscreen({ available: true, ios: true });
    assert.equal(ipad.request, false);
    assert.equal(ipad.offerIosToggle, true);
    assert.match(ipad.note, /Ana Ekrana Ekle/);
    assert.match(ipad.note, /X/);
    // Opted in with the start-card checkbox.
    assert.equal(planFullscreen({ available: true, ios: true, iosOptIn: true }).request, true);
    // iPhone Safari has no page fullscreen: nothing to offer, home screen tip.
    const iphone = planFullscreen({ available: false, ios: true, iosOptIn: true });
    assert.equal(iphone.request, false);
    assert.equal(iphone.offerIosToggle, false);
    assert.match(iphone.note, /Ana Ekrana Ekle/);
    // Home-screen app: no browser bars and no X, nothing to request.
    const app = planFullscreen({ standalone: true, available: true, ios: true, iosOptIn: true });
    assert.equal(app.request, false);
    assert.equal(app.offerIosToggle, false);
    // Desktop browsers without fullscreen.
    assert.equal(planFullscreen({ available: false }).request, false);
  });
});

describe('QR code encoder (public/js/qr-code.js)', () => {
  it('picks the smallest version and keeps the verified module layout', () => {
    assert.equal(chooseQrVersion('A'), 1);
    assert.equal(chooseQrVersion('x'.repeat(213)), 10);
    assert.equal(chooseQrVersion('x'.repeat(214)), 0);
    assert.throws(() => encodeQr('x'.repeat(300)));

    // Golden grids, decoded with an independent QR reader (OpenCV) when written.
    const lan = encodeQr('http://192.168.1.25:3000/?phone=1');
    assert.equal(lan.version, 3);
    assert.equal(lan.size, 29);
    assert.equal(gridHash(lan), 'b757b1325e94e2a9');
    assert.equal(gridHash(encodeQr('https://sunny-hill-example-words.trycloudflare.com/?phone=1')), '33e4b25b35b7541b');
    assert.equal(gridHash(encodeQr('w'.repeat(210))), 'a8b8c897ad8fb961'); // version 10, version info blocks
  });

  it('draws finder and timing patterns and renders an SVG', () => {
    const qr = encodeQr('https://abc.trycloudflare.com/?phone=1');
    const m = qr.modules;
    const n = qr.size;
    for (const [x0, y0] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      for (let i = 0; i < 7; i++) {
        assert.equal(m[y0][x0 + i], true);
        assert.equal(m[y0 + 6][x0 + i], true);
        assert.equal(m[y0 + i][x0], true);
      }
      assert.equal(m[y0 + 1][x0 + 1], false);
      assert.equal(m[y0 + 3][x0 + 3], true);
    }
    for (let i = 8; i < n - 8; i++) assert.equal(m[6][i], i % 2 === 0);
    assert.equal(m[n - 8][8], true); // dark module

    const svg = qrToSvg(qr);
    assert.match(svg, /^<svg [^>]*viewBox="0 0 (\d+) \1"/);
    assert.ok(!svg.includes('trycloudflare'));
  });
});

describe('Phone links: LAN addresses and GET /api/network', () => {
  const interfaces = {
    lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    docker0: [{ address: '203.0.113.7', family: 'IPv4', internal: false }],
    'Wi-Fi': [
      { address: 'fe80::1', family: 'IPv6', internal: false },
      { address: '192.168.1.25', family: 'IPv4', internal: false }
    ],
    apipa: [{ address: '169.254.3.4', family: 'IPv4', internal: false }]
  };

  it('lists reachable IPv4 addresses, home networks first', () => {
    const list = getLanAddresses(interfaces);
    assert.deepEqual(
      list.map((item) => item.address),
      ['192.168.1.25', '203.0.113.7']
    );
    assert.equal(list[0].private, true);
    assert.equal(buildPhoneUrl('http://192.168.1.25:3000/'), 'http://192.168.1.25:3000/?phone=1');
  });

  it('answers only the streamer PC, never the tunnel', async () => {
    const instance = createAppServer({
      networkInterfaces: interfaces,
      publicUrl: 'https://abc-def.trycloudflare.com'
    });
    try {
      await new Promise((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
      const { port } = instance.server.address();
      const local = await (await fetch(`http://127.0.0.1:${port}/api/network`)).json();
      assert.equal(local.ok, true);
      assert.equal(local.port, port);
      assert.equal(local.lan[0].phoneUrl, `http://192.168.1.25:${port}/?phone=1`);
      assert.equal(local.publicPhoneUrl, 'https://abc-def.trycloudflare.com/?phone=1');

      const tunneled = await fetch(`http://127.0.0.1:${port}/api/network`, {
        headers: { 'CF-Connecting-IP': '203.0.113.9' }
      });
      assert.equal(tunneled.status, 403);
    } finally {
      await instance.close();
    }
  });

  it('ships a valid web app manifest that opens the phone mode', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'manifest.webmanifest'), 'utf8'));
    assert.equal(manifest.start_url, '/?phone=1');
    assert.equal(manifest.display, 'fullscreen');
    assert.equal(manifest.orientation, 'landscape');
    for (const icon of manifest.icons) {
      assert.ok(fs.existsSync(path.join(ROOT, 'public', icon.src)), icon.src);
    }
  });
});
