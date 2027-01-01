import test from 'node:test';
import assert from 'node:assert/strict';
import { AffiliateMarketingService } from '../src/services/affiliate-marketing-service.js';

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

function createService() {
  const databases = new Map([
    'affiliate-members', 'affiliate-campaigns', 'affiliate-links', 'affiliate-events',
    'affiliate-wallets', 'affiliate-ledger', 'affiliate-withdrawals', 'affiliate-settings'
  ].map(name => [name, new MemoryDB()]));
  const manager = { get(name) {
    const db = databases.get(name);
    if (!db) throw new Error('Unexpected database: ' + name);
    return db;
  } };
  return new AffiliateMarketingService(manager, { warn() {}, error() {} });
}

async function fundedCpc(service, affiliateId = 'affiliate-user') {
  const { member } = await service.register(affiliateId, 'Affiliate User');
  const campaign = await service.createCampaign({
    title: 'Demo Catalog',
    description: 'Catalog for test clicks',
    targetUrl: 'https://example.com/catalog',
    model: 'CPC',
    rewardValue: 500,
    budgetCap: 20_000,
    ownerId: 'owner'
  });
  await service.fundCampaign(campaign.id, 10_000, 'ADVERTISER-DEPOSIT-001', 'owner');
  await service.activateCampaign(campaign.id);
  const { link } = await service.createLink(affiliateId, campaign.id, 'group-sample');
  return { member, campaign, link };
}

test('affiliate registration is independent and does not require Murid Bot referral membership', async () => {
  const service = createService();
  const first = await service.register('non-student-user', 'Non Student');
  const second = await service.register('non-student-user', 'Non Student');
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(first.member.code, second.member.code);
  assert.equal(service.getMember('non-student-user').status, 'active');
  assert.equal(service.getWallet('non-student-user').availableBalance, 0);
});

test('campaign cannot activate before advertiser funding is recorded', async () => {
  const service = createService();
  const campaign = await service.createCampaign({
    title: 'Unfunded Campaign',
    targetUrl: 'https://example.com',
    model: 'CPC',
    rewardValue: 100,
    budgetCap: 1_000,
    ownerId: 'owner'
  });
  await assert.rejects(service.activateCampaign(campaign.id), /belum mempunyai dana/);
  const funded = await service.fundCampaign(campaign.id, 1_000, 'FUNDS-RECEIVED-001', 'owner');
  assert.equal(funded.fundedAmount, 1_000);
  assert.equal((await service.activateCampaign(campaign.id)).status, 'active');
});

test('CPC click is tracked first and paid to wallet only after owner validation', async () => {
  const service = createService();
  const { link, campaign } = await fundedCpc(service);
  const click = await service.trackClick(link.token, { remoteAddress: '203.0.113.10', userAgent: 'UnitTest/1.0' });
  assert.equal(click.ok, true);
  assert.equal(click.duplicate, false);
  assert.equal(click.destination, 'https://example.com/catalog');
  assert.equal(service.getWallet('affiliate-user').availableBalance, 0);

  const stats = service.stats('affiliate-user');
  assert.equal(stats.clicks, 1);
  assert.equal(stats.uniqueClicks, 1);
  assert.equal(stats.pendingEvents, 1);

  const event = await service.reviewEvent(click.eventId, true, 'owner');
  assert.equal(event.status, 'approved');
  assert.equal(event.approvedAmount, 500);
  assert.equal(service.getWallet('affiliate-user').availableBalance, 500);
  assert.equal(service.getCampaign(campaign.id).spentAmount, 500);
  await assert.rejects(service.reviewEvent(click.eventId, true, 'owner'), /sudah diproses/);
});

test('repeat click from the same visitor and link on the same UTC day does not create another payable event', async () => {
  const service = createService();
  const { link } = await fundedCpc(service, 'affiliate-duplicate');
  const first = await service.trackClick(link.token, { remoteAddress: '198.51.100.20' });
  const second = await service.trackClick(link.token, { remoteAddress: '198.51.100.20' });
  assert.equal(first.duplicate, false);
  assert.equal(second.duplicate, true);
  assert.equal(service.stats('affiliate-duplicate').clicks, 2);
  assert.equal(service.stats('affiliate-duplicate').uniqueClicks, 1);
  assert.equal(service.stats('affiliate-duplicate').pendingEvents, 1);
});

test('CPA/CPL/CPS conversions use external references and cannot be double-submitted', async () => {
  const service = createService();
  const { campaign } = await service.register('affiliate-conversion', 'Conversion Affiliate').then(async ({ member }) => {
    const campaign = await service.createCampaign({
      title: 'Lead Campaign', targetUrl: 'https://example.com/lead', model: 'CPL',
      rewardValue: 2_000, budgetCap: 20_000, ownerId: 'owner'
    });
    await service.fundCampaign(campaign.id, 10_000, 'LEAD-FUND-001', 'owner');
    await service.activateCampaign(campaign.id);
    return { member, campaign };
  });
  const { link } = await service.createLink('affiliate-conversion', campaign.id, 'wa-group');
  const conversion = await service.recordConversion(link.token, 'LEAD-EXTERNAL-001');
  assert.equal(conversion.rewardAmount, 2_000);
  assert.equal(conversion.status, 'pending_review');
  await assert.rejects(service.recordConversion(link.token, 'LEAD-EXTERNAL-001'), /sudah pernah/);
  await service.reviewEvent(conversion.id, true, 'owner');
  assert.equal(service.getWallet('affiliate-conversion').availableBalance, 2_000);
});

test('CPS reward is calculated as a percentage of the externally validated sale amount', async () => {
  const service = createService();
  await service.register('affiliate-cps', 'CPS Affiliate');
  const campaign = await service.createCampaign({
    title: 'Sales Campaign', targetUrl: 'https://example.com/product', model: 'CPS',
    rewardValue: 10, budgetCap: 100_000, ownerId: 'owner'
  });
  await service.fundCampaign(campaign.id, 20_000, 'SALES-FUND-001', 'owner');
  await service.activateCampaign(campaign.id);
  const { link } = await service.createLink('affiliate-cps', campaign.id);
  const conversion = await service.recordConversion(link.token, 'ORDER-0001', 50_000);
  assert.equal(conversion.rewardAmount, 5_000);
  await service.reviewEvent(conversion.id, true, 'owner');
  assert.equal(service.getWallet('affiliate-cps').availableBalance, 5_000);
});

test('withdrawal reserves wallet funds and rejection returns them', async () => {
  const service = createService();
  const { link } = await fundedCpc(service, 'affiliate-withdrawal');
  const click = await service.trackClick(link.token, { remoteAddress: '192.0.2.50' });
  await service.reviewEvent(click.eventId, true, 'owner');
  const request = await service.requestWithdrawal('affiliate-withdrawal', 300, 'DANA', '081234567890', 'Affiliate Name');
  assert.equal(service.getWallet('affiliate-withdrawal').availableBalance, 200);
  assert.equal(service.getWallet('affiliate-withdrawal').reservedBalance, 300);
  await service.reviewWithdrawal(request.id, false, 'owner');
  assert.equal(service.getWallet('affiliate-withdrawal').availableBalance, 500);
  assert.equal(service.getWallet('affiliate-withdrawal').reservedBalance, 0);
});

test('withdrawal marked paid updates lifetime withdrawn total without increasing balance', async () => {
  const service = createService();
  const { link } = await fundedCpc(service, 'affiliate-paid');
  const click = await service.trackClick(link.token, { remoteAddress: '192.0.2.51' });
  await service.reviewEvent(click.eventId, true, 'owner');
  const request = await service.requestWithdrawal('affiliate-paid', 500, 'BANK', '1234567890', 'Affiliate Name');
  await service.reviewWithdrawal(request.id, true, 'owner');
  assert.equal(service.getWallet('affiliate-paid').availableBalance, 0);
  assert.equal(service.getWallet('affiliate-paid').reservedBalance, 0);
  assert.equal(service.getWallet('affiliate-paid').totalWithdrawn, 500);
});

test('campaign destination rejects local hosts and unsupported reward models', async () => {
  const service = createService();
  await assert.rejects(service.createCampaign({
    title: 'Local URL', targetUrl: 'http://127.0.0.1:3000', model: 'CPC',
    rewardValue: 100, budgetCap: 1000, ownerId: 'owner'
  }), /URL tujuan harus/);
  await assert.rejects(service.createCampaign({
    title: 'CPM not ready', targetUrl: 'https://example.com', model: 'CPM',
    rewardValue: 100, budgetCap: 1000, ownerId: 'owner'
  }), /CPM belum aktif/);
});

test('one visitor cannot generate multiple payable CPC clicks by switching affiliate links for the same campaign that day', async () => {
  const service = createService();
  const firstSetup = await fundedCpc(service, 'affiliate-one');
  await service.register('affiliate-two', 'Affiliate Two');
  const secondLink = await service.createLink('affiliate-two', firstSetup.campaign.id, 'other-group');
  const first = await service.trackClick(firstSetup.link.token, { remoteAddress: '203.0.113.44' });
  const second = await service.trackClick(secondLink.link.token, { remoteAddress: '203.0.113.44' });
  assert.equal(first.duplicate, false);
  assert.equal(second.duplicate, true);
  assert.equal(service.stats('affiliate-one').pendingEvents, 1);
  assert.equal(service.stats('affiliate-two').pendingEvents, 0);
});


test('advertiser funding references are unique across campaigns and cannot be double-credited', async () => {
  const service = createService();
  const first = await service.createCampaign({
    title: 'First Campaign', targetUrl: 'https://example.com/one', model: 'CPC',
    rewardValue: 100, budgetCap: 5_000, ownerId: 'owner'
  });
  const second = await service.createCampaign({
    title: 'Second Campaign', targetUrl: 'https://example.com/two', model: 'CPC',
    rewardValue: 100, budgetCap: 5_000, ownerId: 'owner'
  });
  await service.fundCampaign(first.id, 1_000, 'BANK-TRANSFER-REF-9001', 'owner');
  await assert.rejects(service.fundCampaign(first.id, 1_000, ' bank-transfer-ref-9001 ', 'owner'), /sudah digunakan/);
  await assert.rejects(service.fundCampaign(second.id, 1_000, 'BANK-TRANSFER-REF-9001', 'owner'), /sudah digunakan/);
  assert.equal(service.getCampaign(first.id).fundedAmount, 1_000);
  assert.equal(service.getCampaign(second.id).fundedAmount, 0);
});

test('CPS conversion rejects unsafe sale values and rewards beyond the campaign money limit', async () => {
  const service = createService();
  await service.register('affiliate-cps-limit', 'CPS Affiliate');
  const campaign = await service.createCampaign({
    title: 'Bounded Sales Campaign', targetUrl: 'https://example.com/product', model: 'CPS',
    rewardValue: 90, budgetCap: 1_000_000_000, ownerId: 'owner'
  });
  await service.fundCampaign(campaign.id, 1_000_000_000, 'CPS-FUND-LIMIT-001', 'owner');
  await service.activateCampaign(campaign.id);
  const { link } = await service.createLink('affiliate-cps-limit', campaign.id);
  await assert.rejects(service.recordConversion(link.token, 'ORDER-UNSAFE-1', '9007199254740992'), /bilangan bulat rupiah positif/);
  await assert.rejects(service.recordConversion(link.token, 'ORDER-TOO-LARGE-1', Number.MAX_SAFE_INTEGER), /batas aman kampanye/);
  await assert.rejects(service.recordConversion(link.token, 'ORDER-FRACTION-1', 1000.5), /bilangan bulat rupiah positif/);
});

test('new conversions are not accepted after a campaign budget has been fully consumed', async () => {
  const service = createService();
  await service.register('affiliate-exhausted', 'Exhausted Affiliate');
  const campaign = await service.createCampaign({
    title: 'Exhaustible Lead Campaign', targetUrl: 'https://example.com/lead', model: 'CPA',
    rewardValue: 1_000, budgetCap: 1_000, ownerId: 'owner'
  });
  await service.fundCampaign(campaign.id, 1_000, 'CPA-FUND-EXHAUST-1', 'owner');
  await service.activateCampaign(campaign.id);
  const { link } = await service.createLink('affiliate-exhausted', campaign.id);
  const first = await service.recordConversion(link.token, 'LEAD-EXHAUST-001');
  await service.reviewEvent(first.id, true, 'owner');
  await assert.rejects(service.recordConversion(link.token, 'LEAD-EXHAUST-002'), /Dana kampanye tidak tersedia/);
});

test('campaign report summarizes budget, traffic, and event review outcomes', async () => {
  const service = createService();
  const { campaign, link } = await fundedCpc(service, 'affiliate-report');
  const click = await service.trackClick(link.token, { remoteAddress: '203.0.113.78' });
  await service.reviewEvent(click.eventId, true, 'owner');
  const report = service.campaignReport(campaign.id);
  assert.equal(report.remainingFunds, 9_500);
  assert.equal(report.clicks, 1);
  assert.equal(report.uniqueClicks, 1);
  assert.equal(report.pendingEvents, 0);
  assert.equal(report.approvedEvents, 1);
  assert.equal(report.approvedReward, 500);
  assert.equal(service.campaignReport('CMP-UNKNOWN'), null);
});

test('withdrawal lookup returns the saved request for owner-only detail display', async () => {
  const service = createService();
  const { link } = await fundedCpc(service, 'affiliate-withdrawal-detail');
  const click = await service.trackClick(link.token, { remoteAddress: '192.0.2.90' });
  await service.reviewEvent(click.eventId, true, 'owner');
  const request = await service.requestWithdrawal('affiliate-withdrawal-detail', 500, 'DANA', '081234567890', 'Affiliate Name');
  assert.deepEqual(service.getWithdrawal(request.id), request);
  assert.equal(service.getWithdrawal('WDR-MISSING'), null);
});
