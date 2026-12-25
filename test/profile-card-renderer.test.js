import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listProfileFonts,
  normalizeProfileFont,
  listProfileSkins,
  renderLoadoutCard,
  getLoadoutPageState,
  shouldShowLoadoutNextArrow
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
  assert.equal(buffer.readUInt32BE(16), 2688);
  assert.equal(buffer.readUInt32BE(20), 1512);
});

test('loadout next arrow is hidden until the user owns more than five skins', () => {
  assert.equal(shouldShowLoadoutNextArrow(0), false);
  assert.equal(shouldShowLoadoutNextArrow(3), false);
  assert.equal(shouldShowLoadoutNextArrow(5), false);
  assert.equal(shouldShowLoadoutNextArrow(6), true);
  assert.equal(shouldShowLoadoutNextArrow(12), true);
  assert.equal(shouldShowLoadoutNextArrow(6, 1), false);
});

test('loadout page state exposes previous/next only when the page exists', () => {
  assert.deepEqual(getLoadoutPageState(3, 0), {
    page: 0, pageCount: 1, startIndex: 0, endIndex: 3,
    hasPrevious: false, hasNext: false
  });
  assert.deepEqual(getLoadoutPageState(12, 0), {
    page: 0, pageCount: 3, startIndex: 0, endIndex: 5,
    hasPrevious: false, hasNext: true
  });
  assert.deepEqual(getLoadoutPageState(12, 1), {
    page: 1, pageCount: 3, startIndex: 5, endIndex: 10,
    hasPrevious: true, hasNext: true
  });
  assert.deepEqual(getLoadoutPageState(12, 2), {
    page: 2, pageCount: 3, startIndex: 10, endIndex: 12,
    hasPrevious: true, hasNext: false
  });
  assert.equal(getLoadoutPageState(12, 99).page, 2);
});

test('loadout renderer overlays live profile data on the selected skin template', async () => {
  const skins = await listProfileSkins(1);
  const active = skins[0];
  assert.ok(active, 'Type 1 skin assets should be installed');
  const item = {
    ...active,
    sku: 'T1-' + String(active.number).padStart(2, '0'),
    name: 'Cyberpunk Nexus',
    tier: 'STARTER',
    animated: false
  };
  const profile = {
    type: 1,
    name: 'Test Player',
    jid: '628123456789@s.whatsapp.net',
    avatarUrl: null,
    fontFamily: 'lato',
    level: 1,
    rank: 'BRONZE',
    role: 'Newcomer',
    totalXp: 18,
    currentXp: 18,
    requiredXp: 100,
    progress: 18,
    energy: 39.34,
    coins: 0,
    points: 0,
    commandHits: 121,
    messages: 0,
    closeness: 0,
    relationship: 1,
    mood: 'supportive',
    premiumStatus: 'FREE',
    premiumRemaining: '—',
    premiumExpiry: '—',
    warnings: 0,
    warningLimit: 5
  };
  const buffer = await renderLoadoutCard({
    user: { profileFont: 'lato' },
    items: [item],
    active: item,
    profile
  });
  assert.ok(Buffer.isBuffer(buffer));
  assert.equal(buffer.toString('hex', 0, 8), '89504e470d0a1a0a');
  assert.equal(buffer.readUInt32BE(16), 2688);
  assert.equal(buffer.readUInt32BE(20), 1512);
});
