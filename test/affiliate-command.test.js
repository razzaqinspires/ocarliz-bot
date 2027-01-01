import test from 'node:test';
import assert from 'node:assert/strict';
import affiliatePlugin from '../src/plugins/user/affiliate.js';

function createContext({ args = [], isOwner = false, isGroup = false } = {}) {
  const replies = [];
  const service = {
    async register(userId, name) {
      return { created: true, member: { userId, name, code: 'AF-ABC123' } };
    },
    getMember() { return null; },
    getWallet() { return { availableBalance: 0, reservedBalance: 0, totalEarned: 0, totalWithdrawn: 0 }; },
    listCampaigns() {
      return [{
        id: 'CMP-ABC123',
        title: 'Catalog Sample',
        description: 'Sample promotion',
        model: 'CPC',
        rewardValue: 500,
        fundedAmount: 10_000,
        spentAmount: 0,
        status: 'active'
      }];
    },
    async createLink(userId, campaignId, placement) {
      return {
        created: true,
        link: {
          token: '0123456789abcdef01234567',
          affiliateUserId: userId,
          campaignId,
          placement,
          status: 'active'
        }
      };
    },
    stats() { return { links: 1, clicks: 10, uniqueClicks: 8, pendingEvents: 2, approvedEvents: 4, rejectedEvents: 1 }; },
    history() { return []; },
    campaignReport() {
      return {
        campaign: { id: 'CMP-ABC123', title: 'Catalog Sample', status: 'active', model: 'CPC', rewardValue: 500, budgetCap: 10_000, fundedAmount: 10_000, spentAmount: 500 },
        remainingFunds: 9_500, clicks: 10, uniqueClicks: 8, pendingEvents: 2, approvedEvents: 4, rejectedEvents: 1, approvedReward: 500
      };
    },
    getWithdrawal(id) {
      return id === 'WDR-ABC123' ? { id, affiliateUserId: 'affiliate-user@s.whatsapp.net', amount: 50_000, method: 'DANA', accountNumber: '081234567890', accountName: 'Affiliate Name', status: 'pending' } : null;
    }
  };
  const ctx = {
    args,
    prefix: '.',
    senderId: 'affiliate-user@s.whatsapp.net',
    senderName: 'Non Student',
    isOwner,
    serialized: { isGroup },
    app: {
      affiliateMarketing: service,
      cloudflareTunnel: { publicUrl: 'https://ocarliz-demo.trycloudflare.com', enabled: true },
      config: { publicBaseUrl: 'http://localhost:3000', ownerNumbers: [] },
      logger: { warn() {} }
    },
    async reply(text, options = {}) { replies.push({ text, options }); }
  };
  return { ctx, replies };
}

test('affiliate registration is independent from Murid Bot registration', async () => {
  const { ctx, replies } = createContext({ args: ['register'] });
  await affiliatePlugin.execute(ctx);
  assert.match(replies[0].text, /AFFILIATE MARKETING · REGISTRATION/);
  assert.match(replies[0].text, /Tidak perlu mendaftar sebagai murid/);
  assert.doesNotMatch(replies[0].text, /Rp40\.000/);
});

test('affiliate catalog can be viewed without joining Murid Bot', async () => {
  const { ctx, replies } = createContext({ args: ['catalog'] });
  await affiliatePlugin.execute(ctx);
  assert.match(replies[0].text, /PROMOTION CATALOG/);
  assert.match(replies[0].text, /Catalog Sample/);
  const list = JSON.parse(replies[0].options.nativeButtons[0].buttonParamsJson);
  assert.equal(list.sections[0].rows[0].id, '.affiliate link CMP-ABC123');
});

test('affiliate link generates a public tracking URL, not a private dashboard access URL', async () => {
  const { ctx, replies } = createContext({ args: ['link', 'CMP-ABC123', 'group-wa'] });
  await affiliatePlugin.execute(ctx);
  assert.match(replies[0].text, /https:\/\/ocarliz-demo\.trycloudflare\.com\/go\/0123456789abcdef01234567/);
  assert.doesNotMatch(replies[0].text, /\/access\//);
  assert.equal(replies[0].options.urlButton.url, 'https://ocarliz-demo.trycloudflare.com/go/0123456789abcdef01234567');
});

test('affiliate withdrawal is rejected in group chats', async () => {
  const { ctx, replies } = createContext({ args: ['withdraw', '50000|DANA|081234567890|Test'], isGroup: true });
  await affiliatePlugin.execute(ctx);
  assert.match(replies[0].text, /chat pribadi/);
});


test('campaign performance report is owner-only and shows remaining funded balance', async () => {
  const { ctx, replies } = createContext({ args: ['campaign', 'inspect', 'CMP-ABC123'], isOwner: true });
  await affiliatePlugin.execute(ctx);
  assert.match(replies[0].text, /CAMPAIGN PERFORMANCE REPORT/);
  assert.match(replies[0].text, /Dana tersisa: Rp9/);
  assert.match(replies[0].text, /Event pending: 2/);
});

test('withdrawal account details are restricted to owner private chat', async () => {
  const groupAttempt = createContext({ args: ['withdrawal-detail', 'WDR-ABC123'], isOwner: true, isGroup: true });
  await affiliatePlugin.execute(groupAttempt.ctx);
  assert.match(groupAttempt.replies[0].text, /hanya dapat dibuka di chat pribadi/);
  assert.doesNotMatch(groupAttempt.replies[0].text, /081234567890/);

  const privateOwner = createContext({ args: ['withdrawal-detail', 'WDR-ABC123'], isOwner: true });
  await affiliatePlugin.execute(privateOwner.ctx);
  assert.match(privateOwner.replies[0].text, /PRIVATE WITHDRAWAL DETAIL/);
  assert.match(privateOwner.replies[0].text, /081234567890/);
  assert.match(privateOwner.replies[0].text, /Affiliate Name/);
});


test('.affiliate home lists earning models, active campaigns, and the separate student referral path', async () => {
  const { ctx, replies } = createContext({ args: [] });
  await affiliatePlugin.execute(ctx);
  assert.match(replies[0].text, /PROGRAM & CAMPAIGN DIRECTORY/);
  assert.match(replies[0].text, /CPC/);
  assert.match(replies[0].text, /CPA/);
  assert.match(replies[0].text, /CPL/);
  assert.match(replies[0].text, /CPS/);
  assert.match(replies[0].text, /\.referral/);
  assert.match(replies[0].text, /Catalog Sample/);
  assert.ok(replies[0].options.quickReplies.some(item => item.id === '.referral'));
});
