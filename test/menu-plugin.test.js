import test from 'node:test';
import assert from 'node:assert/strict';
import menuPlugin from '../src/plugins/system/menu.js';

test('menu displays canonical command names and both Murid Bot and website quick access actions', async () => {
  const plugins = [
    { name: 'alpha', aliases: ['a', 'alpha-short'], category: 'USER', ownerOnly: false },
    { name: 'beta', aliases: ['b'], category: 'GAME', ownerOnly: false },
    { name: 'admin-tool', aliases: ['at'], category: 'GROUP', ownerOnly: false, adminOnly: true }
  ];
  let sentText = '';
  let sentOptions = {};
  let bannerArgs = null;
  const ctx = {
    senderId: '6281000000000@s.whatsapp.net',
    senderName: 'Test Member',
    prefix: '.',
    commandUrl: 'https://preview.trycloudflare.com/access/token/commands/menu',
    isOwner: false,
    app: {
      config: { prefix: '.', botName: 'Ocarliz BOT', ownerName: 'Owner', timezone: 'Asia/Jakarta' },
      databases: {
        get(name) {
          if (name === 'owner-config') return { get(key) { return key === 'access-mode' ? { mode: 'public', ebotEnabled: false } : {}; } };
          if (name === 'economy') return { get: () => ({ coins: 12 }) };
          throw new Error('Unexpected database: ' + name);
        }
      },
      registry: { list: () => plugins },
      users: { getStatus: async () => ({ xp: 12, energy: 98, points: 3, warnings: 0 }) },
      rankForLevel: () => 'BRONZE',
      weather: { current: async () => ({ location: 'Medan', temperature: 30 }) },
      diagnostics: { snapshot: async () => ({ bot: { uptime: '1h' } }) },
      canvas: {
        async menuBanner(args) {
          bannerArgs = args;
          return Buffer.from('test-image');
        }
      }
    },
    async reply(text, options = {}) {
      sentText = text;
      sentOptions = options;
    }
  };

  await menuPlugin.execute(ctx);

  assert.match(sentText, /\.alpha/);
  assert.match(sentText, /\.beta/);
  assert.match(sentText, /\.admin-tool  🛡️/);
  assert.match(sentText, /🛡️ Admin grup/);
  assert.doesNotMatch(sentText, /\.a\b|\.alpha-short|\.b\b/);
  assert.match(sentText, /3 perintah utama tersedia dalam 3 kategori/);
  assert.equal(bannerArgs.total, 3);
  assert.equal(bannerArgs.categoryCount, 3);
  assert.deepEqual(
    bannerArgs.menuGroups.flatMap(group => group.commands.map(command => command.command)).sort(),
    ['admin-tool', 'alpha', 'beta']
  );

  assert.equal(sentOptions.urlButton.url, ctx.commandUrl);
  assert.equal(sentOptions.quickReplies.length, 1);
  assert.deepEqual(sentOptions.quickReplies[0], { text: 'Join Murid Bot', id: '.muridbot' });
  const list = sentOptions.nativeButtons.find(item => item.name === 'single_select');
  assert.ok(list, 'Player Center list remains available');
  assert.deepEqual(
    JSON.parse(list.buttonParamsJson).sections[0].rows.map(row => row.id),
    ['.store', '.upgrade', '.loadout']
  );
});

test('self-mode menu exposes only approved onboarding commands and matching quick access rows', async () => {
  const plugins = [
    { name: 'menu', category: 'SYSTEM', ownerOnly: false },
    { name: 'help', category: 'SYSTEM', ownerOnly: false },
    { name: 'muridbot', category: 'USER', ownerOnly: false },
    { name: 'daftarmuridbot', category: 'USER', ownerOnly: false },
    { name: 'affiliate', category: 'USER', ownerOnly: false },
    { name: 'referral', category: 'USER', ownerOnly: false },
    { name: 'profile', category: 'USER', ownerOnly: false }
  ];
  let sentText = '';
  let sentOptions = {};
  const ctx = {
    senderId: '6281000000000@s.whatsapp.net',
    senderName: 'Test Member',
    prefix: '.',
    commandUrl: 'https://preview.trycloudflare.com/access/token/commands/menu',
    isOwner: false,
    app: {
      config: { prefix: '.', botName: 'Ocarliz BOT', ownerName: 'Owner', timezone: 'Asia/Jakarta' },
      databases: {
        get(name) {
          if (name === 'owner-config') return {
            get(key) { return key === 'access-mode' ? { mode: 'self', ebotEnabled: true } : {}; }
          };
          if (name === 'economy') return { get: () => ({ coins: 0 }) };
          throw new Error('Unexpected database: ' + name);
        }
      },
      registry: { list: () => plugins },
      users: { getStatus: async () => ({ xp: 0, energy: 100, points: 0, warnings: 0 }) },
      rankForLevel: () => 'BRONZE',
      weather: { current: async () => ({ location: 'Medan', temperature: 30 }) },
      diagnostics: { snapshot: async () => ({ bot: { uptime: '1h' } }) },
      canvas: { async menuBanner() { return Buffer.from('test-image'); } }
    },
    async reply(text, options = {}) { sentText = text; sentOptions = options; }
  };

  await menuPlugin.execute(ctx);

  assert.match(sentText, /6 perintah utama tersedia/);
  assert.match(sentText, /\.menu/);
  assert.match(sentText, /\.help/);
  assert.match(sentText, /\.muridbot/);
  assert.match(sentText, /\.daftarmuridbot/);
  assert.match(sentText, /\.affiliate/);
  assert.match(sentText, /\.referral/);
  assert.doesNotMatch(sentText, /\.profile/);
  const list = JSON.parse(sentOptions.nativeButtons[0].buttonParamsJson);
  assert.equal(list.title, 'Murid Bot Center');
  assert.deepEqual(list.sections[0].rows.map(row => row.id), [
    '.muridbot',
    '.daftarmuridbot',
    '.affiliate',
    '.referral'
  ]);
  assert.equal(sentOptions.urlButton.url, ctx.commandUrl);
  assert.deepEqual(sentOptions.quickReplies[0], { text: 'Join Murid Bot', id: '.muridbot' });
});
