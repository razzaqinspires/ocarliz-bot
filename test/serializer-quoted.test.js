import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeMessage } from '../src/utils/serializer.js';

test('serialized replies expose quoted message type, id, sender and raw content', () => {
  const message = {
    key: {
      remoteJid: '6281234567890@s.whatsapp.net',
      id: 'reply-id',
      fromMe: false
    },
    message: {
      extendedTextMessage: {
        text: '3',
        contextInfo: {
          stanzaId: 'board-message-id',
          participant: '6281234567890@s.whatsapp.net',
          quotedMessage: {
            imageMessage: { caption: 'OCARLIZ GAME ARENA · TIC-TAC-TOE' }
          }
        }
      }
    },
    messageTimestamp: 100
  };

  const result = serializeMessage(message, { prefixes: ['.'] });
  assert.equal(result.text, '3');
  assert.equal(result.isCommand, false);
  assert.equal(result.quoted.stanzaId, 'board-message-id');
  assert.equal(result.quoted.type, 'imageMessage');
  assert.equal(result.quoted.mtype, 'imageMessage');
  assert.equal(result.quoted.text, 'OCARLIZ GAME ARENA · TIC-TAC-TOE');
  assert.equal(result.quoted.senderId, '6281234567890@s.whatsapp.net');
  assert.ok(result.quoted.message.imageMessage);
});


test('serializer prefers PN sender identity while preserving LID chat routing', () => {
  const message = {
    key: {
      remoteJid: '123456789012345@lid',
      remoteJidAlt: '6281234567890@s.whatsapp.net',
      id: 'lid-message-id',
      fromMe: false
    },
    message: { conversation: '.profile' },
    messageTimestamp: 100
  };

  const result = serializeMessage(message, { prefixes: ['.'] });
  assert.equal(result.chatId, '123456789012345@lid');
  assert.equal(result.senderId, '6281234567890@s.whatsapp.net');
  assert.equal(result.senderPn, '6281234567890@s.whatsapp.net');
  assert.equal(result.senderPnNumber, '6281234567890');
});


test('group sender identity prefers participant PN over participant LID', () => {
  const message = {
    key: {
      remoteJid: '120363012345678901@g.us',
      participant: '123456789012345@lid',
      participantAlt: '6281234567890@s.whatsapp.net',
      id: 'group-lid-message',
      fromMe: false
    },
    message: { conversation: '.profile' },
    messageTimestamp: 100
  };

  const result = serializeMessage(message, { prefixes: ['.'] });
  assert.equal(result.chatId, '120363012345678901@g.us');
  assert.equal(result.senderId, '6281234567890@s.whatsapp.net');
  assert.equal(result.senderPn, '6281234567890@s.whatsapp.net');
  assert.equal(result.senderLid, '123456789012345@lid');
});


test('group sender identity prefers participant PN over participant LID', () => {
  const message = {
    key: {
      remoteJid: '120363012345678901@g.us',
      participant: '123456789012345@lid',
      participantAlt: '6281234567890@s.whatsapp.net',
      id: 'group-lid-message',
      fromMe: false
    },
    message: { conversation: '.profile' },
    messageTimestamp: 100
  };

  const result = serializeMessage(message, { prefixes: ['.'] });
  assert.equal(result.chatId, '120363012345678901@g.us');
  assert.equal(result.senderId, '6281234567890@s.whatsapp.net');
  assert.equal(result.senderPn, '6281234567890@s.whatsapp.net');
  assert.equal(result.senderLid, '123456789012345@lid');
});


test('LID-only private sender is not assigned as a canonical sender ID', () => {
  const message = {
    key: {
      remoteJid: '123456789012345@lid',
      id: 'lid-only-message',
      fromMe: false
    },
    message: { conversation: '.profile' },
    messageTimestamp: 100
  };

  const result = serializeMessage(message, { prefixes: ['.'] });
  assert.equal(result.chatId, '123456789012345@lid');
  assert.equal(result.senderId, '');
  assert.equal(result.senderPn, null);
  assert.equal(result.senderLid, '123456789012345@lid');
  assert.equal(result.usedLidFallback, undefined);
});
