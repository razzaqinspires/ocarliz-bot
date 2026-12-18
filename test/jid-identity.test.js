import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMessageIdentity } from '../src/utils/jid.js';

test('private messages keep remoteJid for routing and capture remoteJidAlt as PN identity', () => {
  const identity = resolveMessageIdentity({
    remoteJid: '123456789012345@lid',
    remoteJidAlt: '6281234567890@s.whatsapp.net'
  });

  // remoteJid is the actual chat destination from the incoming Baileys message.
  assert.equal(identity.chatId, '123456789012345@lid');
  // Keep the LID as the canonical primary identity; do not invent a phone JID.
  assert.equal(identity.senderId, '123456789012345@lid');
  // PN alternate is retained separately for display, number lookup and mapping.
  assert.equal(identity.senderPn, '6281234567890@s.whatsapp.net');
  assert.equal(identity.senderLid, '123456789012345@lid');
});

test('group messages use remoteJid as group routing ID and participantAlt as PN alias', () => {
  const identity = resolveMessageIdentity({
    remoteJid: '120363012345678901@g.us',
    participant: '123456789012345@lid',
    participantAlt: '6281234567890@s.whatsapp.net'
  });

  assert.equal(identity.chatId, '120363012345678901@g.us');
  assert.equal(identity.senderId, '123456789012345@lid');
  assert.equal(identity.senderPn, '6281234567890@s.whatsapp.net');
  assert.equal(identity.senderLid, '123456789012345@lid');
});

test('optional PN-specific key fields are accepted without depending on them', () => {
  const direct = resolveMessageIdentity({
    remoteJid: '123456789012345@lid',
    remoteJidPn: '6281234567890@s.whatsapp.net'
  });
  const group = resolveMessageIdentity({
    remoteJid: '120363012345678901@g.us',
    participant: '123456789012345@lid',
    participantPn: '6281234567890@s.whatsapp.net'
  });

  assert.equal(direct.senderPn, '6281234567890@s.whatsapp.net');
  assert.equal(group.senderPn, '6281234567890@s.whatsapp.net');
});
