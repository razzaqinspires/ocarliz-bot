import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { loadImage } from '@napi-rs/canvas';
import { CanvasService } from '../src/services/canvas-service.js';

const variants = ['purple', 'red', 'green'];

test('menu banner uses the exact PNG asset when installed and never generates a substitute', async () => {
  const canvas = new CanvasService();
  const template = 'purple';
  const assetPath = new URL('../assets/menu/templates/ocarliz-menu-purple.png', import.meta.url);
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

test('menu banner accepts only the three latest owner-supplied random variants', async () => {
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

test('menu banner paints live command totals and category labels over the original template', async () => {
  const { readFile } = await import('node:fs/promises');
  const canvas = new CanvasService();
  const sourcePath = new URL('../assets/menu/templates/ocarliz-menu-purple.png', import.meta.url);
  const source = await readFile(sourcePath);
  const rendered = await canvas.menuBanner({
    template: 'purple',
    total: 80,
    categoryCount: 9,
    menuGroups: [
      { key: 'USER', label: 'AKUN & PROFIL', commands: Array(14).fill({ name: '.profile' }) },
      { key: 'SYSTEM', label: 'SISTEM & INFORMASI', commands: Array(12).fill({ name: '.status' }) },
      { key: 'GROUP', label: 'MANAJEMEN GRUP', commands: Array(10).fill({ name: '.group' }) },
      { key: 'SEARCH', label: 'SEARCH & DISCOVERY', commands: Array(9).fill({ name: '.gsearch' }) },
      { key: 'GAME', label: 'PERMAINAN', commands: Array(8).fill({ name: '.ttt' }) },
      { key: 'DOWNLOADER', label: 'DOWNLOADER', commands: Array(7).fill({ name: '.ytmp3' }) },
      { key: 'ACCESSIBILITY', label: 'AKSESIBILITAS', commands: Array(6).fill({ name: '.aichat' }) }
    ]
  });
  assert.ok(Buffer.isBuffer(rendered));
  assert.notDeepEqual(rendered, source, 'rendered menu should include live text, not a raw blank template');
  const decoded = await loadImage(rendered);
  assert.equal(decoded.width, 1536);
  assert.equal(decoded.height, 864);
});
