import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listProfileFonts,
  normalizeProfileFont,
  listProfileSkins,
  renderLoadoutCard,
  getLoadoutPageState,
  shouldShowLoadoutNextArrow,
  formatType2IdentityText,
  getType2IdentityBarLayout,
  getType2MetricTextLayout,
  getType2SummaryTextLayout,
  getPlayerIdentityTextLayout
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

test('Type 2 Player Identity values use three non-overlapping aligned text lanes', () => {
  const layout = getPlayerIdentityTextLayout({ x: 1552, y: 864, width: 904, height: 168 });
  assert.equal(layout.lanes.length, 3);
  assert.ok(layout.title.x > 1552 && layout.title.x < 2456);
  for (const lane of layout.lanes) {
    assert.ok(lane.width > 0);
    assert.ok(lane.x >= 1552);
    assert.ok(lane.x + lane.width <= 2456.01);
    assert.ok(lane.labelY > 864 && lane.labelY < 1032);
    assert.ok(lane.valueY > lane.labelY && lane.valueY < 1032);
  }
  assert.ok(layout.lanes[0].x + layout.lanes[0].width <= layout.lanes[1].x + 0.01);
  assert.ok(layout.lanes[1].x + layout.lanes[1].width <= layout.lanes[2].x + 0.01);
});


test('Type 2 identity bar is a single centered line and strips WhatsApp JID suffix', () => {
  assert.equal(
    formatType2IdentityText({
      name: 'Arifi Razzaq',
      premiumStatus: 'free',
      jid: '6283193905842@s.whatsapp.net'
    }),
    'Arifi Razzaq  |  FREE  |  6283193905842'
  );
  assert.equal(
    formatType2IdentityText({
      name: 'Ebot',
      premiumStatus: 'free',
      jid: '123456789@lid'
    }),
    'Ebot  |  FREE  |  123456789@lid'
  );
  const layout = getType2IdentityBarLayout({ x: 800, y: 333, width: 1440, height: 88 });
  assert.equal(layout.x, 1520);
  assert.equal(layout.y, 377);
  assert.equal(layout.align, 'center');
  assert.equal(layout.maxWidth, 1368);
});

test('Type 2 level and XP metrics reserve a label line above their values', () => {
  const layout = getType2MetricTextLayout({ x: 1360, y: 488, width: 368, height: 112 });
  assert.equal(layout.x, 1492);
  assert.equal(layout.labelY, 519.36);
  assert.equal(layout.valueY, 563.04);
  assert.ok(layout.valueY > layout.labelY);
  assert.ok(layout.maxWidth > 0);
});

test('Type 2 secondary summary cards center title and single-line value', () => {
  const layout = getType2SummaryTextLayout({ x: 608, y: 880, width: 240, height: 128 });
  assert.equal(layout.centerX, 728);
  assert.equal(layout.titleY, 920.96);
  assert.equal(layout.valueY, 969.6);
  assert.ok(layout.maxWidth > 0);
});
