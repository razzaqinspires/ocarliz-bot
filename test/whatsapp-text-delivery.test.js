import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isWhatsAppTextLengthError,
  sendTextWithAdaptiveSplit,
  splitTextByPercentage
} from '../src/utils/whatsapp-text-delivery.js';

function createSocket(maxCharacters = Infinity) {
  const attempts = [];
  const delivered = [];
  return {
    attempts,
    delivered,
    async sendMessage(chatId, content, options = {}) {
      const value = String(content?.text ?? '');
      attempts.push({ chatId, text: value, options });
      if (Array.from(value).length > maxCharacters) {
        const error = new Error('Message too long: maximum text length exceeded');
        error.statusCode = 413;
        throw error;
      }
      delivered.push(value);
      return { key: { id: 'sent-' + delivered.length } };
    }
  };
}

test('sends the entire CLI result once when WhatsApp accepts it', async () => {
  const sock = createSocket(50000);
  const message = { key: { id: 'owner-command' } };
  const output = 'npm test output\n' + 'result '.repeat(2500);

  const result = await sendTextWithAdaptiveSplit({
    sock, chatId: '6280000000000@s.whatsapp.net', text: output, message
  });

  assert.deepEqual(result, { sentMessages: 1, split: false });
  assert.equal(sock.attempts.length, 1);
  assert.equal(sock.delivered[0], output);
  assert.equal(sock.attempts[0].options.quoted, message);
});

test('tries 90/10 through 50/50 and sends two parts when half fits', async () => {
  const sock = createSocket(4000);
  const output = 'x'.repeat(7000);
  const message = { key: { id: 'owner-command' } };

  const result = await sendTextWithAdaptiveSplit({
    sock, chatId: 'private-chat', text: output, message
  });

  assert.deepEqual(result, { sentMessages: 2, split: true });
  assert.equal(sock.delivered.join(''), output);
  assert.ok(sock.delivered.every(part => Array.from(part).length <= 4000));
  assert.equal(sock.attempts.filter(attempt => attempt.options.quoted === message && sock.delivered.includes(attempt.text)).length, 1);
});

test('recursively splits both halves when a 50 percent segment is still too large', async () => {
  const sock = createSocket(4000);
  const output = 'log-line\n'.repeat(1900);

  const result = await sendTextWithAdaptiveSplit({
    sock, chatId: 'private-chat', text: output
  });

  assert.ok(result.sentMessages >= 4);
  assert.equal(sock.delivered.join(''), output);
  assert.ok(sock.delivered.every(part => Array.from(part).length <= 4000));
});

test('does not retry ambiguous transport errors', async () => {
  let attempts = 0;
  const sock = {
    async sendMessage() {
      attempts += 1;
      throw new Error('socket disconnected');
    }
  };

  await assert.rejects(
    sendTextWithAdaptiveSplit({ sock, chatId: 'private-chat', text: 'output' }),
    /socket disconnected/
  );
  assert.equal(attempts, 1);
});

test('recognizes explicit payload-size errors but not generic bad requests', () => {
  assert.equal(isWhatsAppTextLengthError({ statusCode: 413 }), true);
  assert.equal(isWhatsAppTextLengthError(new Error('Message too long')), true);
  assert.equal(isWhatsAppTextLengthError({ statusCode: 400, message: 'Bad Request' }), false);
});

test('split boundaries preserve Unicode code points and all source text', () => {
  const source = 'A😀B\nCafé D';
  const parts = splitTextByPercentage(source, 50);
  assert.ok(parts);
  assert.equal(parts.join(''), source);
  assert.ok(parts.every(part => part.length > 0));
});
