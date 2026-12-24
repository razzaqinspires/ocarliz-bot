import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listProfileFonts,
  normalizeProfileFont,
  listProfileSkins,
  renderLoadoutCard
} from '../src/services/profile-card-renderer.js';

test('profile font catalog exposes only supported font families', () => {
  assert.deepEqual(listProfileFonts().map(font => font.id), ['inter', 'lato', 'dejavu']);
  assert.equal(normalizeProfileFont('Inter'), 'inter');
  assert.equal(normalizeProfileFont('Lato'), 'lato');
  assert.equal(normalizeProfileFont('DejaVu Sans'), 'dejavu');
  assert.throws(() => normalizeProfileFont('Comic Sans'), /Font tidak dikenal/);
});

test('loadout renderer creates a landscape PNG preview from an installed owned skin', async () => {
  const skins = await listProfileSkins(2);
  const active = skins.find(item => item.id.includes('frostborne')) || skins[0];
  assert.ok(active, 'Type 2 starter skin should be installed');
  const item = {
    ...active,
    sku: 'T2-' + String(active.number).padStart(2, '0'),
    name: active.id.replace(/^\d+_/, '').replace(/[_-]+/g, ' '),
    tier: 'STARTER',
    animated: false
  };
  const buffer = await renderLoadoutCard({
    user: { profileFont: 'lato' },
    items: [item],
    active: item
  });
  assert.ok(Buffer.isBuffer(buffer));
  assert.equal(buffer.toString('hex', 0, 8), '89504e470d0a1a0a');
  assert.equal(buffer.readUInt32BE(16), 1600);
  assert.equal(buffer.readUInt32BE(20), 900);
});
