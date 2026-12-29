import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageHandler } from '../src/events/message-handler.js';
import {
  EBOT_SELF_RECOVERY_TRIGGER
} from '../src/services/access-mode.js';
import {
  OCARLIZ_OFFICIAL_CHANNEL_JID,
  OCARLIZ_OFFICIAL_CHANNEL_NAME
} from '../src/services/ebot-recovery-notifier.js';

const TEST_CODE = EBOT_SELF_RECOVERY_TRIGGER;
const BOT_PN = '6281234567890@s.whatsapp.net';

function fixture({ mode = 'public', failSave = false, failChannelPost = false } = {}) {
  let accessMode = { mode, ebotEnabled: mode !== 'public' };
  const writes = [];
  const channelPosts = [];
  const privateMessages = [];
  const logs = [];
  const app = {
    config: { prefix: '.', prefixes: ['.'] },
    logger: {
      info(fields, message) { logs.push({ level: 'info', fields, message }); },
      warn(fields, message) { logs.push({ level: 'warn', fields, message }); },
      error(fields, message) { logs.push({ level: 'error', fields, message }); }
    },
    isOwner() { return false; },
    databases: {
      get(name) {
        if (name !== 'owner-config') throw new Error('Unexpected database: ' + name);
        return {
          get(key, fallback) {
            return key === 'access-mode' ? accessMode : fallback;
          },
          async set(key, value) {
            assert.equal(key, 'access-mode');
            if (failSave) throw new Error('database write failed');
            accessMode = value;
            writes.push({ key, value });
            return value;
          }
        };
      }
    }
  };
  const sock = {
    user: { id: '6281234567890:4@s.whatsapp.net', lid: '123456789012345@lid' },
    async newsletterMetadata(type, jid) {
      assert.equal(type, 'jid');
      assert.equal(jid, OCARLIZ_OFFICIAL_CHANNEL_JID);
      return { id: OCARLIZ_OFFICIAL_CHANNEL_JID, name: OCARLIZ_OFFICIAL_CHANNEL_NAME };
    },
    async sendMessage(chatId, content, options) {
      if (chatId === OCARLIZ_OFFICIAL_CHANNEL_JID) {
        if (failChannelPost) throw new Error('channel posting permission denied');
        channelPosts.push({ chatId, content, options });
      } else {
        privateMessages.push({ chatId, content, options });
      }
      return { key: { id: 'recovery-response' } };
    }
  };
  return {
    app, sock, handler: new MessageHandler(app),
    getAccessMode: () => accessMode, writes, channelPosts, privateMessages, logs
  };
}

function botSelfMessage(text, id = 'ebot-recovery') {
  return {
    key: { id, remoteJid: BOT_PN, fromMe: true },
    message: { conversation: text }
  };
}

test('validated Ebot recovery restores SELF and publishes success to the official Channel only', async () => {
  const state = fixture({ mode: 'public' });
  await state.handler.handleMessage(state.sock, botSelfMessage(TEST_CODE));

  assert.equal(state.getAccessMode().mode, 'self');
  assert.equal(state.getAccessMode().ebotEnabled, true);
  assert.equal(state.writes.length, 1);
  assert.equal(state.channelPosts.length, 1);
  assert.equal(state.channelPosts[0].chatId, OCARLIZ_OFFICIAL_CHANNEL_JID);
  assert.match(state.channelPosts[0].content.text, /RECOVERY BERHASIL/);
  assert.match(state.channelPosts[0].content.text, /Mode: SELF/);
  assert.match(state.channelPosts[0].content.text, /Akses Ebot: AKTIF/);
  assert.equal(state.privateMessages.length, 0);
  assert.equal(state.channelPosts[0].options, undefined);
});

test('ordinary Ebot self-chat messages remain blocked while mode is PUBLIC', async () => {
  const state = fixture({ mode: 'public' });
  await state.handler.handleMessage(state.sock, botSelfMessage('hello'));

  assert.equal(state.getAccessMode().mode, 'public');
  assert.equal(state.getAccessMode().ebotEnabled, false);
  assert.equal(state.writes.length, 0);
  assert.equal(state.channelPosts.length, 0);
  assert.equal(state.privateMessages.length, 0);
});

test('a human cannot restore SELF mode by sending the recovery code', async () => {
  const state = fixture({ mode: 'self' });
  const message = {
    key: { id: 'human-forged-recovery', remoteJid: '6289999999999@s.whatsapp.net', fromMe: false },
    message: { conversation: TEST_CODE }
  };
  await state.handler.handleMessage(state.sock, message);

  assert.equal(state.getAccessMode().mode, 'self');
  assert.equal(state.getAccessMode().ebotEnabled, true);
  assert.equal(state.writes.length, 0);
  assert.equal(state.channelPosts.length, 0);
  assert.equal(state.privateMessages.length, 0);
});

test('failed access-mode persistence publishes a failure notification to the official Channel', async () => {
  const state = fixture({ mode: 'public', failSave: true });
  await state.handler.handleMessage(state.sock, botSelfMessage(TEST_CODE));

  assert.equal(state.getAccessMode().mode, 'public');
  assert.equal(state.getAccessMode().ebotEnabled, false);
  assert.equal(state.channelPosts.length, 1);
  assert.match(state.channelPosts[0].content.text, /RECOVERY GAGAL/);
  assert.match(state.channelPosts[0].content.text, /tidak dapat dipastikan tersimpan/);
  assert.equal(state.privateMessages.length, 0);
});

test('Channel posting failure does not misreport a persisted recovery as failed', async () => {
  const state = fixture({ mode: 'public', failChannelPost: true });
  await state.handler.handleMessage(state.sock, botSelfMessage(TEST_CODE));

  assert.equal(state.getAccessMode().mode, 'self');
  assert.equal(state.getAccessMode().ebotEnabled, true);
  assert.equal(state.writes.length, 1);
  assert.equal(state.channelPosts.length, 0);
  assert.equal(state.privateMessages.length, 0);
  assert.ok(state.logs.some(entry => entry.message === 'Ebot recovery Channel notification failed'));
});


test('official Channel notification accepts a renamed display name when the configured JID matches', async () => {
  const state = fixture({ mode: 'public' });
  const originalMetadata = state.sock.newsletterMetadata;
  state.sock.newsletterMetadata = async (type, jid) => {
    const metadata = await originalMetadata(type, jid);
    return { ...metadata, name: 'OCARLIZ BOT Official Channel' };
  };

  await state.handler.handleMessage(state.sock, botSelfMessage(TEST_CODE));

  assert.equal(state.getAccessMode().mode, 'self');
  assert.equal(state.channelPosts.length, 1);
  assert.equal(state.channelPosts[0].chatId, OCARLIZ_OFFICIAL_CHANNEL_JID);
  assert.match(state.channelPosts[0].content.text, /RECOVERY BERHASIL/);
  assert.equal(state.privateMessages.length, 0);
});
