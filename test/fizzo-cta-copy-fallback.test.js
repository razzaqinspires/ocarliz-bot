import test from 'node:test';
import assert from 'node:assert/strict';
import { sendCommandMessage } from '../src/core/command-context.js';

test('CTA Copy falls back to a readable ID when native-flow delivery fails', async () => {
  let fallback;
  const app = { config: { botName: 'OCARLIZ BOT' }, logger: { warn() {} } };
  const sock = {
    async relayMessage() { throw new Error('native flow unavailable'); },
    async sendMessage(chatId, content) {
      assert.equal(chatId, '6280000000000@s.whatsapp.net');
      fallback = content;
      return { key: { id: 'fallback-copy-test' } };
    }
  };
  const result = await sendCommandMessage({
    app, sock, chatId: '6280000000000@s.whatsapp.net', text: 'Fizzo chapter ID siap disalin.',
    options: {
      nativeButtons: [{
        name: 'cta_copy',
        buttonParamsJson: JSON.stringify({ display_text: 'Copy Chapter ID', id: 'copy_fizzo_chapter_id', copy_code: 'chapter-7' })
      }],
      footer: 'OCARLIZ BOT · FIZZO NOVEL'
    }
  });
  assert.equal(result.key.id, 'fallback-copy-test');
  assert.match(fallback.text, /Copy Chapter ID: chapter-7/);
  assert.match(fallback.text, /OCARLIZ BOT · FIZZO NOVEL/);
});
