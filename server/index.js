import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GameEngine } from './game-engine.js';
import { TikTokBridge } from './tiktok-bridge.js';
import { DemoSimulator, SIMULATOR_SPEEDS } from './simulator.js';
import { StateStore } from './state-store.js';
import { createControlGuard, isLoopbackAddress, isProxiedRequest } from './security.js';
import { buildPhoneUrl, getLanAddresses } from './network.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
export const DEFAULT_STATE_FILE = path.resolve(__dirname, '..', 'data', 'state.json');
// Single source of truth: package.json (raised by every PR, see AGENTS.md §2.4).
export const APP_VERSION = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '..', 'package.json'), 'utf8')
).version;
const SOCIAL_TYPES = new Set(['like', 'follow', 'share']);

/**
 * Creates and wires the Express HTTP server, WebSocket server,
 * GameEngine, TikTokBridge, and DemoSimulator.
 * Exported so automated tests can spin up isolated instances on PORT=0.
 *
 * Options:
 * - `persistence`: `{ filePath }` to auto-save/restore the game state
 *   (off unless given, so tests never touch disk), or a `StateStore`.
 * - `adminToken`: lets other devices on the network use control endpoints.
 * - `allowLoopbackControl` (default true): the streamer's own PC needs no token.
 * - `publicUrl`: public https address of a Cloudflare Tunnel (TikTok LIVE
 *   Studio refuses localhost links); shown in the streamer panel.
 * - `networkInterfaces`: override of `os.networkInterfaces()` (tests).
 */
export function createAppServer(options = {}) {
  const startedAt = Date.now();
  const engine = options.engine || new GameEngine();
  const tiktok = options.tiktok || new TikTokBridge();
  const simulator = options.simulator || new DemoSimulator(engine);

  const publicUrl = normalizePublicUrl(options.publicUrl);
  let store = null;
  let restored = false;
  if (options.persistence instanceof StateStore) {
    store = options.persistence;
  } else if (options.persistence?.filePath) {
    store = new StateStore({ filePath: options.persistence.filePath });
  }
  if (store) {
    const saved = store.load();
    restored = saved ? engine.importState(saved) : false;
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(
    '/api',
    createControlGuard({
      adminToken: options.adminToken || null,
      allowLoopback: options.allowLoopbackControl ?? true
    })
  );
  app.use(express.json({ limit: '256kb' }));
  app.use(express.static(PUBLIC_DIR));

  const server = http.createServer(app);
  // Clients only send tiny ping / request:sync frames.
  const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });

  function getFullState() {
    return engine.getSnapshot({
      tiktok: tiktok.getStatus(),
      simulation: simulator.getStatus(),
      publicUrl
    });
  }

  function broadcast(type, data) {
    const payload = JSON.stringify({ type, data });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  // Wire TikTok bridge -> GameEngine
  tiktok.on('comment', (payload) => {
    engine.handleComment(payload);
  });

  tiktok.on('gift', (payload) => {
    engine.handleGift(payload);
  });

  tiktok.on('social', (payload) => {
    engine.handleSocial(payload);
  });

  tiktok.on('member', (payload) => {
    engine.handleViewerEnter(payload);
  });

  tiktok.on('status', (status) => {
    broadcast('tiktok:status', status);
  });

  // Wire DemoSimulator -> WS
  simulator.on('status', (status) => {
    broadcast('sim:status', status);
  });

  // Wire GameEngine -> WS
  engine.on('player:join', (event) => {
    broadcast('player:join', event);
  });

  engine.on('city:build', (event) => {
    broadcast('city:build', event);
  });

  engine.on('city:takeover', (event) => {
    broadcast('city:takeover', event);
  });

  engine.on('city:sabotage', (event) => {
    broadcast('city:sabotage', event);
  });

  engine.on('city:shield', (event) => {
    broadcast('city:shield', event);
  });

  engine.on('timer:tick', (timerState) => {
    broadcast('timer:tick', timerState);
  });

  // Audience log for the admin panel (every chat message, LIVE entries).
  engine.on('chat:message', (comment) => {
    broadcast('chat:message', comment);
  });

  engine.on('viewer:enter', (event) => {
    broadcast('viewer:enter', event);
  });

  // A like / follow / share was logged (also when it built nothing).
  engine.on('viewer:activity', (event) => {
    broadcast('viewer:activity', event);
  });

  // "Şehrini yaz" call-outs for viewers without a city (onboarding.js shows
  // them). One server timer, so every screen shows the same names.
  engine.on('viewer:callout', (event) => {
    broadcast('viewer:callout', event);
  });
  const calloutIntervalMs = Number.isFinite(Number(options.calloutIntervalMs))
    ? Math.max(0, Number(options.calloutIntervalMs))
    : 20_000;
  const calloutTimer = calloutIntervalMs > 0 ? setInterval(() => engine.nextCityCallout(), calloutIntervalMs) : null;
  calloutTimer?.unref?.();

  engine.on('round:ended', (summary) => {
    broadcast('round:ended', summary);
  });

  engine.on('round:reset', () => {
    broadcast('state:sync', getFullState());
  });

  // Auto-save after every state change (throttled inside StateStore).
  if (store) {
    const markDirty = () => store.scheduleSave(() => engine.exportState());
    for (const evt of ['player:join', 'city:build', 'city:sabotage', 'city:shield', 'round:ended', 'round:reset', 'chat:message', 'viewer:enter', 'viewer:activity', 'viewer:callout', 'state:changed']) {
      engine.on(evt, markDirty);
    }
    // Timer ticks only save every 10 seconds of countdown.
    engine.on('timer:tick', (timer) => {
      if (!timer.running || timer.remainingSec % 10 === 0) markDirty();
    });
  }

  // WebSocket client lifecycle
  // A misbehaving client (malformed frame, oversized message, dropped
  // connection) must only lose its own socket, never crash the broadcast.
  wss.on('error', () => {
    // Only re-emits HTTP server errors (e.g. EADDRINUSE), reported by the
    // server's own 'error' handler.
  });

  wss.on('connection', (ws) => {
    ws.on('error', () => {
      // ws closes the socket itself after an 'error'; nothing else to do.
    });
    ws.send(JSON.stringify({ type: 'state:sync', data: getFullState() }));

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      if (msg?.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', data: { ts: Date.now() } }));
      } else if (msg?.type === 'request:sync') {
        ws.send(JSON.stringify({ type: 'state:sync', data: getFullState() }));
      }
    });
  });

  // REST API Endpoints
  app.get('/api/health', (_req, res) => {
    const tk = tiktok.getStatus();
    const sim = simulator.getStatus();
    res.json({
      ok: true,
      mode: tk.state === 'connected' ? 'live' : sim.enabled ? 'demo' : 'idle',
      tiktokConnected: tk.state === 'connected',
      username: tk.username,
      simulationEnabled: sim.enabled,
      simulationSpeed: sim.speed,
      uptimeMs: Date.now() - startedAt,
      persistence: store ? { ...store.getStatus(), restored } : { enabled: false },
      publicUrl,
      version: APP_VERSION
    });
  });

  app.get('/api/state', (_req, res) => {
    res.json(getFullState());
  });

  app.get('/api/players', (req, res) => {
    const { limit, search } = req.query || {};
    res.json({ ok: true, ...engine.getPlayers({ limit, search: typeof search === 'string' ? search : '' }) });
  });

  // Audience log for the admin panel: everyone who entered, commented, liked
  // or gifted (joined a city or not), and every chat message.
  app.get('/api/viewers', (req, res) => {
    const { limit, search, filter, sort } = req.query || {};
    res.json({
      ok: true,
      ...engine.getViewers({
        limit,
        search: typeof search === 'string' ? search : '',
        filter: typeof filter === 'string' ? filter : 'all',
        sort: typeof sort === 'string' ? sort : 'recent'
      })
    });
  });

  app.get('/api/comments', (req, res) => {
    res.json({ ok: true, comments: engine.getRecentComments(req.query?.limit) });
  });

  // Phone links for the streamer panel (QR code). Only answered for the
  // streamer's own PC: private network addresses are not shared with the
  // internet (tunnel) or other devices.
  app.get('/api/network', (req, res) => {
    if (!isLoopbackAddress(req.socket?.remoteAddress) || isProxiedRequest(req.headers)) {
      return res.status(403).json({ ok: false, error: 'Yalnızca yayın bilgisayarından görüntülenebilir.' });
    }
    const port = req.socket?.localPort;
    const lan = getLanAddresses(options.networkInterfaces).map(({ name, address }) => {
      const baseUrl = `http://${address}:${port}`;
      return { name, address, url: baseUrl, phoneUrl: buildPhoneUrl(baseUrl) };
    });
    return res.json({
      ok: true,
      port,
      lan,
      publicUrl,
      publicPhoneUrl: publicUrl ? buildPhoneUrl(publicUrl) : null
    });
  });

  // Admin / test panel (public/admin.html) at a short address.
  app.get('/admin', (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
  });

  app.post('/api/tiktok/connect', async (req, res) => {
    const username = String(req.body?.username || '').trim();
    if (!username) {
      return res.status(400).json({
        ok: false,
        error: 'username alanı gerekli.'
      });
    }

    try {
      const status = await tiktok.connect(username);
      return res.json({ ok: true, tiktok: status });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err?.message || 'TikTok canlı yayınına bağlanılamadı.',
        tiktok: tiktok.getStatus()
      });
    }
  });

  app.post('/api/tiktok/disconnect', async (_req, res) => {
    const status = await tiktok.disconnect();
    res.json({ ok: true, tiktok: status });
  });

  app.post('/api/simulate/comment', (req, res) => {
    const { username = 'demo_izleyici', nickname, text, userId } = req.body || {};
    if (typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({
        ok: false,
        error: 'text alanı gerekli.'
      });
    }

    const event = engine.handleComment({
      userId: optionalUserId(userId),
      username,
      nickname: nickname || username,
      text
    });

    if (!event) {
      return res.json({
        ok: true,
        matched: false,
        message: 'Yorumda geçerli bir Türkiye ili bulunamadı.'
      });
    }

    return res.json({ ok: true, matched: true, event });
  });

  app.post('/api/simulate/gift', (req, res) => {
    const {
      username = 'demo_izleyici',
      nickname,
      giftId = 'rose',
      giftName,
      diamondCount,
      repeatCount = 1,
      cityCode = null,
      userId
    } = req.body || {};

    const result = engine.handleGift({
      userId: optionalUserId(userId),
      username,
      nickname: nickname || username,
      giftId,
      giftName,
      diamondCount,
      repeatCount,
      cityCode
    });

    if (!result) {
      return res.status(400).json({
        ok: false,
        error: 'Hediye işlenemedi.'
      });
    }

    return res.json({
      ok: true,
      queued: Boolean(result.queued),
      event: result.buildEvent,
      takeover: result.takeoverEvent
    });
  });

  // A viewer enters the LIVE (TikTok member event); only logged for the admin panel.
  app.post('/api/simulate/enter', (req, res) => {
    const { username, nickname, userId } = req.body || {};
    if (typeof username !== 'string' || !username.trim()) {
      return res.status(400).json({ ok: false, error: 'username alanı gerekli.' });
    }
    const event = engine.handleViewerEnter({ userId: optionalUserId(userId), username, nickname: nickname || username });
    return res.json({ ok: true, event });
  });

  app.post('/api/simulate/social', (req, res) => {
    const { username = 'demo_izleyici', nickname, type, count = 1, userId } = req.body || {};
    if (!SOCIAL_TYPES.has(type)) {
      return res.status(400).json({
        ok: false,
        error: 'type alanı like, follow veya share olmalı.'
      });
    }

    const result = engine.handleSocial({ type, userId: optionalUserId(userId), username, nickname: nickname || username, count });
    return res.json({
      ok: true,
      accepted: Boolean(result),
      housesAdded: result?.housesAdded || 0,
      event: result?.buildEvent || null,
      message: result ? undefined : 'Önce bir şehre katılmalı (ör. yorum: "İzmir") veya bu tur için sınıra ulaşıldı.'
    });
  });

  app.post('/api/simulate/bot', (req, res) => {
    const { enabled, speed } = req.body || {};
    if (speed !== undefined && !SIMULATOR_SPEEDS[speed]) {
      return res.status(400).json({
        ok: false,
        error: `Geçersiz hız: ${speed}. Desteklenenler: slow, normal, fast, chaos`
      });
    }

    const status = simulator.setConfig({ enabled, speed });
    return res.json({ ok: true, simulation: status });
  });

  app.post('/api/game/timer', (req, res) => {
    const { durationSec, running, finishNow, autoRestart } = req.body || {};
    const result = engine.configureRoundTimer({ durationSec, running, finishNow, autoRestart });
    res.json({
      ok: true,
      timer: engine.getTimerState(),
      result
    });
  });

  app.post('/api/game/reset', (_req, res) => {
    // Viewers (and Demo Bot viewers) keep their city across rounds.
    engine.resetRound();
    res.json({ ok: true, state: getFullState() });
  });

  async function close() {
    if (calloutTimer) clearInterval(calloutTimer);
    store?.flush();
    engine.destroy();
    simulator.stop();
    await tiktok.disconnect({ silent: true });
    for (const client of wss.clients) {
      client.terminate();
    }
    await new Promise((resolve) => wss.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  }

  return {
    app,
    server,
    wss,
    engine,
    tiktok,
    simulator,
    store,
    restored,
    publicUrl,
    getFullState,
    close
  };
}

/** A viewer id from a request body (the TikTok id the admin panel knows), or undefined. */
function optionalUserId(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const id = String(value).trim().slice(0, 64);
  return id || undefined;
}

/**
 * Accepts only an absolute http(s) origin (e.g. the trycloudflare.com address)
 * and returns it without a trailing slash, otherwise null.
 */
export function normalizePublicUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

// Start server when executed directly via `node server/index.js`
const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  const parsedPort = Number.parseInt(process.env.PORT || '3000', 10);
  const port = Number.isInteger(parsedPort) && parsedPort >= 0 && parsedPort < 65536 ? parsedPort : 3000;
  const host = process.env.HOST || '0.0.0.0';
  const persistDisabled = ['0', 'false', 'off', 'no'].includes(String(process.env.PERSIST || '').toLowerCase());
  const stateFile = process.env.STATE_FILE
    ? path.resolve(process.env.STATE_FILE)
    : DEFAULT_STATE_FILE;
  const adminToken = process.env.ADMIN_TOKEN?.trim() || null;
  const instance = createAppServer({
    persistence: persistDisabled ? false : { filePath: stateFile },
    adminToken,
    publicUrl: process.env.PUBLIC_URL
  });

  instance.server.on('error', (err) => {
    if (err?.code === 'EADDRINUSE') {
      console.error('');
      console.error(`  ❌ ${port} numaralı port zaten kullanımda.`);
      console.error('     Oyun büyük ihtimalle başka bir pencerede zaten açık: o pencereyi kapatın');
      console.error('     ya da farklı bir port kullanın (ör. PowerShell: $env:PORT=4000; npm start).');
      console.error('');
    } else {
      console.error(`  ❌ Sunucu başlatılamadı: ${err?.message || err}`);
    }
    instance.close().finally(() => process.exit(1));
  });

  instance.server.listen(port, host, () => {
    const addr = instance.server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    console.log('');
    console.log(`  🏙️  Şehirler Yarışıyor v${APP_VERSION} — TikTok Live Türkiye Haritası`);
    console.log(`  ▶  Stüdyo (16:9):   http://localhost:${actualPort}`);
    console.log(`  ▶  TikTok (9:16):   http://localhost:${actualPort}/?layout=9x16`);
    console.log(`  ▶  OBS Overlay:     http://localhost:${actualPort}/?layout=9x16&obs=1&bg=transparent`);
    console.log(`  ▶  Demo Bot Modu:   http://localhost:${actualPort}/?demo=1`);
    console.log(`  ▶  Admin / Test:    http://localhost:${actualPort}/admin`);
    for (const { address } of getLanAddresses().filter((item) => item.private).slice(0, 2)) {
      console.log(`  📱 Telefon (aynı Wi-Fi): ${buildPhoneUrl(`http://${address}:${actualPort}`)}`);
    }
    if (instance.publicUrl) {
      console.log(`  🌐 TikTok LIVE Studio: ${instance.publicUrl}/?layout=9x16&obs=1`);
      console.log(`  📱 Telefon (internet):  ${buildPhoneUrl(instance.publicUrl)}`);
    }
    if (instance.store) {
      console.log(
        instance.restored
          ? `  💾 Önceki yayın geri yüklendi (Tur #${instance.engine.round}). Kayıt: ${instance.store.filePath}`
          : `  💾 Otomatik kayıt açık: ${instance.store.filePath}`
      );
    } else {
      console.log('  💾 Otomatik kayıt kapalı (PERSIST=0).');
    }
    console.log(
      adminToken
        ? '  🔒 Uzaktan kontrol: ADMIN_TOKEN ile açık (diğer cihazda adrese ?admin=ANAHTAR ekleyin).'
        : '  🔒 Kontrol paneli yalnızca bu bilgisayardan kullanılabilir (uzaktan için ADMIN_TOKEN).'
    );
    console.log('');
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await instance.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
