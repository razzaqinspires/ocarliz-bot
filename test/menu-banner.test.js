import test from 'node:test';
import assert from 'node:assert/strict';
import { loadImage } from '@napi-rs/canvas';
import { CanvasService } from '../src/services/canvas-service.js';

test('menu banner renders the enterprise template with live command inventory', async () => {
  const canvas = new CanvasService();
  const image = await canvas.menuBanner({
    name: 'Arifi Razzaq',
    owner: 'Arifi Razzaq',
    total: 31,
    categoryCount: 9,
    menuGroups: [
      { key: 'GAME', label: 'GAMES & SYSTEM', commands: Array(8).fill({ name: '.game' }) },
      { key: 'GROUP', label: 'GROUP MODERATION', commands: Array(7).fill({ name: '.group' }) },
      { key: 'SEARCH', label: 'SEARCH & DISCOVERY', commands: Array(6).fill({ name: '.search' }) },
      { key: 'USER', label: 'ACCOUNT & PROFILE', commands: Array(5).fill({ name: '.profile' }) },
      { key: 'SYSTEM', label: 'SYSTEM PROTOCOLS', commands: Array(4).fill({ name: '.status' }) },
      { key: 'DOWNLOADER', label: 'TOOLS & UTILITIES', commands: Array(3).fill({ name: '.ytmp3' }) },
      { key: 'OWNER', label: 'PREMIUM & OWNER', commands: Array(2).fill({ name: '.owner' }) }
    ],
    status: 'ONLINE'
  });

  assert.ok(Buffer.isBuffer(image));
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const decoded = await loadImage(image);
  assert.equal(decoded.width, 1536);
  assert.equal(decoded.height, 864);
});
