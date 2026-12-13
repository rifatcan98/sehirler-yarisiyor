import { EventEmitter } from 'node:events';
import {
  TikTokLiveConnection,
  WebcastEvent,
  ControlEvent
} from 'tiktok-live-connector';

const nonEmpty = (...values) => {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value) !== '' && String(value) !== '0') return String(value);
  }
  return null;
};

/**
 * Reads the sender of a TikTok message in every shape the connector has used:
 * - tiktok-live-connector 2.6+ (raw `tiktok-live-proto/v3`): `user.displayId`
 *   (handle), `user.idStr` / `user.id`, `user.avatarThumb.urlList`;
 * - older 2.x (proto v2): `user.uniqueId`, `user.userId`,
 *   `user.profilePicture.urls`;
 * - legacy / flat (`WebcastPushConnection`): `uniqueId`, `userId`,
 *   `profilePictureUrl` on the message itself.
 * Returns `{ userId, username, nickname, avatarUrl }`; `username` is null
 * when the message carries no sender.
 */
export function extractTikTokUser(data) {
  const user = data?.user || {};
  const username = nonEmpty(user.displayId, user.uniqueId, data?.uniqueId);
  const userId = nonEmpty(user.idStr, user.id, user.userId, data?.userId) || username;
  const nickname = nonEmpty(user.nickname, data?.nickname) || username;
  const avatarUrl =
    user.avatarThumb?.urlList?.[0] ||
    user.avatarMedium?.urlList?.[0] ||
    user.profilePicture?.urls?.[0] ||
    data?.profilePictureUrl ||
    null;
  return { userId, username, nickname, avatarUrl };
}

/**
 * Clean wrapper around tiktok-live-connector v2.x with:
 * - Graceful connect/disconnect and error status reporting
 * - Streak-delta deduplication for streakable gifts (giftType === 1)
 *   so live animations fire smoothly without double-counting coins/houses.
 */
export class TikTokBridge extends EventEmitter {
  constructor(options = {}) {
    super();
    this.ConnectionClass = options.ConnectionClass || TikTokLiveConnection;
    this.connection = null;
    this.status = {
      state: 'disconnected', // 'disconnected' | 'connecting' | 'connected' | 'error'
      username: null,
      roomId: null,
      message: 'Bağlı değil',
      updatedAt: Date.now()
    };

    // Tracks streak repeat counts per (userId:giftId:groupId)
    /** @type {Map<string, { lastRepeatCount: number, updatedAt: number }>} */
    this.streakTracker = new Map();
    this.streakTtlMs = options.streakTtlMs ?? 60_000;
    // Prints the first comment / gift / like of a connection to the server
    // window, so the streamer can see that TikTok events really arrive.
    this.logger = options.logger === undefined ? console : options.logger;
    this._seenEventTypes = new Set();
  }

  _logFirst(type, text) {
    if (!this.logger || this._seenEventTypes.has(type)) return;
    this._seenEventTypes.add(type);
    this.logger.log(`  ✅ TikTok'tan ilk ${text}`);
  }

  getStatus() {
    return { ...this.status };
  }

  _setStatus(patch) {
    this.status = {
      ...this.status,
      ...patch,
      updatedAt: Date.now()
    };
    this.emit('status', this.getStatus());
  }

  _pruneStaleStreaks(now) {
    for (const [key, entry] of this.streakTracker.entries()) {
      if (now - entry.updatedAt > this.streakTtlMs) {
        this.streakTracker.delete(key);
      }
    }
  }

  /**
   * Normalizes a TikTok chat event payload. The text is `content` in
   * tiktok-live-connector 2.6+ (proto v3) and `comment` in older versions.
   */
  extractChatPayload(data) {
    if (!data) return null;
    const { userId, username, nickname, avatarUrl } = extractTikTokUser(data);
    const rawText = typeof data.content === 'string' && data.content ? data.content : data.comment;
    const text = typeof rawText === 'string' ? rawText : '';
    const name = username || 'izleyici';
    return { userId: userId || name, username: name, nickname: nickname || name, avatarUrl, text };
  }

  /**
   * Normalizes like / follow / share payloads (`WebcastLikeMessage`,
   * `WebcastSocialMessage`). Likes arrive in batches: the batch size is
   * `count` (proto v3) or `likeCount` (older), never the room total
   * (`total` / `totalLikeCount`).
   */
  extractSocialPayload(type, data) {
    if (!data) return null;
    const { userId, username, nickname, avatarUrl } = extractTikTokUser(data);
    if (!username) return null;
    let count = 1;
    if (type === 'like') {
      count = Math.max(0, Math.round(Number(data.likeCount ?? data.count ?? 1) || 0));
      if (count <= 0) return null;
    }
    return { type, userId, username, nickname, avatarUrl, count };
  }

  /**
   * A viewer entered the LIVE (`WebcastMemberMessage`). Only `action` 1
   * (joined) counts; subscriptions and other member actions are ignored.
   */
  extractMemberPayload(data) {
    if (!data) return null;
    const action = Number(data.action ?? data.actionId ?? 1);
    if (action !== 1) return null;
    const { userId, username, nickname, avatarUrl } = extractTikTokUser(data);
    if (!username) return null;
    return { userId, username, nickname, avatarUrl };
  }

  /**
   * Normalizes and deduplicates a TikTok gift event payload.
   * For streakable gifts (giftType === 1), returns only the positive delta
   * since the last processed repeatCount, or null if delta <= 0.
   */
  processGiftPayload(data) {
    if (!data) return null;
    const now = Date.now();
    this._pruneStaleStreaks(now);

    // proto v3 nests the gift in `gift`; older versions used `giftDetails`;
    // `extendedGiftInfo` is the room gift list entry (enableExtendedGiftInfo).
    const sender = extractTikTokUser(data);
    const username = sender.username || 'izleyici';
    const userId = sender.userId || username;
    const nickname = sender.nickname || username;
    const avatarUrl = sender.avatarUrl;
    const details = data.gift && typeof data.gift === 'object' ? data.gift : {};
    const legacyDetails = data.giftDetails || {};
    const extended = data.extendedGiftInfo || {};
    const firstNumber = (...values) => {
      for (const value of values) {
        const n = Number(value);
        if (value !== undefined && value !== null && value !== '' && Number.isFinite(n) && n > 0) return n;
      }
      return null;
    };

    const giftId = nonEmpty(data.giftId, details.id, legacyDetails.id, extended.id);
    const giftName =
      nonEmpty(details.name, legacyDetails.giftName, legacyDetails.name, extended.name, data.giftName) ||
      'TikTok Hediyesi';
    const diamondCount =
      firstNumber(
        details.diamondCount,
        legacyDetails.diamondCount,
        extended.diamondCount,
        extended.diamond_count,
        data.diamondCount
      ) ?? 1;
    const giftType =
      firstNumber(data.giftType, details.type, legacyDetails.giftType, extended.type, extended.giftType) ?? 0;
    const repeatCount = Math.max(1, Math.round(Number(data.repeatCount)) || 1);
    const repeatEnd = Boolean(data.repeatEnd);
    const groupId = String(data.groupId ?? 'default');

    let delta = repeatCount;

    if (giftType === 1) {
      const streakKey = `${userId}:${giftId ?? giftName}:${groupId}`;
      const previous = this.streakTracker.get(streakKey);
      const lastCount = previous ? previous.lastRepeatCount : 0;
      delta = repeatCount - lastCount;

      if (repeatEnd) {
        this.streakTracker.delete(streakKey);
      } else if (delta > 0) {
        this.streakTracker.set(streakKey, {
          lastRepeatCount: repeatCount,
          updatedAt: now
        });
      }

      if (delta <= 0) {
        return null;
      }
    }

    return {
      userId,
      username,
      nickname,
      avatarUrl,
      giftId,
      giftName,
      diamondCount,
      repeatCount: delta
    };
  }

  async connect(rawUsername) {
    const cleanUsername = String(rawUsername || '')
      .trim()
      .replace(/^@+/, '');

    if (!cleanUsername) {
      const err = new Error('Geçerli bir TikTok kullanıcı adı gerekli.');
      this._setStatus({
        state: 'error',
        username: null,
        roomId: null,
        message: err.message
      });
      throw err;
    }

    await this.disconnect({ silent: true });

    this._setStatus({
      state: 'connecting',
      username: cleanUsername,
      roomId: null,
      message: `@${cleanUsername} canlı yayınına bağlanılıyor...`
    });

    this._seenEventTypes.clear();
    const conn = new this.ConnectionClass(cleanUsername, {
      processInitialData: false,
      enableExtendedGiftInfo: true,
      requestPollingIntervalMs: 1000
    });
    this.connection = conn;

    // Every listener only acts while `conn` is still the current connection:
    // after a reconnect or disconnect the old one may keep emitting (or
    // finish connecting) and must not touch the new connection's state.
    // Listeners are not removed: an 'error' emitted with none attached
    // would throw and take the whole server down.
    const isCurrent = () => this.connection === conn;
    const on = (event, handler) => {
      conn.on(event, (...args) => {
        if (isCurrent()) handler(...args);
      });
    };

    on(WebcastEvent.CHAT, (data) => {
      const payload = this.extractChatPayload(data);
      if (payload && payload.text) {
        this._logFirst('chat', `yorum geldi: @${payload.username}: ${payload.text.slice(0, 60)}`);
        this.emit('comment', payload);
      }
    });

    on(WebcastEvent.GIFT, (data) => {
      const payload = this.processGiftPayload(data);
      if (payload) {
        this._logFirst('gift', `hediye geldi: @${payload.username} → ${payload.giftName} ×${payload.repeatCount}`);
        this.emit('gift', payload);
      }
    });

    on(WebcastEvent.MEMBER, (data) => {
      const payload = this.extractMemberPayload(data);
      if (payload) {
        this._logFirst('member', `izleyici girişi: @${payload.username}`);
        this.emit('member', payload);
      }
    });

    on(WebcastEvent.LIKE, (data) => {
      const payload = this.extractSocialPayload('like', data);
      if (payload) {
        this._logFirst('like', `beğeni geldi: @${payload.username} (${payload.count})`);
        this.emit('social', payload);
      }
    });

    on(WebcastEvent.FOLLOW, (data) => {
      const payload = this.extractSocialPayload('follow', data);
      if (payload) this.emit('social', payload);
    });

    on(WebcastEvent.SHARE, (data) => {
      const payload = this.extractSocialPayload('share', data);
      if (payload) this.emit('social', payload);
    });

    on(WebcastEvent.STREAM_END, () => {
      this._setStatus({
        state: 'disconnected',
        roomId: null,
        message: `@${cleanUsername} yayını sona erdi.`
      });
    });

    on(ControlEvent.DISCONNECTED, () => {
      this.connection = null;
      this.streakTracker.clear();
      if (this.status.state !== 'error') {
        this._setStatus({
          state: 'disconnected',
          roomId: null,
          message: 'Bağlantı kesildi.'
        });
      }
    });

    on(ControlEvent.ERROR, (err) => {
      const reason = err?.info || err?.message || 'TikTok bağlantı hatası';
      this._setStatus({
        state: 'error',
        message: String(reason)
      });
    });

    try {
      const state = await conn.connect();
      if (!isCurrent()) {
        // A newer connect() or a disconnect() took over while this one was
        // still connecting: close it and leave the current status alone.
        conn.disconnect?.().catch?.(() => {});
        throw new Error(`@${cleanUsername} bağlantısı iptal edildi (yeni bağlantı başlatıldı).`);
      }
      const roomId = state?.roomId ? String(state.roomId) : null;
      this._setStatus({
        state: 'connected',
        username: cleanUsername,
        roomId,
        message: `@${cleanUsername} yayınına bağlandı.`
      });
      return this.getStatus();
    } catch (err) {
      if (!isCurrent()) throw err;
      this.connection = null;
      const message =
        err?.message ||
        `@${cleanUsername} yayınına bağlanılamadı (yayın kapalı olabilir).`;
      this._setStatus({
        state: 'error',
        username: cleanUsername,
        roomId: null,
        message
      });
      throw err;
    }
  }

  async disconnect({ silent = false } = {}) {
    const conn = this.connection;
    this.connection = null;
    this.streakTracker.clear();

    if (conn) {
      try {
        await conn.disconnect();
      } catch {
        // Ignore disconnect cleanup errors
      }
    }

    if (!silent) {
      this._setStatus({
        state: 'disconnected',
        username: null,
        roomId: null,
        message: 'Bağlı değil'
      });
    }

    return this.getStatus();
  }
}
