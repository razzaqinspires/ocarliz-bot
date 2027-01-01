import test from 'node:test';
import assert from 'node:assert/strict';
import premiumPlugin from '../src/plugins/user/premium.js';
import { PremiumService } from '../src/services/premium-service.js';

class MemoryDB {
  constructor(records = []) { this.records = new Map(records); }
  get(key, fallback = undefined) { return this.records.has(key) ? this.records.get(key) : fallback; }
  async set(key, value) { this.records.set(key, structuredClone(value)); return value; }
  values() { return [...this.records.values()]; }
}

test('.premium buy displays payment methods in a highlighted native list', async () => {
  const databases = new Map([
    ['premium-orders', new MemoryDB()],
    ['payment-config', new MemoryDB()],
    ['users', new MemoryDB([['user-1', { id: 'user-1', name: 'Tester', premiumUntil: 0 }]])]
  ]);
  const service = new PremiumService({ get: name => databases.get(name) }, { warn() {} });
  await service.addMethod({ code: 'DANA', accountNumber: '081234567890', accountName: 'Owner' });
  const replies = [];
  const ctx = {
    args: ['buy', '7'],
    senderId: 'user-1',
    senderName: 'Tester',
    app: { premium: service },
    async reply(text, options = {}) { replies.push({ text, options }); }
  };
  await premiumPlugin.execute(ctx);
  const button = replies[0].options.nativeButtons.find(item => item.name === 'single_select');
  assert.ok(button);
  const params = JSON.parse(button.buttonParamsJson);
  assert.ok(params.sections.length > 0);
  assert.ok(params.sections.every(section => typeof section.highlight_label === 'string' && section.highlight_label.trim()));
  assert.equal(params.sections[0].highlight_label, 'PAYMENT METHODS · INVOICE');
  assert.equal(params.sections[0].rows[0].id.includes('.premium pay '), true);
});


test('.premium home lists only implemented benefits, package prices, and separate earning programs', async () => {
  const databases = new Map([
    ['premium-orders', new MemoryDB()],
    ['payment-config', new MemoryDB([['settings', { dailyRate: 1000, serviceFeePercent: 0.5, discounts: [
      { minDays: 1, percent: 0 }, { minDays: 30, percent: 5 }, { minDays: 90, percent: 12 }, { minDays: 365, percent: 30 }
    ], methods: [] }]])],
    ['users', new MemoryDB([['user-1', { id: 'user-1', name: 'Tester', premiumUntil: 0 }]])]
  ]);
  const service = new PremiumService({ get: name => databases.get(name) }, { warn() {} });
  const replies = [];
  await premiumPlugin.execute({
    args: [], senderId: 'user-1', senderName: 'Tester',
    app: { premium: service },
    async reply(text, options = {}) { replies.push({ text, options }); }
  });
  assert.ok(replies[0].text.includes('BENEFIT YANG AKTIF DI SISTEM'));
  assert.ok(replies[0].text.includes('.premiumai'));
  assert.ok(replies[0].text.includes('7 hari'));
  assert.ok(replies[0].text.includes('365 hari'));
  assert.ok(replies[0].text.includes('.premium buy 7'));
  assert.ok(replies[0].text.includes('.affiliate'));
  assert.ok(replies[0].text.includes('.referral'));
  const params = JSON.parse(replies[0].options.nativeButtons[0].buttonParamsJson);
  assert.equal(params.sections.length, 2);
  assert.deepEqual(params.sections[0].rows.map(row => row.id), [
    '.premium buy 7', '.premium buy 30', '.premium buy 90', '.premium buy 365'
  ]);
  assert.deepEqual(params.sections[1].rows.map(row => row.id), ['.affiliate', '.referral']);
});
