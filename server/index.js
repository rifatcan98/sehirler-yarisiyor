import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GameEngine } from './game-engine.js';
import { TikTokBridge } from './tiktok-bridge.js';
import { DemoSimulator, SIMULATOR_SPEEDS } from './simulator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const APP_VERSION = '1.1.2';

/**
 * Creates and wires the Express HTTP server, WebSocket server,
 * GameEngine, TikTokBridge, and DemoSimulator.
 * Exported so automated tests can spin up isolated instances on PORT=0.
 */
export function createAppServer(options = {}) {
  const startedAt = Date.now();
  const engine = options.engine || new GameEngine();
  const tiktok = options.tiktok || new TikTokBridge();
  const simulator = options.simulator || new DemoSimulator(engine);

  const app = express();
  app.use(express.json({ limit: '256kb' }));
  app.use(express.static(PUBLIC_DIR));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server });

  function getFullState() {
    return engine.getSnapshot({
      tiktok: tiktok.getStatus(),
      simulation: simulator.getStatus()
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

  engine.on('round:ended', (summary) => {
    broadcast('round:ended', summary);
  });

  engine.on('round:reset', () => {
    broadcast('state:sync', getFullState());
  });

  // WebSocket client lifecycle
  wss.on('connection', (ws) => {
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
      version: APP_VERSION
    });
  });

  app.get('/api/state', (_req, res) => {
    res.json(getFullState());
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
    const { username = 'demo_izleyici', nickname, text } = req.body || {};
    if (typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({
        ok: false,
        error: 'text alanı gerekli.'
      });
    }

    const event = engine.handleComment({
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
      cityCode = null
    } = req.body || {};

    const result = engine.handleGift({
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
    const { durationSec, running, finishNow } = req.body || {};
    const result = engine.configureRoundTimer({ durationSec, running, finishNow });
    res.json({
      ok: true,
      timer: engine.getTimerState(),
      result
    });
  });

  app.post('/api/game/reset', (_req, res) => {
    // Viewers (and Demo Bot viewers) keep their city across rounds.
    const state = engine.resetRound();
    res.json({
      ok: true,
      state: {
        ...state,
        tiktok: tiktok.getStatus(),
        simulation: simulator.getStatus()
      }
    });
  });

  async function close() {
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
    getFullState,
    close
  };
}

// Start server when executed directly via `node server/index.js`
const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  const port = Number.parseInt(process.env.PORT || '3000', 10);
  const host = process.env.HOST || '0.0.0.0';
  const instance = createAppServer();

  instance.server.listen(port, host, () => {
    const addr = instance.server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    console.log('');
    console.log(`  🏙️  Şehirler Yarışıyor v${APP_VERSION} — TikTok Live Türkiye Haritası`);
    console.log(`  ▶  Stüdyo (16:9):   http://localhost:${actualPort}`);
    console.log(`  ▶  TikTok (9:16):   http://localhost:${actualPort}/?layout=9x16`);
    console.log(`  ▶  OBS Overlay:     http://localhost:${actualPort}/?layout=9x16&obs=1&bg=transparent`);
    console.log(`  ▶  Demo Bot Modu:   http://localhost:${actualPort}/?demo=1`);
    console.log('');
  });

  const shutdown = async () => {
    await instance.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
