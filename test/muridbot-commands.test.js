import test from 'node:test';
import assert from 'node:assert/strict';
import muridbotPlugin from '../src/plugins/user/muridbot.js';

test('Murid Bot home contains exactly a registration CTA and one detailed list button', async () => {
  let sent = null;
  const ctx = {
    args: [],
    prefix: '.',
    publicUrl: 'https://demo.trycloudflare.com/access/private',
    app: { config: { publicBaseUrl: 'http://localhost:3000' }, cloudflareTunnel: { enabled: true } },
    async reply(text, options = {}) { sent = { text, options }; }
  };

  await muridbotPlugin.execute(ctx);

  assert.match(sent.text, /MURID BOT/);
  assert.match(sent.text, /Rp40\.000/);
  assert.equal(sent.options.urlButton.url, 'https://demo.trycloudflare.com/access/private/commands/daftarmuridbot');
  assert.equal(sent.options.nativeButtons.length, 1);
  assert.equal(sent.options.quickReplies, undefined);
  const totalButtons = sent.options.nativeButtons.length + 1;
  assert.equal(totalButtons, 2);

  const params = JSON.parse(sent.options.nativeButtons[0].buttonParamsJson);
  assert.equal(params.sections[0].highlightLabel, 'BACA DOCS @WHISKEYSOCKETS/BAILEYS');
  assert.ok(params.sections[0].rows.some(row => row.id === '.muridbot docs'));
  assert.ok(params.sections[0].rows.some(row => row.id === '.affiliate daftar'));
});

test('Murid Bot query returns advanced syllabus and Baileys documentation links', async () => {
  let sent = null;
  const ctx = {
    args: ['query', 'fitur lanjutan'],
    prefix: '.',
    app: { config: { publicBaseUrl: 'http://localhost:3000' } },
    async reply(text, options = {}) { sent = { text, options }; }
  };

  await muridbotPlugin.execute(ctx);

  assert.match(sent.text, /ADVANCED ENGINEERING TOPICS/);
  assert.match(sent.text, /Event-driven design/);
  assert.match(sent.text, /Persistent state/);
});

test('Murid Bot query guide explains affiliate qualification and income simulation', async () => {
  let sent = '';
  const ctx = {
    args: ['query', 'pendapatan affiliate'],
    prefix: '.',
    app: { config: { publicBaseUrl: 'http://localhost:3000' } },
    async reply(text) { sent = text; }
  };

  await muridbotPlugin.execute(ctx);

  assert.match(sent, /Rp10\.000/);
  assert.match(sent, /Rp30\.000/);
  assert.match(sent, /10 pendaftaran valid = Rp100\.000/);
  assert.match(sent, /Tracking URL iklan dan dashboard klik belum aktif/);
});
