import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Fizzo Studio presents the curated library, search filters, ID copy, and one-command builder', async () => {
  const html = await readFile('src/web/public/fizzo.html', 'utf8');
  const js = await readFile('src/web/public/fizzo.js', 'utf8');
  const css = await readFile('src/web/public/fizzo.css', 'utf8');
  const server = await readFile('src/web/web-server.js', 'utf8');
  const catalog = JSON.parse(await readFile('assets/fizzo/fizzo-curated-catalog.json', 'utf8'));

  assert.match(html, /id="library-grid"/);
  assert.match(html, /id="book-search"/);
  assert.match(html, /id="category-filter"/);
  assert.match(html, /id="fizzo-form"/);
  assert.match(html, /id="curated-mode"/);
  assert.match(html, /Keyword, Book ID or Fizzo share link/);
  assert.match(html, /Chapter ID List/);
  assert.match(html, /CTA Copy/);
  assert.match(html, /Public metadata, official reading/);
  assert.match(css, /fizzo-library-shell\.svg/);
  assert.match(css, /\.library-grid/);
  assert.match(css, /\.workspace-grid/);
  assert.match(js, /fizzo-curated-catalog\.json/);
  assert.match(js, /navigator\.clipboard/);
  assert.match(js, /Copy Book ID/);
  assert.match(js, /\.fizzo search /);
  assert.match(js, /\.fizzo catalog search /);
  assert.match(js, /--list/);
  assert.match(js, /--limit/);
  assert.equal(catalog.categories.length, 7);
  assert.equal(catalog.categories.reduce((sum, category) => sum + category.books.length, 0), 21);
  assert.ok(server.includes("server.get('/fizzo'"));
  assert.doesNotMatch(html + css + js, /Rin imup|RIN IMUP|by Arifi Razzaq|Remake by Arifi Razzaq/i);
});
