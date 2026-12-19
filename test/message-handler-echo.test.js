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


test('an outbound self-chat message ID is consumed even when its echo payload is interactive', () => {
  const handler = new MessageHandler({});
  const chatId = '6281234567890@s.whatsapp.net';
  handler.rememberBotOutput(chatId, { text: 'Bot reply' });
  handler.rememberBotMessageId(chatId, 'BAE5-OUTBOUND-ID');

  const echo = {
    key: { remoteJid: chatId, id: 'BAE5-OUTBOUND-ID', fromMe: true },
    message: {
      interactiveMessage: {
        body: { text: 'Bot reply' },
        nativeFlowMessage: { buttons: [] }
      }
    }
  };

  assert.equal(handler.consumeBotOutputEcho(echo), true);
  assert.equal(handler.consumeBotOutputEcho(echo), false);
  const repeatedUserText = {
    key: { remoteJid: chatId, id: 'human-self-chat-message', fromMe: true },
    message: { conversation: 'Bot reply' }
  };
  assert.equal(handler.consumeBotOutputEcho(repeatedUserText), false);
});

test('an outgoing private message to another person is never classified as Ebot self-chat', async () => {
  const app = { config: { prefix: '.', prefixes: ['.'] } };
  const handler = new MessageHandler(app);
  const sock = { user: { id: '6281234567890:4@s.whatsapp.net', lid: '123456789012345@lid' } };
  const outgoing = {
    key: { remoteJid: '6289999999999@s.whatsapp.net', id: 'outbound-to-peer', fromMe: true },
    message: { conversation: 'Layanan AI utama sedang tidak tersedia.' }
  };

  // The guard returns before touching application services or entering AI/anti-spam.
  await assert.doesNotReject(() => handler.handleMessage(sock, outgoing));
});
