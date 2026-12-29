import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMessageIdentity, resolveParticipantIdentity } from '../src/utils/jid.js';

test('private messages keep remoteJid for routing and capture remoteJidAlt as PN identity', () => {
  const identity = resolveMessageIdentity({
    remoteJid: '123456789012345@lid',
    remoteJidAlt: '6281234567890@s.whatsapp.net'
  });

  // remoteJid is the actual chat destination from the incoming Baileys message.
  assert.equal(identity.chatId, '123456789012345@lid');
  // Keep the LID only as an alias; canonical sender identity must be a PN.
  assert.equal(identity.senderId, '6281234567890@s.whatsapp.net');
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
  assert.equal(identity.senderId, '6281234567890@s.whatsapp.net');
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


test('group participant update prefers participantAlt PN when primary id is LID', () => {
  const identity = resolveParticipantIdentity({
    id: '123456789012345@lid',
    participantAlt: '6281234567890@s.whatsapp.net'
  });
  assert.equal(identity.jid, '6281234567890@s.whatsapp.net');
  assert.equal(identity.pn, '6281234567890@s.whatsapp.net');
  assert.equal(identity.lid, '123456789012345@lid');
});

test('group participant update accepts participantPn and phoneNumber aliases', () => {
  const withPn = resolveParticipantIdentity({
    id: '123456789012345@lid',
    participantPn: '6281234567890@s.whatsapp.net'
  });
  const withPhone = resolveParticipantIdentity({
    id: '123456789012345@lid',
    phoneNumber: '6281234567890@s.whatsapp.net'
  });
  assert.equal(withPn.jid, '6281234567890@s.whatsapp.net');
  assert.equal(withPhone.jid, '6281234567890@s.whatsapp.net');
});

test('group participant update keeps LID only as a fallback when PN is unavailable', () => {
  const identity = resolveParticipantIdentity('123456789012345@lid');
  assert.equal(identity.jid, '123456789012345@lid');
  assert.equal(identity.pn, null);
  assert.equal(identity.lid, '123456789012345@lid');
});

test('digit-only phone fields normalize to PN while LID JIDs are never inferred as phone numbers', () => {
  const phone = resolveParticipantIdentity({ id: '6281234567890' });
  const lid = resolveParticipantIdentity({ id: '123456789012345@lid' });

  assert.equal(phone.pn, '6281234567890@s.whatsapp.net');
  assert.equal(lid.pn, null);
  assert.equal(lid.lid, '123456789012345@lid');
});


test('LID-only messages have no canonical sender ID until a PN mapping is resolved', () => {
  const identity = resolveMessageIdentity({
    remoteJid: '123456789012345@lid'
  });
  assert.equal(identity.chatId, '123456789012345@lid');
  assert.equal(identity.senderId, '');
  assert.equal(identity.senderPn, null);
  assert.equal(identity.senderLid, '123456789012345@lid');
});
