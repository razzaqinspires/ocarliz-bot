import test from 'node:test';
import assert from 'node:assert/strict';
import registrationPlugin from '../src/plugins/user/daftarmuridbot.js';
import { MuridBotReferralService } from '../src/services/muridbot-service.js';

class MemoryDB {
  constructor() { this.records = new Map(); }
  get(key, fallback = undefined) { return this.records.has(key) ? this.records.get(key) : fallback; }
  has(key) { return this.records.has(key); }
  values() { return [...this.records.values()]; }
  async set(key, value) { this.records.set(key, structuredClone(value)); return value; }
  async update(key, updater, fallback = {}) {
    const current = this.get(key, structuredClone(fallback));
    const next = await updater(structuredClone(current));
    this.records.set(key, structuredClone(next));
    return next;
  }
}

function context() {
  const registrations = new MemoryDB();
  const affiliates = new MemoryDB();
  const service = new MuridBotReferralService({
    get(name) {
      if (name === 'muridbot-registrations') return registrations;
      if (name === 'referral-members') return affiliates;
      throw new Error('Unexpected database: ' + name);
    }
  }, { error() {} });
  const replies = [];
  const notifications = [];
  const ctx = {
    args: [],
    prefix: '.',
    senderId: 'student@s.whatsapp.net',
    senderName: 'Student',
    chatId: 'student@s.whatsapp.net',
    isOwner: false,
    serialized: { isGroup: false },
    sock: { async sendMessage(jid, content) { notifications.push({ jid, content }); } },
    app: {
      muridbotReferral: service,
      premium: { settings: () => ({
        methods: [{ code: 'DANA', accountNumber: '081234567890', accountName: 'Program', enabled: true }]
      }) },
      config: { ownerNumbers: ['6281234567890'] },
      logger: { warn() {} }
    },
    async reply(text, options = {}) { replies.push({ text, options }); }
  };
  return { ctx, service, replies, notifications };
}

test('registration command creates fixed Rp40,000 invoice and payment list', async () => {
  const { ctx, service, replies } = context();
  await registrationPlugin.execute(ctx);
  assert.match(replies.at(-1).text, /Rp40\.000/);
  const order = service.getLatestOrder(ctx.senderId);
  assert.equal(order.amount, 40_000);
  assert.equal(order.status, 'awaiting_payment');
  const button = replies.at(-1).options.nativeButtons[0];
  const rows = JSON.parse(button.buttonParamsJson).sections[0].rows;
  assert.equal(rows[0].id, '.daftarmuridbot pay ' + order.id + ' DANA');
});

test('registration payment, reference submission, and owner approval follow separate flow from Premium', async () => {
  const { ctx, service, replies, notifications } = context();
  await registrationPlugin.execute(ctx);
  const order = service.getLatestOrder(ctx.senderId);

  ctx.args = ['pay', order.id, 'DANA'];
  await registrationPlugin.execute(ctx);
  assert.match(replies.at(-1).text, /Nomor tujuan: 081234567890/);
  assert.match(replies.at(-1).text, /TOTAL TRANSFER: Rp40\.000/);

  ctx.args = ['paid', order.id, 'TRX-MURID-001'];
  await registrationPlugin.execute(ctx);
  assert.equal(service.getOrder(order.id).status, 'payment_submitted');
  assert.equal(notifications.length, 1);
  assert.match(notifications[0].content.text, /REGISTRATION PAYMENT REVIEW/);

  ctx.isOwner = true;
  ctx.senderId = 'owner@s.whatsapp.net';
  ctx.args = ['approve', order.id];
  await registrationPlugin.execute(ctx);
  assert.equal(service.getOrder(order.id).status, 'approved');
  assert.equal(notifications.length, 2);
  assert.equal(notifications[1].jid, 'student@s.whatsapp.net');
});
