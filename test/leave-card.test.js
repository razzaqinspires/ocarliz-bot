import test from 'node:test';
import assert from 'node:assert/strict';
import { CanvasService } from '../src/services/canvas-service.js';

test('leave card renders a standalone 16:9 PNG from the dedicated farewell asset', async () => {
  const service = new CanvasService();
  const image = await service.leave({
    name: 'ke vsoft',
    group: 'Ocha Lidya AI • Nexora Lab',
    jid: '6285878003200@s.whatsapp.net',
    level: 1,
    rank: 'BRONZE',
    xp: 0,
    totalMessages: 0,
    points: 0
  });

  assert.ok(Buffer.isBuffer(image));
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16), 1280);
  assert.equal(image.readUInt32BE(20), 720);
  assert.ok(image.length > 10_000);
});
