import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessInMode, isEbotSelfMessage, isEbotGroupMessage, isEbotGroupMuteControl } from '../src/services/access-mode.js';

test('self mode allows owner and explicitly enabled ebot only', () => {
  assert.equal(canAccessInMode({ mode: 'self', isOwner: true }), true);
  assert.equal(canAccessInMode({ mode: 'self', isEbot: true, ebotEnabled: true }), true);
  assert.equal(canAccessInMode({ mode: 'self', isEbot: true, ebotEnabled: false }), false);
  assert.equal(canAccessInMode({ mode: 'self' }), false);
});

test('public mode allows users and owner but always blocks ebot', () => {
  assert.equal(canAccessInMode({ mode: 'public', isOwner: true, isEbot: true }), true);
  assert.equal(canAccessInMode({ mode: 'public' }), true);
  assert.equal(canAccessInMode({ mode: 'public', isEbot: true, ebotEnabled: true }), false);
});

test('only fromMe self-chat messages from the bot account are ebot messages', () => {
  const sock = { user: { id: '6281234567890:4@s.whatsapp.net', lid: '123456789012345@lid' } };
  assert.equal(isEbotSelfMessage({ key: { fromMe: true, remoteJid: '6281234567890@s.whatsapp.net' } }, sock), true);
  assert.equal(isEbotSelfMessage({ key: { fromMe: true, remoteJid: '123456789012345@lid' } }, sock), true);
  assert.equal(isEbotSelfMessage({ key: { fromMe: true, remoteJid: '6289999999999@s.whatsapp.net' } }, sock), false);
  assert.equal(isEbotSelfMessage({ key: { fromMe: false, remoteJid: '6281234567890@s.whatsapp.net' } }, sock), false);
  assert.equal(isEbotSelfMessage({ key: { fromMe: true, remoteJid: '1234567890-123@g.us' } }, sock), false);
});


test('Ebot group messages are recognized only when sent by the connected bot account', () => {
  const ownGroupMessage = { key: { fromMe: true, remoteJid: '120363012345678901@g.us' } };
  const userGroupMessage = { key: { fromMe: false, remoteJid: '120363012345678901@g.us' } };
  const ownPrivateMessage = { key: { fromMe: true, remoteJid: '6281234567890@s.whatsapp.net' } };

  assert.equal(isEbotGroupMessage(ownGroupMessage), true);
  assert.equal(isEbotGroupMessage(userGroupMessage), false);
  assert.equal(isEbotGroupMessage(ownPrivateMessage), false);
});

test('Ebot group control is restricted to exact mute on/off commands', () => {
  const ownGroupMessage = { key: { fromMe: true, remoteJid: '120363012345678901@g.us' } };
  const serialized = (command, args) => ({ isGroup: true, isCommand: true, command, args });

  assert.equal(isEbotGroupMuteControl(ownGroupMessage, serialized('mute', ['off'])), true);
  assert.equal(isEbotGroupMuteControl(ownGroupMessage, serialized('mute', ['on'])), true);
  assert.equal(isEbotGroupMuteControl(ownGroupMessage, serialized('botmute', ['off'])), true);
  assert.equal(isEbotGroupMuteControl(ownGroupMessage, serialized('menu', [])), false);
  assert.equal(isEbotGroupMuteControl(ownGroupMessage, serialized('mute', ['off', 'extra'])), false);
  assert.equal(isEbotGroupMuteControl({ key: { fromMe: false, remoteJid: '120363012345678901@g.us' } }, serialized('mute', ['off'])), false);
});
