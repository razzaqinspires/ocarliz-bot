import test from 'node:test';
import assert from 'node:assert/strict';
import { sendCommandMessage } from '../src/core/command-context.js';

test('loadout HD delivery links a high-resolution copy to one standard image bubble', async () => {
  const image = Buffer.from('png-image-placeholder');
  const parent = { key: { remoteJid: 'chat@s.whatsapp.net', id: 'standard-image-id' } };
  const sent = [];
  const relayed = [];
  const warnings = [];
  const sock = {
    async sendMessage(chatId, content, options) {
      sent.push({ chatId, content, options });
      return sent.length === 1 ? parent : { key: { id: 'hd-copy-id' } };
    },
    async relayMessage(chatId, content, options) {
      relayed.push({ chatId, content, options });
      return { key: { id: 'interactive-controls-id' } };
    }
  };
  const app = {
    config: { botName: 'OCARLIZ BOT' },
    logger: { warn(...args) { warnings.push(args); } }
  };

  await sendCommandMessage({
    app,
    sock,
    chatId: 'chat@s.whatsapp.net',
    message: { key: { id: 'incoming-command' } },
    text: 'Loadout preview caption',
    options: {
      image,
      hdImage: true,
      interactiveBody: 'Pilih skin melalui daftar.',
      nativeButtons: [{
        name: 'single_select',
        buttonParamsJson: JSON.stringify({ title: 'Select skin', sections: [] })
      }],
      footer: 'OCARLIZ LOADOUT'
    }
  });

  assert.equal(sent.length, 2);
  assert.equal(sent[0].content.image, image);
  assert.equal(sent[0].content.caption, 'Loadout preview caption');
  assert.equal(sent[1].content.image, image);
  assert.equal(sent[1].content.association.type, 'HD');
  assert.equal(sent[1].content.association.parent, parent);
  assert.equal(relayed.length, 1);
  assert.equal(relayed[0].content.interactiveMessage.body.text, 'Pilih skin melalui daftar.');
  assert.equal(relayed[0].content.interactiveMessage.header.hasMediaAttachment, undefined);
  assert.equal(warnings.length, 0);
});
