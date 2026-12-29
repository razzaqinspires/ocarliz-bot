import test from 'node:test';
import assert from 'node:assert/strict';
import { UserService } from '../src/services/user-service.js';

test('UserService carries a legacy LID profile forward to its PN identity', async () => {
  const records = new Map([
    ['123456789012345@lid', {
      id: '123456789012345@lid',
      name: 'Owner',
      xp: 875,
      level: 4,
      coins: 125,
      energy: 72.5,
      commandHits: { menu: 12 }
    }]
  ]);
  const usersDb = {
    get(key) { return records.get(key) || null; },
    async set(key, value) { records.set(key, structuredClone(value)); }
  };
  const service = new UserService({ get(name) {
    assert.equal(name, 'users');
    return usersDb;
  } }, null, {});

  const user = await service.ensure(
    '6281234567890@s.whatsapp.net',
    'Owner',
    ['123456789012345@lid']
  );

  assert.equal(user.id, '6281234567890@s.whatsapp.net');
  assert.equal(user.xp, 875);
  assert.equal(user.level, 4);
  assert.equal(user.coins, 125);
  assert.equal(user.energy, 72.5);
  assert.deepEqual(user.commandHits, { menu: 12 });
  assert.ok(records.has('123456789012345@lid'), 'legacy record is retained');
  assert.equal(records.get('6281234567890@s.whatsapp.net').xp, 875);
});
