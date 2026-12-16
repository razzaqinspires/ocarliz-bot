import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeMessage } from '../src/utils/serializer.js';

const prefixes = ['.', '!', '#', '/'];
function message(text) {
  return {
    key: { remoteJid: '6281234567890@s.whatsapp.net', id: 'test-message', fromMe: false },
    message: { conversation: text },
    messageTimestamp: 1
  };
}

test('all configured prefixes are recognized', () => {
  for (const prefix of prefixes) {
    const result = serializeMessage(message(`${prefix}ping one two`), { prefixes });
    assert.equal(result.isCommand, true);
    assert.equal(result.prefixUsed, prefix);
    assert.equal(result.command, 'ping');
    assert.deepEqual(result.args, ['one', 'two']);
  }
});

test('ordinary text is not treated as a command', () => {
  const result = serializeMessage(message('hello there'), { prefixes });
  assert.equal(result.isCommand, false);
  assert.equal(result.command, '');
});

test('longest matching prefix wins', () => {
  const result = serializeMessage(message('!!ping'), { prefixes: ['!', '!!'] });
  assert.equal(result.isCommand, true);
  assert.equal(result.prefixUsed, '!!');
  assert.equal(result.command, 'ping');
});
