import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Group Tools public guide documents membership, mentions and private DM delivery', async () => {
  const html = await readFile('src/web/public/group-tools.html', 'utf8');
  const css = await readFile('src/web/public/group-tools.css', 'utf8');
  const js = await readFile('src/web/public/group-tools.js', 'utf8');
  const server = await readFile('src/web/web-server.js', 'utf8');
  for (const command of ['.add', '.kick', '.promote', '.demote', '.revoke', '.tagall', '.tagallv2', '.tagallv3']) {
    assert.ok(html.includes(command), command);
  }
  assert.match(html, /Pilih penerima saja di grup/i);
  assert.match(html, /session_id/i);
  assert.match(html, /DM bot/i);
  assert.match(html, /WhatsApp tidak menyediakan cara agar satu pesan di grup/i);
  assert.match(css, /\.cards/);
  assert.match(js, /navigator\.clipboard/);
  assert.ok(server.includes("server.get('/group-tools'"));
});
