import test from 'node:test';
import assert from 'node:assert/strict';
import menuPlugin from '../src/plugins/system/menu.js';

test('menu displays canonical command names but never displays executable aliases', async () => {
  const plugins = [
    { name: 'alpha', aliases: ['a', 'alpha-short'], category: 'USER', ownerOnly: false },
    { name: 'beta', aliases: ['b'], category: 'GAME', ownerOnly: false },
    { name: 'admin-tool', aliases: ['at'], category: 'GROUP', ownerOnly: false, adminOnly: true }
  ];
  let sentText = '';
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
          if (name === 'owner-config') return { get: () => ({}) };
          if (name === 'users') return {
            get: () => ({ xp: 12, energy: 98, points: 3, warnings: 0 })
          };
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
    async reply(text) { sentText = text; }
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
});
