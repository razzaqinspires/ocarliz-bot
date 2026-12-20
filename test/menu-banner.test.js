import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { loadImage } from '@napi-rs/canvas';
import { CanvasService } from '../src/services/canvas-service.js';

const variants = ['purple', 'red', 'green', 'cyan'];

test('menu banner uses the exact PNG asset when installed and never generates a substitute', async () => {
  const canvas = new CanvasService();
  const template = 'purple';
  const assetPath = new URL('../../assets/menu/templates/ocarliz-menu-purple.png', import.meta.url);
  const image = await canvas.menuBanner({ template });

  if (!existsSync(assetPath)) {
    assert.equal(image, null, 'missing original asset must not be replaced by a generated banner');
    return;
  }

  assert.ok(Buffer.isBuffer(image));
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const decoded = await loadImage(image);
  assert.equal(decoded.width, 1536);
  assert.equal(decoded.height, 864);
});

test('menu banner accepts only the four owner-supplied random variants', async () => {
  const canvas = new CanvasService();
  for (const template of variants) {
    const image = await canvas.menuBanner({ template });
    if (image !== null) {
      assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      const decoded = await loadImage(image);
      assert.equal(decoded.width, 1536);
      assert.equal(decoded.height, 864);
    }
  }
  await assert.rejects(() => canvas.menuBanner({ template: 'generated-layout' }), /Unknown official menu template/);
});
