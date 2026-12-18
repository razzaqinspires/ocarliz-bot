import test from 'node:test';
import assert from 'node:assert/strict';
import { PremiumService } from '../src/services/premium-service.js';

class MemoryDB {
  constructor(records = []) { this.records = new Map(records); }
  get(key, fallback = undefined) { return this.records.has(key) ? this.records.get(key) : fallback; }
  async set(key, value) { this.records.set(key, structuredClone(value)); return value; }
  values() { return [...this.records.values()]; }
}

function setup() {
  const dbs = new Map([
    ['premium-orders', new MemoryDB()],
    ['payment-config', new MemoryDB()],
    ['users', new MemoryDB([['user-1', { id: 'user-1', name: 'Tester', premiumUntil: 0 }]])]
  ]);
  return { service: new PremiumService({ get: name => dbs.get(name) }, { warn() {} }), dbs };
}

test('longer premium subscriptions receive configured duration discounts', () => {
  const { service } = setup();
  assert.equal(service.quote(7).discountPercent, 0);
  assert.equal(service.quote(30).discountPercent, 5);
  assert.equal(service.quote(90).discountPercent, 12);
  assert.ok(service.quote(90).total < service.quote(30).total * 3);
});

test('premium checkout requires configured payment method and stores invoice', async () => {
  const { service } = setup();
  await assert.rejects(service.createOrder('user-1', 'Tester', 30), /belum dikonfigurasi/);
  await service.addMethod({ code: 'DANA', accountNumber: '081234567890', accountName: 'Owner' });
  const { order, methods } = await service.createOrder('user-1', 'Tester', 30);
  assert.equal(order.status, 'awaiting_payment');
  assert.equal(order.days, 30);
  assert.equal(methods[0].code, 'DANA');
});

test('payment reference requires selected method and owner approval extends premium expiry', async () => {
  const { service } = setup();
  await service.addMethod({ code: 'OVO', accountNumber: '081234567890', accountName: 'Owner' });
  const { order } = await service.createOrder('user-1', 'Tester', 30);
  await assert.rejects(service.submitReference(order.id, 'user-1', 'REF-12345'), /Pilih metode/);
  await service.chooseMethod(order.id, 'user-1', 'OVO');
  const submitted = await service.submitReference(order.id, 'user-1', 'REF-12345');
  assert.equal(submitted.status, 'payment_submitted');
  const approved = await service.reviewOrder(order.id, 'owner-1', true);
  assert.equal(approved.status, 'approved');
  assert.ok(approved.premiumUntil > Date.now());
  assert.equal(service.getStatus('user-1').active, true);
});

test('users cannot review orders that have not been submitted', async () => {
  const { service } = setup();
  await service.addMethod({ code: 'GOPAY', accountNumber: '081234567890', accountName: 'Owner' });
  const { order } = await service.createOrder('user-1', 'Tester', 7);
  await assert.rejects(service.reviewOrder(order.id, 'owner-1', true), /belum dikirim/);
});
