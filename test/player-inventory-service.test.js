import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayerInventoryService } from '../src/services/player-inventory-service.js';

function createDatabase() {
  const data = new Map();
  return {
    get(key, fallback = null) { return data.has(key) ? structuredClone(data.get(key)) : fallback; },
    async set(key, value) { data.set(key, structuredClone(value)); },
    raw(key) { return data.get(key); }
  };
}

function makeService(nowRef) {
  const database = createDatabase();
  const service = new PlayerInventoryService({
    databases: { get(name) { assert.equal(name, 'player-inventory'); return database; } },
    now: () => nowRef.value
  });
  return { service, database };
}

test('drop grants are persisted and idempotent by claim event ID', async () => {
  const nowRef = { value: 1000 };
  const { service, database } = makeService(nowRef);
  const first = await service.grantDrop({ userId: 'player-1', itemId: 'itm_001', eventId: 'drop-event-1' });
  const duplicate = await service.grantDrop({ userId: 'player-1', itemId: 'itm_001', eventId: 'drop-event-1' });
  assert.equal(first.duplicate, false);
  assert.equal(first.quantity, 1);
  assert.equal(duplicate.duplicate, true);
  assert.equal(database.raw('player-1').items.itm_001.quantity, 1);
});

test('equipped passive buffs and downside penalties change reward modifiers', async () => {
  const nowRef = { value: 1000 };
  const { service } = makeService(nowRef);
  await service.grantDrop({ userId: 'player-2', itemId: 'itm_001', eventId: 'drop-event-2' });
  const item = service.getCatalogItem('itm_001');
  await service.equip('player-2', item.id);
  const modifiers = service.getRewardModifiers('player-2');
  assert.ok(modifiers.xpPct !== 0 || modifiers.coinsPct !== 0 || modifiers.pointsPct !== 0);
  assert.ok(modifiers.sources.some(source => source.label === 'PASSIVE'));
  assert.ok(Object.values(item.equipment.passive.sideEffects).some(value => Number(value) < 0));
});

test('slot changes are cooldown-protected and character attributes reflect equipped gear', async () => {
  const nowRef = { value: 1000 };
  const { service } = makeService(nowRef);
  await service.grantDrop({ userId: 'player-3', itemId: 'itm_001', eventId: 'drop-event-3' });
  await service.equip('player-3', 'itm_001');
  await assert.rejects(() => service.unequip('player-3', 'core'), /cooldown/i);
  const character = service.getCharacterState('player-3');
  assert.ok(character.stats.power > 10 || character.stats.defense > 10 || character.stats.vitality > 100 || character.stats.luck > 5);
  nowRef.value += 60000;
  const removed = await service.unequip('player-3', 'core');
  assert.equal(removed.item.id, 'itm_001');
});

test('consumable ability consumes one stack and persists active effects and cooldown', async () => {
  const nowRef = { value: 1000 };
  const { service } = makeService(nowRef);
  await service.grantDrop({ userId: 'player-4', itemId: 'itm_021', eventId: 'drop-event-4' });
  const result = await service.activate('player-4', 'itm_021');
  assert.equal(result.consumed, true);
  assert.ok(result.effect.expiresAt > nowRef.value);
  assert.equal(service.getInventory('player-4').totalItems, 0);
  assert.ok(service.getRewardModifiers('player-4').activeCount > 0);
  await assert.rejects(() => service.activate('player-4', 'itm_021'), /cooldown/i);
});
