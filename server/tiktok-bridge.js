import { EventEmitter } from 'node:events';
import {
  TikTokLiveConnection,
  WebcastEvent,
  ControlEvent
} from 'tiktok-live-connector';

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
   * Normalizes a TikTok chat event payload from v2.x (nested user) or v1.x (flat) formats.
   */
  extractChatPayload(data) {
    if (!data) return null;
    const user = data.user || {};
    const username = user.uniqueId || data.uniqueId || 'izleyici';
    const userId = String(user.userId || data.userId || username);
    const nickname = user.nickname || data.nickname || username;
    const avatarUrl =
      user.profilePicture?.urls?.[0] ||
      data.profilePictureUrl ||
      null;
    const text = typeof data.comment === 'string' ? data.comment : '';
    return { userId, username, nickname, avatarUrl, text };
  }

  /**
   * Normalizes like / follow / share payloads (`WebcastLikeMessage`,
   * `WebcastSocialMessage`). Likes arrive in batches: `likeCount` is the
   * number of likes in this batch, never the room total.
   */
  extractSocialPayload(type, data) {
    if (!data) return null;
    const user = data.user || {};
    const username = user.uniqueId || data.uniqueId || null;
    if (!username) return null;
    const userId = String(user.userId || data.userId || username);
    const nickname = user.nickname || data.nickname || username;
    const avatarUrl =
      user.profilePicture?.urls?.[0] ||
      data.profilePictureUrl ||
      null;
    let count = 1;
    if (type === 'like') {
      count = Math.max(0, Math.round(Number(data.likeCount ?? 1) || 0));
      if (count <= 0) return null;
    }
    return { type, userId, username, nickname, avatarUrl, count };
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

    const user = data.user || {};
    const giftDetails = data.giftDetails || data.extendedGiftInfo || {};

    const username = user.uniqueId || data.uniqueId || 'izleyici';
    const userId = String(user.userId || data.userId || username);
    const nickname = user.nickname || data.nickname || username;
    const avatarUrl =
      user.profilePicture?.urls?.[0] ||
      data.profilePictureUrl ||
      null;

    const giftId = data.giftId ?? giftDetails.id ?? null;
    const giftName = giftDetails.giftName || giftDetails.name || data.giftName || 'TikTok Hediyesi';
    const diamondCount = Number(
      giftDetails.diamondCount ?? data.diamondCount ?? 1
    );
    const giftType = Number(data.giftType ?? giftDetails.giftType ?? 0);
    const repeatCount = Math.max(1, Number(data.repeatCount ?? 1));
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

    const conn = new this.ConnectionClass(cleanUsername, {
      processInitialData: false,
      enableExtendedGiftInfo: true,
      requestPollingIntervalMs: 1000
    });
    this.connection = conn;

    conn.on(WebcastEvent.CHAT, (data) => {
      const payload = this.extractChatPayload(data);
      if (payload && payload.text) {
        this.emit('comment', payload);
      }
    });

    conn.on(WebcastEvent.GIFT, (data) => {
      const payload = this.processGiftPayload(data);
      if (payload) {
        this.emit('gift', payload);
      }
    });

    conn.on(WebcastEvent.LIKE, (data) => {
      const payload = this.extractSocialPayload('like', data);
      if (payload) this.emit('social', payload);
    });

    conn.on(WebcastEvent.FOLLOW, (data) => {
      const payload = this.extractSocialPayload('follow', data);
      if (payload) this.emit('social', payload);
    });

    conn.on(WebcastEvent.SHARE, (data) => {
      const payload = this.extractSocialPayload('share', data);
      if (payload) this.emit('social', payload);
    });

    conn.on(WebcastEvent.STREAM_END, () => {
      this._setStatus({
        state: 'disconnected',
        roomId: null,
        message: `@${cleanUsername} yayını sona erdi.`
      });
    });

    conn.on(ControlEvent.DISCONNECTED, () => {
      if (this.connection === conn) {
        this.connection = null;
        this.streakTracker.clear();
        if (this.status.state !== 'error') {
          this._setStatus({
            state: 'disconnected',
            roomId: null,
            message: 'Bağlantı kesildi.'
          });
        }
      }
    });

    conn.on(ControlEvent.ERROR, (err) => {
      const reason = err?.info || err?.message || 'TikTok bağlantı hatası';
      this._setStatus({
        state: 'error',
        message: String(reason)
      });
    });

    try {
      const state = await conn.connect();
      const roomId = state?.roomId ? String(state.roomId) : null;
      this._setStatus({
        state: 'connected',
        username: cleanUsername,
        roomId,
        message: `@${cleanUsername} yayınına bağlandı.`
      });
      return this.getStatus();
    } catch (err) {
      if (this.connection === conn) {
        this.connection = null;
      }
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
