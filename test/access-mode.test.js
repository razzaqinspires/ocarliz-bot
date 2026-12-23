import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessInMode, isEbotSelfMessage, isEbotSelfModeTrigger, isEbotGroupMessage, isEbotGroupMuteControl, resolveBotIdentity } from '../src/services/access-mode.js';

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

test('only a fromMe message addressed to the connected bot identity is Ebot self-chat input', () => {
  const sock = { user: { id: '6281234567890:4@s.whatsapp.net', lid: '123456789012345@lid' } };
  const outgoingToPeer = { key: { fromMe: true, remoteJid: '6289999999999@s.whatsapp.net', remoteJidAlt: '999888777666@lid' } };
  const incomingFromPeer = { key: { fromMe: false, remoteJid: '999888777666@lid', remoteJidAlt: '6289999999999@s.whatsapp.net' } };
  const outgoingToOwnPn = { key: { fromMe: true, remoteJid: '6281234567890@s.whatsapp.net' } };
  const outgoingToOwnLid = { key: { fromMe: true, remoteJid: '123456789012345@lid' } };

  assert.equal(isEbotSelfMessage(outgoingToPeer, sock), false);
  assert.equal(isEbotSelfMessage(incomingFromPeer, sock), false);
  assert.equal(isEbotSelfMessage(outgoingToOwnPn, sock), true);
  assert.equal(isEbotSelfMessage(outgoingToOwnLid, sock), true);
  assert.equal(isEbotSelfMessage(outgoingToOwnPn), false);
  assert.equal(isEbotSelfMessage({ key: { fromMe: true, remoteJid: '120363012345678901@g.us' } }, sock), false);
  assert.deepEqual(resolveBotIdentity(sock), {
    senderId: '123456789012345@lid',
    senderLid: '123456789012345@lid',
    senderPn: '6281234567890@s.whatsapp.net',
    senderAlternate: '6281234567890@s.whatsapp.net'
  });
});

test('the prefix-independent Ebot wake token is accepted only from the connected account self-chat', () => {
  const sock = { user: { id: '6281234567890:4@s.whatsapp.net', lid: '123456789012345@lid' } };
  const ownSelfChat = { key: { fromMe: true, remoteJid: '6281234567890@s.whatsapp.net' } };
  const ownLidSelfChat = { key: { fromMe: true, remoteJid: '123456789012345@lid' } };
  const incomingUser = { key: { fromMe: false, remoteJid: '6289999999999@s.whatsapp.net' } };
  const outgoingToUser = { key: { fromMe: true, remoteJid: '6289999999999@s.whatsapp.net' } };
  const ownGroup = { key: { fromMe: true, remoteJid: '120363012345678901@g.us' } };

  assert.equal(isEbotSelfModeTrigger(ownSelfChat, sock, '_<m.s>'), true);
  assert.equal(isEbotSelfModeTrigger(ownLidSelfChat, sock, '  _<m.s>  '), true);
  assert.equal(isEbotSelfModeTrigger(ownSelfChat, sock, '._<m.s>'), false);
  assert.equal(isEbotSelfModeTrigger(ownSelfChat, sock, '_<M.S>'), false);
  assert.equal(isEbotSelfModeTrigger(incomingUser, sock, '_<m.s>'), false);
  assert.equal(isEbotSelfModeTrigger(outgoingToUser, sock, '_<m.s>'), false);
  assert.equal(isEbotSelfModeTrigger(ownGroup, sock, '_<m.s>'), false);
  assert.equal(isEbotSelfModeTrigger(ownSelfChat, {}, '_<m.s>'), false);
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
