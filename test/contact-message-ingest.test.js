import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageHandler } from '../src/events/message-handler.js';

function appFixture(mode = 'self') {
  const captured = [];
  const ensuredGroups = [];
  const app = {
    config: { prefix: '.', prefixes: ['.'] },
    logger: { error() {} },
    isOwner() { return false; },
    contacts: {
      async upsert(identity, options) { captured.push({ identity, options }); }
    },
    groups: {
      async ensure(sock, chatId) {
        ensuredGroups.push(chatId);
        return { id: chatId, participants: [] };
      }
    },
    databases: {
      get(name) {
        if (name === 'owner-config') return {
          get(key, fallback) {
            if (key === 'access-mode') return { mode, ebotEnabled: true };
            return fallback;
          }
        };
        throw new Error('Unexpected database: ' + name);
      }
    }
  };
  return { app, captured, ensuredGroups };
}

test('private contacts are indexed before the access-mode gate', async () => {
  const { app, captured } = appFixture('self');
  const handler = new MessageHandler(app);
  await handler.handleMessage({}, {
    key: { id: 'private-1', remoteJid: '6281111111111@s.whatsapp.net' },
    pushName: 'Private Contact',
    message: { conversation: 'hello' }
  });

  assert.equal(captured.length, 1);
  assert.equal(captured[0].identity.id, '6281111111111@s.whatsapp.net');
  assert.equal(captured[0].options.source, 'private');
});

test('group metadata and member identity are indexed before the access-mode gate', async () => {
  const { app, captured, ensuredGroups } = appFixture('self');
  const handler = new MessageHandler(app);
  const groupId = '120363000000000001@g.us';
  await handler.handleMessage({}, {
    key: {
      id: 'group-1',
      remoteJid: groupId,
      participant: '123456789012345@lid',
      participantAlt: '6282222222222@s.whatsapp.net'
    },
    pushName: 'Group Member',
    message: { conversation: 'hello group' }
  });

  assert.deepEqual(ensuredGroups, [groupId]);
  assert.equal(captured.length, 1);
  assert.equal(captured[0].identity.id, '6282222222222@s.whatsapp.net');
  assert.equal(captured[0].identity.phoneNumber, '6282222222222@s.whatsapp.net');
  assert.equal(captured[0].options.source, 'group');
  assert.equal(captured[0].options.groupId, groupId);
});
