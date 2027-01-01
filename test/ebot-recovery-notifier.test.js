import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OCARLIZ_OFFICIAL_CHANNEL_JID,
  OCARLIZ_OFFICIAL_CHANNEL_NAME,
  sendEbotRecoveryNotification
} from '../src/services/ebot-recovery-notifier.js';

function fixture({ channel = { id: OCARLIZ_OFFICIAL_CHANNEL_JID, name: OCARLIZ_OFFICIAL_CHANNEL_NAME } } = {}) {
  const metadataCalls = [];
  const sent = [];
  const sock = {
    async newsletterMetadata(type, jid) {
      metadataCalls.push({ type, jid });
      return channel;
    },
    async sendMessage(jid, content, options) {
      sent.push({ jid, content, options });
      return { key: { id: 'channel-post-1' } };
    }
  };
  return { sock, metadataCalls, sent };
}

test('posts Ebot recovery success to the configured official Channel', async () => {
  const state = fixture();
  const result = await sendEbotRecoveryNotification(state.sock, 'success');

  assert.deepEqual(state.metadataCalls, [{ type: 'jid', jid: OCARLIZ_OFFICIAL_CHANNEL_JID }]);
  assert.equal(state.sent.length, 1);
  assert.equal(state.sent[0].jid, OCARLIZ_OFFICIAL_CHANNEL_JID);
  assert.equal(state.sent[0].content.text.includes('OCARLIZ EBOT RECOVERY BERHASIL'), true);
  assert.equal(state.sent[0].options, undefined);
  assert.equal(result.key.id, 'channel-post-1');
});

test('posts Ebot recovery failure to the same official Channel', async () => {
  const state = fixture();
  await sendEbotRecoveryNotification(state.sock, 'failure');

  assert.equal(state.sent.length, 1);
  assert.equal(state.sent[0].jid, OCARLIZ_OFFICIAL_CHANNEL_JID);
  assert.match(state.sent[0].content.text, /OCARLIZ EBOT RECOVERY GAGAL/);
  assert.match(state.sent[0].content.text, /tidak dapat dipastikan tersimpan/);
});

test('refuses to post if the configured JID resolves to a different Channel', async () => {
  const state = fixture({ channel: { id: '120363000000000000@newsletter', name: OCARLIZ_OFFICIAL_CHANNEL_NAME } });

  await assert.rejects(sendEbotRecoveryNotification(state.sock, 'success'), /could not be verified/);
  assert.equal(state.sent.length, 0);
});

test('accepts a renamed Channel when the configured JID matches', async () => {
  const state = fixture({ channel: { id: OCARLIZ_OFFICIAL_CHANNEL_JID, name: 'Different Channel' } });

  await sendEbotRecoveryNotification(state.sock, 'success');
  assert.equal(state.sent.length, 1);
  assert.equal(state.sent[0].jid, OCARLIZ_OFFICIAL_CHANNEL_JID);
  assert.match(state.sent[0].content.text, /OCARLIZ EBOT RECOVERY BERHASIL/);
});

test('rejects unknown status before calling Baileys', async () => {
  const state = fixture();

  await assert.rejects(sendEbotRecoveryNotification(state.sock, 'unknown'), /status must be success or failure/);
  assert.equal(state.metadataCalls.length, 0);
  assert.equal(state.sent.length, 0);
});
