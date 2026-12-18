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
