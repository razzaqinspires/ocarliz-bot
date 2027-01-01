import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessInMode, SELF_MODE_PUBLIC_COMMANDS, isEbotSelfMessage, isEbotGroupMessage, isEbotGroupMuteControl, isTrustedEbotSelfChat, isEbotSelfRecoveryMessage, EBOT_SELF_RECOVERY_TRIGGER, resolveBotIdentity } from '../src/services/access-mode.js';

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
    senderId: '6281234567890@s.whatsapp.net',
    senderLid: '123456789012345@lid',
    senderPn: '6281234567890@s.whatsapp.net',
    senderAlternate: '123456789012345@lid'
  });
});

test('trusted owner context is limited to a validated private fromMe self-chat', () => {
  assert.equal(isTrustedEbotSelfChat({ isEbot: true, isPrivate: true, isGroup: false, isFromMe: true }), true);
  assert.equal(isTrustedEbotSelfChat({ isEbot: true, isPrivate: false, isGroup: true, isFromMe: true }), false);
  assert.equal(isTrustedEbotSelfChat({ isEbot: true, isPrivate: true, isGroup: false, isFromMe: false }), false);
  assert.equal(isTrustedEbotSelfChat({ isEbot: false, isPrivate: true, isGroup: false, isFromMe: true }), false);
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


test('Ebot recovery code requires exact text from a validated private self-chat', () => {
  const trustedSelfChat = {
    isEbot: true,
    isPrivate: true,
    isGroup: false,
    isFromMe: true
  };
  const code = EBOT_SELF_RECOVERY_TRIGGER;
  assert.equal(isEbotSelfRecoveryMessage(trustedSelfChat, code), true);
  assert.equal(isEbotSelfRecoveryMessage(trustedSelfChat, code + ' extra'), false);
  assert.equal(isEbotSelfRecoveryMessage({ ...trustedSelfChat, isFromMe: false }, code), false);
  assert.equal(isEbotSelfRecoveryMessage({ ...trustedSelfChat, isGroup: true, isPrivate: false }, code), false);
  assert.equal(isEbotSelfRecoveryMessage({ ...trustedSelfChat, isEbot: false }, code), false);
  assert.equal(isEbotSelfRecoveryMessage(trustedSelfChat, ''), false);
});


test('Ebot self-chat recognizes PN/LID aliases and uses PN as bot identity', () => {
  const sock = {
    user: {
      id: '123456789012345@lid',
      phoneNumber: '6281234567890',
      lid: '123456789012345@lid'
    }
  };
  const outgoingSelfChat = {
    key: {
      fromMe: true,
      remoteJid: '6281234567890@s.whatsapp.net',
      remoteJidAlt: '123456789012345@lid'
    }
  };

  assert.equal(isEbotSelfMessage(outgoingSelfChat, sock), true);
  assert.deepEqual(resolveBotIdentity(sock), {
    senderId: '6281234567890@s.whatsapp.net',
    senderLid: '123456789012345@lid',
    senderPn: '6281234567890@s.whatsapp.net',
    senderAlternate: '123456789012345@lid'
  });
});



test('bot identity never returns LID as canonical sender when PN is unavailable', () => {
  assert.deepEqual(resolveBotIdentity({
    user: {
      id: '123456789012345@lid',
      lid: '123456789012345@lid'
    }
  }), {
    senderId: '',
    senderLid: '123456789012345@lid',
    senderPn: null,
    senderAlternate: '123456789012345@lid'
  });
});


test('SELF mode exposes only the explicit Murid Bot onboarding command allowlist', () => {
  for (const command of ['menu', 'help', 'muridbot', 'daftarmuridbot', 'affiliate', 'referral']) {
    assert.equal(canAccessInMode({ mode: 'self', command }), true, command + ' should be accessible');
    assert.equal(SELF_MODE_PUBLIC_COMMANDS.has(command), true);
  }
  for (const command of ['profile', 'store', 'premium', 'nexoraig', 'dashboard', 'affiliate campaign create']) {
    assert.equal(canAccessInMode({ mode: 'self', command }), false, command + ' should remain restricted');
  }
  assert.equal(canAccessInMode({ mode: 'self', command: 'affiliate', isEbot: true, ebotEnabled: false }), false);
});
