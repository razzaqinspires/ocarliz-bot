import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageHandler } from '../src/events/message-handler.js';

test('an outgoing self-chat reply is consumed once instead of becoming a new AI prompt', () => {
  const handler = new MessageHandler({});
  const chatId = '6281234567890@s.whatsapp.net';
  const responseText = 'Layanan AI utama dan fallback sedang tidak tersedia.';

  handler.rememberBotOutput(chatId, { text: responseText });

  const echo = {
    key: { remoteJid: chatId, id: 'bot-echo-id', fromMe: true },
    message: { conversation: responseText }
  };

  assert.equal(handler.consumeBotOutputEcho(echo), true);
  assert.equal(handler.consumeBotOutputEcho(echo), false);
});

test('ordinary user input is not suppressed as an outgoing bot echo', () => {
  const handler = new MessageHandler({});
  const chatId = '6281234567890@s.whatsapp.net';
  handler.rememberBotOutput(chatId, { text: 'Bot output' });

  const userMessage = {
    key: { remoteJid: chatId, id: 'user-id', fromMe: false },
    message: { conversation: 'Bot output' }
  };
  assert.equal(handler.consumeBotOutputEcho(userMessage), false);
});
