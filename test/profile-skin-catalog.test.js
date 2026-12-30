import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { listProfileSkins } from '../src/services/profile-card-renderer.js';

const root = path.resolve('assets/profile');

test('profile Store catalogue reflects the physical installed asset count for all five types', async () => {
  const expected = { 1: 23, 2: 23, 3: 26, 4: 1, 5: 1 };
  const counts = {};
  for (const [type, count] of Object.entries(expected)) {
    const items = await listProfileSkins(Number(type));
    counts[type] = items.length;
    assert.equal(items.length, count, 'Type ' + type + ' physical asset count');
    assert.equal(new Set(items.map(item => item.file)).size, count, 'Type ' + type + ' files are unique');
    assert.ok(items.every(item => item.path.startsWith(root + path.sep)));
    assert.ok(items.every(item => item.type === Number(type)));
  }
  assert.equal(Object.values(counts).reduce((sum, count) => sum + count, 0), 74);
});

test('Type 2 catalog manifests point to existing physical PNG files', async () => {
  const actualFiles = new Set(await readdir(path.join(root, 'type2')));
  for (const name of ['catalog_type2.json', 'catalog_type2_qhd.json']) {
    const manifest = JSON.parse(await readFile(path.join(root, 'type2', name), 'utf8'));
    assert.equal(manifest.count, 23);
    assert.equal(manifest.skins.length, 23);
    for (const skin of manifest.skins) {
      assert.ok(actualFiles.has(skin.file), name + ' missing file for ' + skin.name + ': ' + skin.file);
      assert.ok(!skin.file.includes('_QHD.png'), 'manifest file should match the canonical filename');
    }
  }
});

test('Type 4 and Type 5 prototype manifests accurately declare their single GIF asset', async () => {
  for (const type of [4, 5]) {
    const dir = path.join(root, 'type' + type, 'skins');
    const manifest = JSON.parse(await readFile(path.join(root, 'type' + type, 'catalog_type' + type + '.json'), 'utf8'));
    const gifs = (await readdir(dir)).filter(file => file.endsWith('.gif'));
    const resolved = await listProfileSkins(type);
    assert.equal(manifest.prototype, true);
    assert.equal(manifest.count, 1);
    assert.equal(manifest.skins.length, 1);
    assert.deepEqual(gifs, [manifest.skins[0].file]);
    assert.equal(manifest.skins[0].sku, 'T' + type + '-01');
    assert.equal(manifest.skins[0].id, resolved[0].id);
  }
});
