import test from 'node:test';
import assert from 'node:assert/strict';
import inventoryPlugin from '../src/plugins/user/inventory.js';
import characterPlugin from '../src/plugins/user/character.js';
import achievementPlugin from '../src/plugins/user/achievement.js';

function makeContext({ args = [], inventory = null } = {}) {
  const replies = [];
  const player = inventory || {
    items: [{ id: 'itm_001', name: 'Aurora Crystal', rarity: 'uncommon', quantity: 1, equipment: { equipable: true, slot: 'core', passive: { description: '+6% XP', sideEffectDescription: '-5% Coins' }, ability: { cooldownSeconds: 3600, description: '+12% XP', sideEffectDescription: '-8% coins' } } }],
    equipped: { weapon: null, armor: null, accessory: null, core: null, relic: null },
    equippedCount: 0, totalItems: 1, uniqueItems: 1,
    activeEffects: [], slotCooldowns: {}, modifiers: { xpPct: 0, coinsPct: 0, pointsPct: 0, sources: [] }
  };
  const ctx = {
    args, senderId: 'player-1@s.whatsapp.net', senderName: 'Tester', commandUrl: 'https://ocarliz-ai.vercel.app/commands/inventory',
    app: {
      inventory: {
        async getInventory() { return structuredClone(player); },
        async equip(userId, itemId) { ctx.equipped = { userId, itemId }; return { changed: true, item: player.items[0], slot: 'core' }; },
        async unequip(userId, slot) { ctx.unequipped = { userId, slot }; return { item: player.items[0], slot }; },
        async activate(userId, itemId) { ctx.activated = { userId, itemId }; return { item: player.items[0], effect: { name: 'Test Ability', expiresAt: Date.now() + 600000, description: '+12% XP', sideEffectDescription: '-8% Coins' }, cooldownUntil: Date.now() + 3600000, consumed: false }; },
        getCharacterState() { return { ...structuredClone(player), stats: { power: 12, defense: 11, vitality: 105, luck: 7 } }; }
      },
      featureCanvas: {
        async inventoryCard() { return Buffer.from('inventory-png'); },
        async characterCard() { return Buffer.from('character-png'); }
      },
      databases: { get() { return { get() { return { xp: 100 }; } }; } },
      questEngine: { async getOverview() { return { achievements: [{ title: 'First Steps', rarity: 'COMMON', description: 'Complete a command.' }], achievementProgress: [{ title: 'Collector', rarity: 'RARE', progress: 1, goal: 5, unlocked: false }] }; } },
      logger: { warn() {} }
    },
    async reply(text, options) { replies.push({ text, options }); }
  };
  ctx.replies = replies;
  return ctx;
}

test('.inventory exposes the required player navigation, one Set Equipped quick reply, and one website CTA', async () => {
  const ctx = makeContext();
  await inventoryPlugin.execute(ctx);
  const options = ctx.replies[0].options;
  const list = JSON.parse(options.nativeButtons[0].buttonParamsJson);
  const rows = list.sections.flatMap(section => section.rows);
  const ids = rows.map(row => row.id);
  for (const id of ['.achievement', '.loadout', '.profile', '.leaderboard', '.character']) assert.ok(ids.includes(id));
  assert.equal(options.quickReplies.length, 1);
  assert.equal(options.quickReplies[0].text, 'Set Equipped');
  assert.equal(options.quickReplies[0].id, '.inventory equip');
  assert.equal(options.urlButtons.length, 1);
  assert.equal(options.urlButtons[0].url, ctx.commandUrl);
  assert.ok(options.image);
});

test('.inventory equip item selection calls the persistent equipment service', async () => {
  const ctx = makeContext({ args: ['equip', 'itm_001'] });
  await inventoryPlugin.execute(ctx);
  assert.deepEqual(ctx.equipped, { userId: ctx.senderId, itemId: 'itm_001' });
  assert.match(ctx.replies[0].text, /INVENTORY/);
});

test('.character renders user-specific gear data and labels the model placeholder', async () => {
  const ctx = makeContext();
  await characterPlugin.execute(ctx);
  assert.ok(ctx.replies[0].options.image);
  assert.match(ctx.replies[0].text, /MODEL STATUS: PLACEHOLDER/);
  assert.match(ctx.replies[0].text, /Aurora Crystal|CORE/);
});

test('.achievement links to the existing Quest Engine without creating a duplicate ledger', async () => {
  const ctx = makeContext();
  await achievementPlugin.execute(ctx);
  assert.match(ctx.replies[0].text, /Achievement Archive/);
  const list = JSON.parse(ctx.replies[0].options.nativeButtons[0].buttonParamsJson);
  assert.ok(list.sections.flatMap(section => section.rows).some(row => row.id === '.quest'));
});
