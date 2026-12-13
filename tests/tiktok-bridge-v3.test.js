import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import * as proto from 'tiktok-live-proto/v3';
import { TikTokBridge } from '../server/tiktok-bridge.js';
import { GameEngine } from '../server/game-engine.js';

/**
 * tiktok-live-connector 2.6 emits raw `tiktok-live-proto/v3` messages:
 * chat text is `content`, the handle is `user.displayId`, the id is
 * `user.idStr`, likes carry `count` and gifts a nested `gift`. These helpers
 * build messages exactly as the connector decodes them off the wire.
 */
function base(Message, fields) {
  return Object.assign(Message.decode(new Uint8Array()), fields);
}

function wire(Message, fields) {
  return Message.decode(Message.encode(base(Message, fields)).finish());
}

function v3User(id, handle, nickname) {
  return base(proto.User, {
    id,
    idStr: id,
    displayId: handle,
    nickname,
    avatarThumb: base(proto.ImageModel, { urlList: [`https://p16.example/${handle}.webp`] })
  });
}

const ayse = v3User('7001', 'ayse_35', 'Ayşe');

describe('TikTokBridge: tiktok-live-connector 2.6 (proto v3) messages', () => {
  it('reads chat comments (content, displayId, idStr)', () => {
    const bridge = new TikTokBridge();
    const chat = wire(proto.WebcastChatMessage, { content: 'İzmir', user: ayse });
    assert.deepEqual(bridge.extractChatPayload(chat), {
      userId: '7001',
      username: 'ayse_35',
      nickname: 'Ayşe',
      avatarUrl: 'https://p16.example/ayse_35.webp',
      text: 'İzmir'
    });
  });

  it('reads likes (count = batch size, never total), follows and shares', () => {
    const bridge = new TikTokBridge();
    const like = wire(proto.WebcastLikeMessage, { count: 15, total: '9000', user: ayse });
    assert.deepEqual(bridge.extractSocialPayload('like', like), {
      type: 'like',
      userId: '7001',
      username: 'ayse_35',
      nickname: 'Ayşe',
      avatarUrl: 'https://p16.example/ayse_35.webp',
      count: 15
    });
    const follow = wire(proto.WebcastSocialMessage, { user: ayse, action: '1' });
    assert.equal(bridge.extractSocialPayload('follow', follow).username, 'ayse_35');
  });

  it('reads LIVE entries (member action 1 = joined)', () => {
    const bridge = new TikTokBridge();
    const joined = wire(proto.WebcastMemberMessage, { user: ayse, action: 1, memberCount: 40 });
    assert.equal(bridge.extractMemberPayload(joined).username, 'ayse_35');
    const subscribed = wire(proto.WebcastMemberMessage, { user: ayse, action: 3 });
    assert.equal(bridge.extractMemberPayload(subscribed), null);
  });

  it('reads gifts (nested gift name / diamonds / type) and keeps streak deltas', () => {
    const bridge = new TikTokBridge();
    const rose = base(proto.Gift, { id: '5655', name: 'Rose', diamondCount: 1, type: 1 });
    const streak = (repeatCount, repeatEnd) =>
      wire(proto.WebcastGiftMessage, { giftId: '5655', repeatCount, repeatEnd, groupId: '99', user: ayse, gift: rose });

    const first = bridge.processGiftPayload(streak(1, 0));
    assert.equal(first.username, 'ayse_35');
    assert.equal(first.userId, '7001');
    assert.equal(first.giftName, 'Rose');
    assert.equal(first.diamondCount, 1);
    assert.equal(first.repeatCount, 1);
    assert.equal(bridge.processGiftPayload(streak(4, 0)).repeatCount, 3);
    assert.equal(bridge.processGiftPayload(streak(4, 0)), null); // duplicate
    assert.equal(bridge.processGiftPayload(streak(5, 1)).repeatCount, 1);
    assert.equal(bridge.streakTracker.size, 0);

    // Room gift list (enableExtendedGiftInfo) fills a missing name.
    const lion = wire(proto.WebcastGiftMessage, { giftId: '6369', repeatCount: 1, repeatEnd: 1, user: ayse });
    lion.extendedGiftInfo = { id: 6369, name: 'Lion', diamond_count: 29999 };
    const lionPayload = bridge.processGiftPayload(lion);
    assert.equal(lionPayload.giftName, 'Lion');
    assert.equal(lionPayload.diamondCount, 29999);
  });

  it('lets live viewers join a city, like and gift through a connected bridge', async () => {
    class FakeConnection extends EventEmitter {
      async connect() {
        return { roomId: '123' };
      }
      async disconnect() {}
    }
    let connection = null;
    const logged = [];
    const bridge = new TikTokBridge({
      logger: { log: (line) => logged.push(line) },
      ConnectionClass: class extends FakeConnection {
        constructor(...args) {
          super(...args);
          connection = this;
        }
      }
    });
    const engine = new GameEngine({ autoAdvanceDelayMs: 0 });
    bridge.on('comment', (p) => engine.handleComment(p));
    bridge.on('gift', (p) => engine.handleGift(p));
    bridge.on('social', (p) => engine.handleSocial(p));
    bridge.on('member', (p) => engine.handleViewerEnter(p));
    try {
      await bridge.connect('yayinci');
      connection.emit('chat', wire(proto.WebcastChatMessage, { content: 'İzmir', user: ayse }));
      assert.equal(engine.getPlayers().total, 1);
      assert.equal(engine.getPlayers().players[0].cityName, 'İzmir');

      connection.emit('like', wire(proto.WebcastLikeMessage, { count: 100, total: '100', user: ayse }));
      const rose = base(proto.Gift, { id: '5655', name: 'Rose', diamondCount: 1, type: 1 });
      connection.emit(
        'gift',
        wire(proto.WebcastGiftMessage, { giftId: '5655', repeatCount: 2, repeatEnd: 1, groupId: '1', user: ayse, gift: rose })
      );
      const izmir = engine.getSnapshot().cities['35'];
      // First like of the round +1, 100 city likes +1, 2 roses +2.
      assert.equal(izmir.houses, 4);

      // The server window shows the first event of each kind, once.
      connection.emit('chat', wire(proto.WebcastChatMessage, { content: 'Ankara', user: ayse }));
      assert.equal(logged.length, 3);
      assert.match(logged[0], /ilk yorum geldi: @ayse_35: İzmir/);

      // WebcastEvent.MEMBER is wired: a LIVE entry reaches the audience log.
      connection.emit('member', wire(proto.WebcastMemberMessage, { user: ayse, action: 1, memberCount: 40 }));
      assert.equal(engine.getViewers({}).viewers[0]?.username, 'ayse_35');
      assert.equal(engine.getViewers({}).viewers[0]?.visits, 1);
    } finally {
      await bridge.disconnect({ silent: true });
      engine.destroy();
    }
  });
});
