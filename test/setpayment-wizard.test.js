import test from 'node:test';
import assert from 'node:assert/strict';
import paymentPlugin from '../src/plugins/owner/setpayment.js';

class MemoryDB {
  constructor() { this.records = new Map(); }
  get(key, fallback = undefined) { return this.records.has(key) ? this.records.get(key) : fallback; }
  async set(key, value) { this.records.set(key, structuredClone(value)); return value; }
  async delete(key) { return this.records.delete(key); }
}

function createContext({ prefix = '.', args = [] } = {}) {
  const sessions = new MemoryDB();
  const messages = [];
  const settings = {
    dailyRate: 1500,
    serviceFeePercent: 0.5,
    discounts: [
      { minDays: 1, percent: 0 },
      { minDays: 30, percent: 5 }
    ],
    methods: []
  };
  const calls = { addMethod: [], removeMethod: [], updateSettings: [] };
  const premium = {
    settings: () => structuredClone(settings),
    async addMethod(method) {
      calls.addMethod.push(structuredClone(method));
      settings.methods = settings.methods.filter(item => item.code !== method.code);
      settings.methods.push({ ...method, enabled: true });
    },
    async removeMethod(code) {
      calls.removeMethod.push(code);
      settings.methods = settings.methods.filter(item => item.code !== code);
    },
    async updateSettings(patch) {
      calls.updateSettings.push(structuredClone(patch));
      Object.assign(settings, structuredClone(patch));
    }
  };
  let sent = 0;
  const ctx = {
    prefix,
    args,
    isOwner: true,
    senderId: 'owner@s.whatsapp.net',
    chatId: 'owner@s.whatsapp.net',
    serialized: { isGroup: false },
    app: {
      premium,
      config: { botName: 'Ocarliz BOT' },
      logger: { warn() {} },
      databases: {
        get(name) {
          if (name === 'payment-setup-sessions') return sessions;
          throw new Error('Unexpected database: ' + name);
        }
      }
    },
    async reply(text, options = {}) {
      messages.push({ text, options });
      sent += 1;
      return { key: { id: 'payment-prompt-' + sent } };
    }
  };
  return { ctx, sessions, messages, settings, calls };
}

function rowsOf(message) {
  const button = message.options.nativeButtons?.find(item => item.name === 'single_select');
  assert.ok(button, 'expected a native single-select button');
  const params = JSON.parse(button.buttonParamsJson);
  assert.ok(params.sections.length > 0);
  assert.ok(params.sections.every(section => typeof section.highlight_label === 'string' && section.highlight_label.trim()));
  return params.sections.flatMap(section => section.rows || []);
}

test('payment home menu exposes all settings as button actions', async () => {
  const { ctx, messages } = createContext();
  await paymentPlugin.execute(ctx);

  const ids = rowsOf(messages.at(-1)).map(row => row.id);
  assert.deepEqual(ids, [
    '.setpayment add',
    '.setpayment remove',
    '.setpayment price',
    '.setpayment fee',
    '.setpayment discounts',
    '.setpayment list'
  ]);
});

test('adding a payment method uses buttons for choices and reply prompts for sensitive fields', async () => {
  const { ctx, sessions, messages, calls } = createContext();

  ctx.args = ['add'];
  await paymentPlugin.execute(ctx);
  const methods = rowsOf(messages.at(-1));
  assert.ok(methods.some(row => row.id === '.setpayment addmethod DANA'));
  assert.ok(methods.some(row => row.id === '.setpayment addmethod BANK'));

  ctx.args = ['addmethod', 'DANA'];
  await paymentPlugin.execute(ctx);
  let pending = sessions.get(ctx.senderId);
  assert.equal(pending.kind, 'add-method');
  assert.equal(pending.step, 'accountNumber');
  assert.ok(messages.at(-1).text.includes('Masukkan nomor akun DANA'));
  assert.ok(messages.at(-1).options.quickReplies.some(button => button.id === '.setpayment cancel'));
  assert.ok(messages.at(-1).text.includes('.setpayment cancel'));

  await paymentPlugin.handlePendingReply(ctx, pending, '081234567890');
  pending = sessions.get(ctx.senderId);
  assert.equal(pending.step, 'accountName');
  assert.equal(pending.accountNumber, '081234567890');
  assert.ok(messages.at(-1).text.includes('nama pemilik'));

  await paymentPlugin.handlePendingReply(ctx, pending, 'Arifi Razzaq');
  assert.deepEqual(calls.addMethod, [{
    code: 'DANA',
    accountNumber: '081234567890',
    accountName: 'Arifi Razzaq'
  }]);
  assert.equal(sessions.get(ctx.senderId, null), null);
  assert.ok(messages.at(-1).text.includes('Metode DANA berhasil disimpan.'));
});

test('bank setup requests bank name, account number and account holder by sequential replies', async () => {
  const { ctx, sessions, calls } = createContext();

  ctx.args = ['addmethod', 'BANK'];
  await paymentPlugin.execute(ctx);
  let pending = sessions.get(ctx.senderId);
  assert.equal(pending.step, 'bankName');

  await paymentPlugin.handlePendingReply(ctx, pending, 'Bank Central Asia');
  pending = sessions.get(ctx.senderId);
  assert.equal(pending.step, 'accountNumber');
  assert.equal(pending.bankName, 'Bank Central Asia');

  await paymentPlugin.handlePendingReply(ctx, pending, '1234567890');
  pending = sessions.get(ctx.senderId);
  assert.equal(pending.step, 'accountName');

  await paymentPlugin.handlePendingReply(ctx, pending, 'Arifi Razzaq');
  assert.deepEqual(calls.addMethod, [{
    code: 'BANK',
    bankName: 'Bank Central Asia',
    accountNumber: '1234567890',
    accountName: 'Arifi Razzaq'
  }]);
  assert.equal(sessions.get(ctx.senderId, null), null);
});

test('price, service fee and discount configuration accept values as prompt replies', async () => {
  const { ctx, sessions, calls } = createContext();

  for (const [action, value, expected] of [
    ['price', '2500', { dailyRate: 2500 }],
    ['fee', '2.5', { serviceFeePercent: 2.5 }],
    ['discounts', '30:5,90:12,180:20', {
      discounts: [
        { minDays: 1, percent: 0 },
        { minDays: 30, percent: 5 },
        { minDays: 90, percent: 12 },
        { minDays: 180, percent: 20 }
      ]
    }]
  ]) {
    ctx.args = [action];
    await paymentPlugin.execute(ctx);
    const pending = sessions.get(ctx.senderId);
    assert.equal(pending.kind, 'setting');
    await paymentPlugin.handlePendingReply(ctx, pending, value);
    assert.deepEqual(calls.updateSettings.at(-1), expected);
    assert.equal(sessions.get(ctx.senderId, null), null);
  }
});

test('payment input sessions can be cancelled and use the configured prefix', async () => {
  const { ctx, sessions, messages } = createContext({ prefix: '!' });
  ctx.args = ['price'];
  await paymentPlugin.execute(ctx);
  assert.ok(messages.at(-1).text.includes('!setpayment cancel'));
  assert.ok(messages.at(-1).options.quickReplies.some(button => button.id === '!setpayment cancel'));

  ctx.args = ['cancel'];
  await paymentPlugin.execute(ctx);
  assert.equal(sessions.get(ctx.senderId, null), null);
  assert.ok(messages.at(-1).text.includes('Proses input dibatalkan.'));
});


test('removing a saved payment method and reviewing payment configuration retain highlight labels', async () => {
  const { ctx, settings, messages } = createContext();
  settings.methods.push({
    code: 'DANA', accountNumber: '081234567890', accountName: 'Owner', enabled: true
  });

  ctx.args = ['remove'];
  await paymentPlugin.execute(ctx);
  const removeRows = rowsOf(messages.at(-1));
  assert.ok(removeRows.some(row => row.id === '.setpayment remove-method DANA'));

  ctx.args = ['list'];
  await paymentPlugin.execute(ctx);
  const configRows = rowsOf(messages.at(-1));
  assert.ok(configRows.some(row => row.id === '.setpayment add'));
});
