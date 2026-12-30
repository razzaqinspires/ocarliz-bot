import test from 'node:test';
import assert from 'node:assert/strict';
import menfess from '../src/plugins/user/menfess.js';
import { MenfessService } from '../src/services/menfess-service.js';

class MemoryDatabase {
  constructor() { this.data = new Map(); }
  get(key, fallback = undefined) { return this.data.has(key) ? this.data.get(key) : fallback; }
  has(key) { return this.data.has(key); }
  async set(key, value) { this.data.set(key, structuredClone(value)); return value; }
  async delete(key) { return this.data.delete(key); }
  entries() { return [...this.data.entries()]; }
  values() { return [...this.data.values()]; }
}
function fixture({ sender = '6281111111111@s.whatsapp.net', args = [] } = {}) {
  const sessions = new MemoryDatabase();
  const preferences = new MemoryDatabase();
  const deliveries = [], replies = [], logs = [];
  const databases = { get(name) {
    if (name === 'menfess-sessions') return sessions;
    if (name === 'menfess-preferences') return preferences;
    throw new Error('Unexpected database ' + name);
  } };
  const service = new MenfessService(databases);
  const ctx = {
    args, senderId: sender, senderName: 'Private Tester', chatId: sender,
    serialized: { isGroup: false, isPrivate: true, senderPn: sender },
    app: {
      menfess: service, databases,
      featureCanvas: { async menfessCard() { return Buffer.from('menfess-card'); } },
      logger: { info(...args) { logs.push(args); }, warn(...args) { logs.push(args); }, error(...args) { logs.push(args); } }
    },
    sock: { async sendMessage(jid, content) { deliveries.push({ jid, content }); return { key: { id: 'sent-' + deliveries.length } }; } },
    async reply(text, options = {}) { replies.push({ text: String(text), options }); return text; }
  };
  return { ctx, sessions, preferences, deliveries, replies, logs, service };
}
const sender = '6281111111111@s.whatsapp.net';
const recipient = '6282222222222@s.whatsapp.net';

test('Menfess is one DM-only canonical command with a confess alias', async () => {
  assert.equal(menfess.name, 'menfess');
  assert.ok(menfess.aliases.includes('confess'));
  const f = fixture({ args: ['help'] });
  f.ctx.serialized.isGroup = true;
  f.ctx.serialized.isPrivate = false;
  await menfess.execute(f.ctx);
  assert.match(f.replies[0].text, /chat pribadi/);
});

test('Menfess forwards the message privately and stores only session metadata', async () => {
  const f = fixture({ args: ['send', '6282222222222', 'Pesan rahasia yang tidak disimpan'] });
  await menfess.execute(f.ctx);
  assert.equal(f.deliveries.length, 1);
  assert.equal(f.deliveries[0].jid, recipient);
  assert.match(f.deliveries[0].content.text, /Pesan rahasia yang tidak disimpan/);
  assert.doesNotMatch(JSON.stringify(f.sessions.values()), /Pesan rahasia yang tidak disimpan/);
  assert.match(f.replies[0].text, /MF-[A-F0-9]{8}/);
  assert.equal(f.logs.some(args => JSON.stringify(args).includes('Pesan rahasia yang tidak disimpan')), false);
});

test('Menfess reply is routed only to the other participant', async () => {
  const origin = fixture();
  const session = await origin.service.createSession(sender, recipient);
  const recipientContext = fixture({ sender: recipient, args: ['reply', session.id, 'Balasan pribadi'] });
  recipientContext.ctx.app.menfess = origin.service;
  await menfess.execute(recipientContext.ctx);
  assert.equal(recipientContext.deliveries.length, 1);
  assert.equal(recipientContext.deliveries[0].jid, sender);
  assert.match(recipientContext.deliveries[0].content.text, /Balasan pribadi/);
  assert.match(recipientContext.replies[0].text, /berhasil dikirim/);
});

test('Menfess opt-out blocks new incoming sessions', async () => {
  const f = fixture({ args: ['optout'] });
  await menfess.execute(f.ctx);
  assert.match(f.replies[0].text, /dinonaktifkan/);
  await assert.rejects(() => f.service.createSession(recipient, sender), /menonaktifkan/);
});

test('Menfess help includes a landscape card and complete list highlight label', async () => {
  const f = fixture({ args: ['help'] });
  await menfess.execute(f.ctx);
  assert.ok(Buffer.isBuffer(f.replies[0].options.image));
  const params = JSON.parse(f.replies[0].options.nativeButtons[0].buttonParamsJson);
  assert.ok(params.sections[0].highlight_label);
  assert.equal(params.sections[0].rows.length, 4);
  assert.equal(params.sections[0].rows[0].id, '.menfess send');
});


test('Menfess keeps the session and warns against resend when transport outcome is ambiguous', async () => {
  const f = fixture({ args: ['send', '6282222222222', 'Possible delivery message'] });
  f.ctx.sock.sendMessage = async (jid, content) => {
    f.deliveries.push({ jid, content });
    throw new Error('Connection Closed after relay');
  };
  await menfess.execute(f.ctx);
  assert.equal(f.deliveries.length, 1);
  assert.equal(f.sessions.values().length, 1);
  assert.equal([...f.sessions.values()][0].status, 'active');
  assert.match(f.replies[0].text, /Status pengiriman belum dapat dipastikan/);
  assert.match(f.replies[0].text, /Jangan kirim ulang dahulu/);
  assert.doesNotMatch(JSON.stringify(f.logs), /Possible delivery message/);
});
