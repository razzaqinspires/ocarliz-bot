import test from 'node:test';
import assert from 'node:assert/strict';
import referralPlugin from '../src/plugins/user/referral.js';

function context({ args = [], isGroup = false, isOwner = false, member = null } = {}) {
  const replies = [];
  const summary = member ? {
    member, qualifiedReferrals: 5, earned: 50_000, paid: 10_000, pending: 40_000
  } : null;
  const service = {
    getReferral() { return member; },
    referralSummary() { return summary; },
    async registerReferral(userId, name) {
      return { created: true, member: { userId, name, code: 'MB-ABC12345', status: 'active' } };
    }
  };
  const ctx = {
    args, isOwner, prefix: '.', senderId: 'referral-user@s.whatsapp.net', senderName: 'Referral User',
    serialized: { isGroup },
    app: { muridbotReferral: service },
    async reply(text, options = {}) { replies.push({ text, options }); },
    sock: { async sendMessage() {} }
  };
  return { ctx, replies };
}

test('.referral home explains the student commission split before registration', async () => {
  const { ctx, replies } = context();
  await referralPlugin.execute(ctx);
  assert.match(replies[0].text, /BELUM TERDAFTAR/);
  assert.match(replies[0].text, /Rp40.000/);
  assert.match(replies[0].text, /Rp10.000/);
  assert.match(replies[0].text, /Rp30.000/);
  assert.ok(replies[0].options.quickReplies.some(item => item.id === '.referral daftar'));
});

test('.referral daftar issues a code and separates the program from affiliate marketing', async () => {
  const { ctx, replies } = context({ args: ['daftar'] });
  await referralPlugin.execute(ctx);
  assert.match(replies[0].text, /MB-ABC12345/);
  assert.match(replies[0].text, /Rp10.000/);
  assert.match(replies[0].text, /Affiliate Marketing/);
  assert.ok(replies[0].options.quickReplies.some(item => item.id === '.referral income'));
});

test('.referral home shows personal code and complete commission state when registered', async () => {
  const member = { userId: 'referral-user@s.whatsapp.net', name: 'Referral User', code: 'MB-ABC12345', status: 'active' };
  const { ctx, replies } = context({ member });
  await referralPlugin.execute(ctx);
  assert.match(replies[0].text, /Pendaftaran valid: 5/);
  assert.match(replies[0].text, /Komisi per pendaftaran valid: Rp10.000/);
  assert.match(replies[0].text, /Telah dibayarkan: Rp10.000/);
  assert.match(replies[0].text, /Menunggu pencairan: Rp40.000/);
  assert.ok(replies[0].options.quickReplies.some(item => item.id === '.referral income'));
  assert.ok(replies[0].options.quickReplies.some(item => item.id === '.affiliate' && item.text === 'Affiliate Marketing'));
  assert.match(replies[0].text, /Bagikan kode melalui/);
});

test('.referral management rejects group chats', async () => {
  const { ctx, replies } = context({ isGroup: true });
  await referralPlugin.execute(ctx);
  assert.match(replies[0].text, /chat pribadi/);
});
