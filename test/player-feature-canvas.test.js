import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayerFeatureCanvas } from '../src/services/player-feature-canvas.js';

test('RPG and Menfess render landscape PNG cards', async () => {
  const canvas = new PlayerFeatureCanvas();
  const images = [
    await canvas.rpgCard({ playerName: 'Player', level: 3, rank: 'BRONZE', xp: 120 }),
    await canvas.menfessCard({ title: 'MENFESS', subtitle: 'Private session' })
  ];
  for (const image of images) {
    assert.ok(Buffer.isBuffer(image));
    assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(image.readUInt32BE(16), 1600);
    assert.equal(image.readUInt32BE(20), 900);
  }
});


test('inventory and character cards render Full-HD landscape PNGs with placeholder data', async () => {
  const canvas = new PlayerFeatureCanvas();
  const inventory = await canvas.inventoryCard({
    playerName: 'Tester', totalItems: 2, equippedCount: 1,
    equipped: { weapon: { name: 'Test Blade' }, armor: null, accessory: null, core: null, relic: null },
    items: [], modifiers: { xpPct: 12, coinsPct: -8, pointsPct: 2 }, activeEffects: []
  });
  const character = await canvas.characterCard({
    playerName: 'Tester', level: 4, rank: 'BRONZE', xp: 123,
    stats: { power: 14, defense: 12, vitality: 108, luck: 7 },
    equipped: { weapon: { name: 'Test Blade' }, armor: null, accessory: null, core: null, relic: null },
    modifiers: { xpPct: 12, coinsPct: -8, pointsPct: 2 }
  });
  assert.equal(inventory.readUInt32BE(16), 1600);
  assert.equal(inventory.readUInt32BE(20), 900);
  assert.equal(character.readUInt32BE(16), 1600);
  assert.equal(character.readUInt32BE(20), 900);
});
