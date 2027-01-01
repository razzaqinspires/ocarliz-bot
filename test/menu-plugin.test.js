import test from 'node:test';
import assert from 'node:assert/strict';
import menuPlugin from '../src/plugins/system/menu.js';

test('menu shows one canonical entry per plugin and never expands menuCommands or aliases', async () => {
  const plugins = [
    { name: 'alpha', aliases: ['a', 'alpha-short'], category: 'USER', ownerOnly: false },
    { name: 'beta', aliases: ['b'], category: 'GAME', ownerOnly: false },
    { name: 'admin-tool', aliases: ['at'], category: 'GROUP', ownerOnly: false, adminOnly: true },
    { name: 'fizzo', aliases: ['fizzonovel'], menuCommands: ['detail', 'chapters'], category: 'SEARCH', ownerOnly: false }
  ];
  let sentText = '';
  let sentOptions = null;
  let bannerArgs = null;
  const ctx = {
    senderId: '6281000000000@s.whatsapp.net',
    senderName: 'Test Member',
    prefix: '.',
    isOwner: false,
    app: {
      config: { prefix: '.', botName: 'Ocarliz BOT', ownerName: 'Owner', timezone: 'Asia/Jakarta' },
      databases: {
        get(name) {
          if (name === 'owner-config') return { get: (key, fallback) => key === 'access-mode' ? { mode: 'public', ebotEnabled: true } : {} };
          if (name === 'users') return { get: () => ({ xp: 12, energy: 98, points: 3, warnings: 0 }) };
          if (name === 'economy') return { get: () => ({ coins: 12 }) };
          throw new Error('Unexpected database: ' + name);
        }
      },
      registry: { list: () => plugins },
      weather: { current: async () => ({ location: 'Medan', temperature: 30 }) },
      canvas: {
        async menuBanner(args) {
          bannerArgs = args;
          return Buffer.from('test-image');
        }
      }
    },
    async reply(text, options) { sentText = text; sentOptions = options; }
  };

  await menuPlugin.execute(ctx);

  assert.match(sentText, /\.alpha/);
  assert.match(sentText, /\.beta/);
  assert.match(sentText, /\.admin-tool  🛡️/);
  assert.match(sentText, /\.fizzo/);
  assert.doesNotMatch(sentText, /\.fizzo detail|\.fizzo chapters/);
  assert.match(sentText, /🛡️ Admin grup/);
  assert.doesNotMatch(sentText, /\.a\b|\.alpha-short|\.b\b/);
  assert.match(sentText, /4 perintah utama tersedia dalam 4 kategori/);
  assert.equal(bannerArgs.total, 4);
  assert.equal(bannerArgs.categoryCount, 4);
  assert.deepEqual(
    bannerArgs.menuGroups.flatMap(group => group.commands.map(command => command.command)).sort(),
    ['admin-tool', 'alpha', 'beta', 'fizzo']
  );

  const button = sentOptions.nativeButtons.find(item => item.name === 'single_select');
  assert.ok(button, 'Menu must expose its native command selector');
  const params = JSON.parse(button.buttonParamsJson);
  assert.equal(params.sections.length, 2);
  assert.deepEqual(params.sections.map(section => section.highlight_label), [
    'STORE · MEMBERSHIP · RPG',
    'PROGRAM TERPISAH DARI PREMIUM'
  ]);
  assert.ok(params.sections.every(section => section.highlight_label.trim().length > 0));
  const playerRows = params.sections[0].rows || [];
  const earningRows = params.sections[1].rows || [];
  const rows = [...playerRows, ...earningRows];
  assert.equal(playerRows.length, 3);
  assert.equal(earningRows.length, 2);
  assert.deepEqual(playerRows.map(row => row.id), ['.store', '.premium', '.rpg']);
  assert.deepEqual(earningRows.map(row => row.id), ['.affiliate', '.referral']);
  assert.deepEqual(playerRows.map(row => row.title), ['Store Game', 'Premium & Membership', 'RPG World']);
  assert.deepEqual(earningRows.map(row => row.title), ['Affiliate Marketing', 'Referral Murid Bot']);
  for (const row of rows) {
    assert.ok(row.id.startsWith('.'));
    assert.ok(row.title.length > 3);
    assert.ok(row.description.length > 12);
    assert.ok(row.header.length > 4);
  }
  assert.equal(sentOptions.footer, 'OCARLIZ BOT  •  COMMAND DIRECTORY');
  assert.deepEqual(sentOptions.urlButtons, [{ text: 'Katalog LUMÓRA', url: 'https://wa.me/c/6283193905842' }]);
});


test('SELF mode menu is reduced to onboarding commands and exposes the Murid Bot hub', async () => {
  const plugins = [
    { name: 'menu', category: 'SYSTEM' },
    { name: 'help', category: 'SYSTEM' },
    { name: 'muridbot', category: 'USER' },
    { name: 'daftarmuridbot', category: 'USER' },
    { name: 'affiliate', category: 'USER' },
    { name: 'referral', category: 'USER' },
    { name: 'profile', category: 'USER' },
    { name: 'nexoraig', category: 'USER' }
  ];
  let sentText = '';
  let sentOptions = null;
  const ctx = {
    senderId: '6281000000000@s.whatsapp.net',
    senderName: 'Test Member',
    prefix: '.',
    isOwner: false,
    user: { xp: 12, energy: 98, points: 3, warnings: 0 },
    app: {
      config: { prefix: '.', botName: 'Ocarliz BOT', ownerName: 'Owner', timezone: 'Asia/Jakarta' },
      startedAt: Date.now(),
      databases: {
        get(name) {
          if (name === 'owner-config') return { get: (key, fallback) => key === 'access-mode' ? { mode: 'self', ebotEnabled: false } : {} };
          if (name === 'users') return { get: () => ({ xp: 12, energy: 98, points: 3, warnings: 0 }) };
          if (name === 'economy') return { get: () => ({ coins: 12 }) };
          throw new Error('Unexpected database: ' + name);
        }
      },
      registry: { list: () => plugins },
      weather: { cache: null, async current() { return { location: 'Medan', temperature: 30 }; } },
      canvas: { async menuBanner() { return Buffer.from('test-image'); } }
    },
    async reply(text, options) { sentText = text; sentOptions = options; }
  };

  await menuPlugin.execute(ctx);

  assert.match(sentText, /\.muridbot/);
  assert.match(sentText, /\.affiliate/);
  assert.match(sentText, /\.referral/);
  assert.doesNotMatch(sentText, /\.profile|\.nexoraig/);
  const params = JSON.parse(sentOptions.nativeButtons[0].buttonParamsJson);
  assert.equal(params.title, 'Murid Bot Center');
  assert.deepEqual(params.sections[0].rows.map(row => row.id), [
    '.muridbot', '.daftarmuridbot', '.affiliate', '.referral'
  ]);
});
