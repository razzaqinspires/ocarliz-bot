import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CanvasService } from '../src/services/canvas-service.js';

test('Fizzo landscape command card renders a 1600x900 PNG from SVG artwork', async () => {
  const canvas = new CanvasService();
  const image = await canvas.fizzoNovelCard({
    mode: 'detail', title: 'Novel Test', author: 'Penulis', category: 'Fantasi',
    chapterCount: 23, bookId: '7334240270306753786',
    synopsis: 'Sinopsis publik untuk menguji render landscape card.'
  });
  assert.ok(Buffer.isBuffer(image));
  assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(image.readUInt32BE(16), 1600);
  assert.equal(image.readUInt32BE(20), 900);
});

test('Fizzo SVG shell and elemental icon atlas define landscape assets', async () => {
  const shell = await readFile('assets/fizzo/fizzo-card-shell.svg', 'utf8');
  const icons = await readFile('assets/fizzo/fizzo-elements.svg', 'utf8');
  assert.match(shell, /width="1600" height="900"/);
  assert.match(shell, /FIZZO NOVEL/);
  assert.match(icons, /width="640" height="128"/);
  assert.equal((icons.match(/<g transform=/g) || []).length, 5);
});

 
test('Fizzo List Canvas renders a 1600x900 PNG using the dedicated SVG list shell', async () => {
  const canvas = new CanvasService();
  const image = await canvas.fizzoNovelListCard({
    mode: 'list', title: 'Novel Uji', bookId: '7334240270306753786', page: 1, pageCount: 2,
    items: [{ no: 1, title: 'Bab Satu', itemId: 'chapter-1' }, { no: 2, title: 'Bab Dua', itemId: 'chapter-2' }]
  });
  assert.ok(Buffer.isBuffer(image));
  assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(image.readUInt32BE(16), 1600);
  assert.equal(image.readUInt32BE(20), 900);
});

test('Fizzo List SVG shell contains six chapter rows and copy icon artwork', async () => {
  const shell = await readFile('assets/fizzo/fizzo-list-shell.svg', 'utf8');
  assert.match(shell, /width="1600" height="900"/);
  assert.equal((shell.match(/<rect x="608" y="/g) || []).length, 6);
  assert.match(shell, /id="copy"/);
  assert.match(shell, /stroke="url\(#gold\)"/);
});


test('Fizzo List Canvas labels the selected chapter action center', async () => {
  const canvas = new CanvasService();
  const image = await canvas.fizzoNovelListCard({
    mode: 'action', title: 'Novel Fizzo', bookId: '7334240270306753786',
    items: [{ no: 7, title: 'Bab Tujuh', itemId: '7334243451098280698' }]
  });
  assert.ok(Buffer.isBuffer(image));
  assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(image.readUInt32BE(16), 1600);
  assert.equal(image.readUInt32BE(20), 900);
});
