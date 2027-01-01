import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CanvasService } from '../src/services/canvas-service.js';

test('Group operations renderer produces a 1600x900 PNG using SVG materials', async () => {
  const canvas = new CanvasService();
  const image = await canvas.groupCommandCard({
    mode: 'success',
    title: 'MEMBER PROMOTED',
    groupName: 'OCARLIZ Test Group',
    memberCount: 32,
    detail: 'PROMOTE · 1/1 SUCCESS'
  });
  assert.ok(Buffer.isBuffer(image));
  assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(image.readUInt32BE(16), 1600);
  assert.equal(image.readUInt32BE(20), 900);
});

test('Group operations assets include the landscape shell and six moderation icons', async () => {
  const shell = await readFile('assets/group-tools/group-tools-shell.svg', 'utf8');
  const icons = await readFile('assets/group-tools/group-tools-elements.svg', 'utf8');
  assert.match(shell, /width="1600" height="900"/);
  assert.match(icons, /width="720" height="128"/);
  assert.equal((icons.match(/<g transform=/g) || []).length, 6);
});
