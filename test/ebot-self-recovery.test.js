import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageHandler } from '../src/events/message-handler.js';

const TEST_CODE = 'TEST_ONLY_RECOVERY_CODE';
const BOT_PN = '6281234567890@s.whatsapp.net';

function fixture({ mode = 'public', recoveryCode = TEST_CODE } = {}) {
  let accessMode = { mode, ebotEnabled: mode !== 'public' };
  const writes = [];
  const replies = [];
  const app = {
    config: { prefix: '.', prefixes: ['.'], ebotRecoveryCode: recoveryCode },
    logger: { info() {}, warn() {}, error() {} },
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
    async sendMessage(chatId, content, options) {
      replies.push({ chatId, content, options });
      return { key: { id: 'recovery-response' } };
    }
  };
  return { app, sock, handler: new MessageHandler(app), getAccessMode: () => accessMode, writes, replies };
}

function botSelfMessage(text, id = 'ebot-recovery') {
  return {
    key: { id, remoteJid: BOT_PN, fromMe: true },
    message: { conversation: text }
  };
}

test('validated Ebot recovery restores SELF mode and re-enables Ebot from PUBLIC mode', async () => {
  const state = fixture({ mode: 'public' });
  await state.handler.handleMessage(state.sock, botSelfMessage(TEST_CODE));

  assert.equal(state.getAccessMode().mode, 'self');
  assert.equal(state.getAccessMode().ebotEnabled, true);
  assert.equal(state.writes.length, 1);
  assert.equal(state.replies.length, 1);
  assert.match(state.replies[0].content.text, /Mode: SELF/);
  assert.match(state.replies[0].content.text, /Ebot: ACTIVE/);
  assert.match(state.replies[0].content.text, /Akses pengguna umum: DITUTUP/);
});

test('ordinary Ebot self-chat messages remain blocked while mode is PUBLIC', async () => {
  const state = fixture({ mode: 'public' });
  await state.handler.handleMessage(state.sock, botSelfMessage('hello'));

  assert.equal(state.getAccessMode().mode, 'public');
  assert.equal(state.getAccessMode().ebotEnabled, false);
  assert.equal(state.writes.length, 0);
  assert.equal(state.replies.length, 0);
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
  assert.equal(state.replies.length, 0);
});

test('recovery is disabled when no local secret is configured', async () => {
  const state = fixture({ mode: 'public', recoveryCode: '' });
  await state.handler.handleMessage(state.sock, botSelfMessage(TEST_CODE));

  assert.equal(state.getAccessMode().mode, 'public');
  assert.equal(state.getAccessMode().ebotEnabled, false);
  assert.equal(state.writes.length, 0);
  assert.equal(state.replies.length, 0);
});
