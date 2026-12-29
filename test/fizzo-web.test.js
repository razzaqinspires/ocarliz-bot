import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Fizzo Studio static page is present and exposes one-command input builder', async () => {
  const html = await readFile('src/web/public/fizzo.html', 'utf8');
  const js = await readFile('src/web/public/fizzo.js', 'utf8');
  const css = await readFile('src/web/public/fizzo.css', 'utf8');
  const server = await readFile('src/web/web-server.js', 'utf8');
  assert.match(html, /id="fizzo-form"/);
  assert.match(html, /Search keyword, Book ID or Fizzo share link/);
  assert.match(html, /Chapter ID List/);
  assert.match(html, /CTA Copy/);
  assert.match(css, /fizzo-card-shell\.svg/);
  assert.match(js, /kind: 'search'/);
  assert.match(js, /--list/);
  assert.match(js, /--limit/);
  assert.match(js, /fizzo\.org/);
  assert.match(css, /\.workspace-grid/);
  assert.ok(server.includes("server.get('/fizzo'"));
});
