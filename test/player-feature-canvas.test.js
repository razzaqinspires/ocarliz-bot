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
