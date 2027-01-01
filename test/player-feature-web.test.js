import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('RPG and Menfess pages document the matching WhatsApp commands and routes', async () => {
  const [rpg, rpgCss, rpgJs, menfess, menfessCss, menfessJs, server] = await Promise.all([
    readFile('src/web/public/rpg.html', 'utf8'),
    readFile('src/web/public/rpg.css', 'utf8'),
    readFile('src/web/public/rpg.js', 'utf8'),
    readFile('src/web/public/menfess.html', 'utf8'),
    readFile('src/web/public/menfess.css', 'utf8'),
    readFile('src/web/public/menfess.js', 'utf8'),
    readFile('src/web/web-server.js', 'utf8')
  ]);
  for (const command of ['.rpg', '.profile', '.quest', '.loadout', '.leaderboard', '.store']) assert.ok(rpg.includes(command));
  for (const command of ['.menfess send', '.menfess reply', '.menfess inbox', '.menfess optout']) assert.ok(menfess.includes(command));
  assert.match(rpg, /placeholder/i);
  assert.match(menfess, /tidak disimpan dalam database sesi/i);
  assert.match(rpgCss, /\.grid/);
  assert.match(menfessCss, /\.privacy/);
  assert.match(rpgJs, /navigator\.clipboard/);
  assert.match(menfessJs, /navigator\.clipboard/);
  assert.ok(server.includes("server.get('/rpg'"));
  assert.ok(server.includes("server.get('/menfess'"));
});
