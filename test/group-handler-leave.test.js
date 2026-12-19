import test from 'node:test';
import assert from 'node:assert/strict';
import { GroupEventHandler } from '../src/events/group-handler.js';

test('member departure uses leave renderer and never calls welcome renderer', async () => {
  const group = { subject: 'Nexora Lab', welcome: true, participants: [] };
  const calls = { welcome: 0, leave: 0, sent: null };
  const user = { name: 'ke vsoft', xp: 0, totalMessages: 12, points: 3 };
  const app = {
    config: { publicBaseUrl: '' },
    publicBaseUrl: '',
    cloudflareTunnel: { enabled: true },
    logger: { debug() {} },
    groups: {
      get() { return group; },
      async ensure() { return group; },
      async updateParticipants() {}
    },
    databases: {
      get(name) {
        if (name === 'users') return { get() { return user; } };
        if (name === 'jid-mappings') return { async set() {} };
        throw new Error('Unexpected database: ' + name);
      }
    },
    canvas: {
      async welcome() { calls.welcome++; return Buffer.from('welcome'); },
      async leave(payload) {
        calls.leave++;
        assert.equal(payload.name, 'ke vsoft');
        assert.equal(payload.jid, '6285878003200@s.whatsapp.net');
        assert.equal(payload.totalMessages, 12);
        assert.equal(payload.points, 3);
        return Buffer.from('leave-card');
      }
    }
  };
  const sock = {
    async profilePictureUrl() { throw new Error('photo unavailable'); },
    async sendMessage(chatId, content) {
      calls.sent = { chatId, content };
      return {};
    }
  };
  const handler = new GroupEventHandler(app);

  await handler.participantsUpdate(sock, {
    id: '120363012345678901@g.us',
    action: 'remove',
    participants: ['6285878003200@s.whatsapp.net']
  });

  assert.equal(calls.leave, 1);
  assert.equal(calls.welcome, 0);
  assert.equal(calls.sent.chatId, '120363012345678901@g.us');
  assert.deepEqual(calls.sent.content.image, Buffer.from('leave-card'));
  assert.match(calls.sent.content.caption, /telah meninggalkan grup/);
});
