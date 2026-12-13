/**
 * WebSocket Client & REST API Wrapper for Şehirler Yarışıyor
 *
 * - Connects to ws(s)://window.location.host with automatic exponential backoff.
 * - Fetches initial snapshot via GET /api/state for immediate first paint.
 * - Reports transport status ("connecting" | "connected" | "reconnecting" | "offline")
 *   so the UI can display a clean offline fallback banner if the server drops.
 */

export class GameWSClient {
  constructor({ onEvent, onConnectionChange } = {}) {
    this.onEvent = typeof onEvent === "function" ? onEvent : () => {};
    this.onConnectionChange =
      typeof onConnectionChange === "function" ? onConnectionChange : () => {};

    this.ws = null;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.pingTimer = null;
    this.closedIntentionally = false;
    this.transportStatus = "connecting";
  }

  async start() {
    this.closedIntentionally = false;
    this._setTransportStatus("connecting");

    // Fetch initial snapshot right away for fast first paint
    try {
      const snapshot = await this.fetchState();
      if (snapshot) {
        this.onEvent("state:sync", snapshot);
      }
    } catch {
      this._setTransportStatus("offline");
    }

    this._connectSocket();
  }

  stop() {
    this.closedIntentionally = true;
    clearTimeout(this.reconnectTimer);
    clearInterval(this.pingTimer);
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
  }

  requestSync() {
    this._send({ type: "request:sync" });
  }

  _setTransportStatus(status) {
    if (this.transportStatus === status) return;
    this.transportStatus = status;
    this.onConnectionChange(status);
  }

  _connectSocket() {
    if (this.closedIntentionally || typeof window === "undefined") return;
    if (!window.location || !window.location.host) {
      this._setTransportStatus("offline");
      return;
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}`;

    try {
      this.ws = new WebSocket(wsUrl);
    } catch {
      this._scheduleReconnect();
      return;
    }

    this.ws.addEventListener("open", () => {
      this.reconnectAttempts = 0;
      this._setTransportStatus("connected");
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        this._send({ type: "ping" });
      }, 25000);
    });

    this.ws.addEventListener("message", (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return; // Ignore malformed frames
      }
      if (!msg || typeof msg.type !== "string") return;
      try {
        this.onEvent(msg.type, msg.data);
      } catch (err) {
        // Keep the socket alive, but never hide UI handler bugs.
        console.error(`[ws] "${msg.type}" işlenirken hata:`, err);
      }
    });

    this.ws.addEventListener("close", () => {
      clearInterval(this.pingTimer);
      this.ws = null;
      if (!this.closedIntentionally) {
        this._scheduleReconnect();
      }
    });

    this.ws.addEventListener("error", () => {
      // 'close' event will follow and schedule backoff reconnect
    });
  }

  _scheduleReconnect() {
    this.reconnectAttempts += 1;
    const delayMs = Math.min(15000, 1000 * Math.pow(2, Math.min(this.reconnectAttempts - 1, 4)));
    this._setTransportStatus(this.reconnectAttempts >= 3 ? "offline" : "reconnecting");

    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this._connectSocket();
    }, delayMs);
  }

  _send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  _adminHeaders() {
    try {
      const token = localStorage.getItem("sy_admin_token");
      return token ? { "X-Admin-Token": token } : {};
    } catch {
      return {};
    }
  }

  async _requestJson(url, options = {}) {
    const res = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...this._adminHeaders(),
        ...(options.headers || {}),
      },
    });
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (!res.ok) {
      const msg = (body && (body.error || body.message)) || `HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      err.body = body;
      if ((res.status === 401 || res.status === 403) && typeof this.onControlDenied === "function") {
        this.onControlDenied(msg);
      }
      throw err;
    }
    return body;
  }

  fetchState() {
    return this._requestJson("/api/state", { method: "GET" });
  }

  connectTikTok(username) {
    return this._requestJson("/api/tiktok/connect", {
      method: "POST",
      body: JSON.stringify({ username }),
    });
  }

  disconnectTikTok() {
    return this._requestJson("/api/tiktok/disconnect", {
      method: "POST",
      body: JSON.stringify({}),
    });
  }

  // `userId` (optional): the viewer's TikTok id, so actions from the admin
  // panel land on the same viewer instead of creating a username-only copy.
  simulateComment({ username, text, userId }) {
    const payload = { username, text };
    if (userId) payload.userId = userId;
    return this._requestJson("/api/simulate/comment", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  simulateGift({ username, giftId, repeatCount = 1, cityCode = "", userId }) {
    const payload = { username, giftId, repeatCount: Number(repeatCount) || 1 };
    if (cityCode) payload.cityCode = cityCode;
    if (userId) payload.userId = userId;
    return this._requestJson("/api/simulate/gift", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  simulateEnter({ username, nickname, userId }) {
    const payload = { username };
    if (nickname) payload.nickname = nickname;
    if (userId) payload.userId = userId;
    return this._requestJson("/api/simulate/enter", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  simulateSocial({ username, type, count = 1, userId }) {
    const payload = { username, type, count: Number(count) || 1 };
    if (userId) payload.userId = userId;
    return this._requestJson("/api/simulate/social", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  setDemoBot({ enabled, speed }) {
    const payload = {};
    if (typeof enabled === "boolean") payload.enabled = enabled;
    if (speed) payload.speed = speed;
    return this._requestJson("/api/simulate/bot", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  configureTimer({ durationSec, running, finishNow, autoRestart } = {}) {
    const payload = {};
    if (typeof autoRestart === "boolean") payload.autoRestart = autoRestart;
    if (durationSec !== undefined) payload.durationSec = Number(durationSec);
    if (typeof running === "boolean") payload.running = running;
    if (finishNow === true) payload.finishNow = true;
    return this._requestJson("/api/game/timer", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  resetGame() {
    return this._requestJson("/api/game/reset", {
      method: "POST",
      body: JSON.stringify({}),
    });
  }
}
