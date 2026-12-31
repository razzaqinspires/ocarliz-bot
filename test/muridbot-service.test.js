import test from 'node:test';
import assert from 'node:assert/strict';
import { MuridBotService, MURIDBOT_REGISTRATION_PRICE, MURIDBOT_AFFILIATE_COMMISSION, MURIDBOT_PROGRAM_SHARE } from '../src/services/muridbot-service.js';

class MemoryDB {
  constructor() { this.records = new Map(); }
  get(key, fallback = undefined) { return this.records.has(key) ? this.records.get(key) : fallback; }
  has(key) { return this.records.has(key); }
  values() { return [...this.records.values()]; }
  get size() { return this.records.size; }
  async set(key, value) { this.records.set(key, structuredClone(value)); return value; }
  async update(key, updater, fallback = {}) {
    const current = this.get(key, structuredClone(fallback));
    const next = await updater(structuredClone(current));
    this.records.set(key, structuredClone(next));
    return next;
  }
}

function createService() {
  const db = new MemoryDB();
  const affiliates = new MemoryDB();
  const databases = {
    get(name) {
      if (name === 'muridbot-registrations') return db;
      if (name === 'affiliate-members') return affiliates;
      throw new Error('Unexpected database requested: ' + name);
    }
  };
  return { service: new MuridBotService(databases, { error() {} }), db, affiliates };
}

test('Murid Bot registration amount and program split are fixed', () => {
  assert.equal(MURIDBOT_REGISTRATION_PRICE, 40_000);
  assert.equal(MURIDBOT_AFFILIATE_COMMISSION, 10_000);
  assert.equal(MURIDBOT_PROGRAM_SHARE, 30_000);
  assert.equal(MURIDBOT_AFFILIATE_COMMISSION + MURIDBOT_PROGRAM_SHARE, MURIDBOT_REGISTRATION_PRICE);
});

test('affiliate must register before receiving a usable referral code', async () => {
  const { service } = createService();
  assert.equal(service.getAffiliateByCode('MB-NOT-REGISTERED'), null);
  const first = await service.registerAffiliate('mentor-1', 'Mentor One');
  const again = await service.registerAffiliate('mentor-1', 'Mentor One');
  assert.equal(first.created, true);
  assert.equal(again.created, false);
  assert.equal(first.member.code, again.member.code);
  assert.equal(service.getAffiliateByCode(first.member.code).userId, 'mentor-1');
});

test('only an approved paid registration credits affiliate commission once', async () => {
  const { service } = createService();
  const affiliate = await service.registerAffiliate('mentor-1', 'Mentor One');
  const created = await service.createOrder('student-1', 'Student One', affiliate.member.code);
  assert.equal(created.order.amount, 40_000);
  assert.equal(created.order.affiliateUserId, 'mentor-1');
  assert.equal(service.affiliateSummary('mentor-1').earned, 0);

  const methods = [{ code: 'DANA', accountNumber: '081234567890', accountName: 'Program', enabled: true }];
  await service.chooseMethod(created.order.id, 'student-1', 'DANA', methods);
  await service.submitReference(created.order.id, 'student-1', 'TRX-2026-001');
  assert.equal(service.affiliateSummary('mentor-1').qualifiedReferrals, 0);

  const approved = await service.reviewOrder(created.order.id, 'owner-1', true);
  assert.equal(approved.status, 'approved');
  assert.equal(approved.paymentReference, 'TRX-2026-001');
  assert.equal(service.affiliateSummary('mentor-1').qualifiedReferrals, 1);
  assert.equal(service.affiliateSummary('mentor-1').earned, 10_000);
  assert.equal(service.affiliateSummary('mentor-1').pending, 10_000);
  await assert.rejects(service.reviewOrder(created.order.id, 'owner-1', true), /sudah diproses/);
  await assert.rejects(service.createOrder('student-1', 'Student One', affiliate.member.code), /sudah terdaftar/);
  assert.equal(service.affiliateSummary('mentor-1').earned, 10_000);
});

test('rejected or unpaid registrations do not generate affiliate commission', async () => {
  const { service } = createService();
  const affiliate = await service.registerAffiliate('mentor-2', 'Mentor Two');
  const { order } = await service.createOrder('student-2', 'Student Two', affiliate.member.code);
  await service.chooseMethod(order.id, 'student-2', 'DANA', [{ code: 'DANA', accountNumber: '081234567890', accountName: 'Program', enabled: true }]);
  await service.submitReference(order.id, 'student-2', 'TRX-2026-002');
  await service.reviewOrder(order.id, 'owner-1', false);
  assert.equal(service.affiliateSummary('mentor-2').earned, 0);
  assert.equal(service.affiliateSummary('mentor-2').qualifiedReferrals, 0);
});

test('self-referral and invalid referral codes are rejected', async () => {
  const { service } = createService();
  const affiliate = await service.registerAffiliate('same-user', 'Same User');
  await assert.rejects(service.createOrder('same-user', 'Same User', affiliate.member.code), /milik sendiri/);
  await assert.rejects(service.createOrder('student-3', 'Student Three', 'MB-INVALID'), /tidak ditemukan/);
});

test('active registration invoice is reused instead of duplicated', async () => {
  const { service, db } = createService();
  const first = await service.createOrder('student-4', 'Student Four');
  const second = await service.createOrder('student-4', 'Student Four');
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(first.order.id, second.order.id);
  assert.equal(db.size, 2);
});

test('registration flow uses only Murid Bot and affiliate databases', async () => {
  const { service } = createService();
  const order = await service.createOrder('student-5', 'Student Five');
  assert.equal(order.order.status, 'awaiting_payment');
  assert.equal(service.getLatestOrder('student-5').id, order.order.id);
});

test('owner payout ledger reduces pending commission and rejects overpayment', async () => {
  const { service } = createService();
  const affiliate = await service.registerAffiliate('mentor-3', 'Mentor Three');
  const { order } = await service.createOrder('student-6', 'Student Six', affiliate.member.code);
  await service.chooseMethod(order.id, 'student-6', 'DANA', [{ code: 'DANA', accountNumber: '081234567890', accountName: 'Program', enabled: true }]);
  await service.submitReference(order.id, 'student-6', 'TRX-2026-003');
  await service.reviewOrder(order.id, 'owner-1', true);

  const paid = await service.markAffiliatePayout(affiliate.member.code, 5_000, 'owner-1');
  assert.equal(paid.earned, 10_000);
  assert.equal(paid.paid, 5_000);
  assert.equal(paid.pending, 5_000);
  await assert.rejects(service.markAffiliatePayout(affiliate.member.code, 6_000, 'owner-1'), /melebihi komisi/);
});
