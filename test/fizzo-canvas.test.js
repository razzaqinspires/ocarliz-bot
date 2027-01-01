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

test('Fizzo curated library Canvas renders home, categories, and book list as 1600x900 PNGs', async () => {
  const canvas = new CanvasService();
  const cases = [
    { mode: 'home', title: 'FIZZO NOVEL LIBRARY', items: [{ title: 'Romansa', itemId: '6 BOOKS', iconIndex: 0 }] },
    { mode: 'categories', title: 'FIZZO NOVEL CATEGORIES', items: [{ title: 'Mafia & Aksi', itemId: '2 NOVELS', iconIndex: 4 }] },
    { mode: 'curated', title: 'Romansa, Pernikahan & CEO', items: [{ title: 'Terikat Obsesimu', itemId: '7715522812051455230', subtitle: 'Romansa' }] },
    { mode: 'search', title: 'romance CEO', hasNext: true, items: [{ title: 'Terikat Obsesimu', itemId: '7715522812051455230' }] }
  ];
  for (const payload of cases) {
    const image = await canvas.fizzoNovelListCard(payload);
    assert.ok(Buffer.isBuffer(image));
    assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(image.readUInt32BE(16), 1600);
    assert.equal(image.readUInt32BE(20), 900);
  }
});

test('Fizzo library SVG shell and category icon atlas match the renderer crop geometry', async () => {
  const shell = await readFile('assets/fizzo/fizzo-library-shell.svg', 'utf8');
  const icons = await readFile('assets/fizzo/fizzo-library-elements.svg', 'utf8');
  assert.match(shell, /width="1600" height="900"/);
  assert.match(icons, /width="896" height="128"/);
  assert.equal((icons.match(/<g transform=/g) || []).length, 7);
});

test('Fizzo user-facing Canvas labels do not render source or remake credits', async () => {
  const source = await readFile('src/services/canvas-service.js', 'utf8');
  const start = source.indexOf('async fizzoNovelCard');
  const end = source.indexOf('async menuBanner', start);
  const visibleRenderer = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(visibleRenderer, /Rin imup|RIN IMUP|by Arifi Razzaq|Remake by Arifi Razzaq/i);
});


test('Fizzo library coordinate map keeps heading, six rows and footer inside separate safe zones', async () => {
  const layout = JSON.parse(await readFile('assets/fizzo/fizzo-library-coordinates.json', 'utf8'));
  const shell = await readFile('assets/fizzo/fizzo-library-shell.svg', 'utf8');
  assert.deepEqual(layout.canvas, { width: 1600, height: 900 });
  assert.equal(layout.rows.count, 6);
  assert.ok(layout.header.headingBaseline > layout.header.top);
  assert.ok(layout.header.subtitleBaseline < layout.header.dividerY);
  assert.ok(layout.rows.top > layout.header.dividerY);
  assert.ok(layout.rows.top + (layout.rows.count - 1) * layout.rows.step + layout.rows.height < layout.footer.dividerY);
  assert.ok(layout.footer.hintBaseline < layout.footer.brandBaseline);
  assert.match(shell, /width="1600" height="900"/);
  assert.doesNotMatch(shell, /<text\b/i);
  assert.ok(layout.header.left + layout.header.titleMaxWidth < layout.header.pageRight - layout.header.pageMaxWidth);
});

test('Fizzo empty public-search state renders a real 1600x900 status card', async () => {
  const canvas = new CanvasService();
  const image = await canvas.fizzoNovelListCard({
    mode: 'search', title: 'romance fantasy',
    emptyTitle: 'SEARCH PROVIDERS UNAVAILABLE',
    emptyMessage: 'Public indexes did not return a usable response.',
    emptyHint: 'RETRY WITH BING RSS'
  });
  assert.ok(Buffer.isBuffer(image));
  assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(image.readUInt32BE(16), 1600);
  assert.equal(image.readUInt32BE(20), 900);
});
