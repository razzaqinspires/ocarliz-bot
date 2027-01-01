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
