import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeYouTubeUrl } from '../src/services/youtube-service.js';
import { buildSearchArgs, normalizeSearchItem, parseProgressLine } from '../src/services/youtube-toolkit/index.js';
test('YouTube URL normalization supports watch, short, shorts, embed and raw IDs',()=>{
 assert.equal(normalizeYouTubeUrl('aqz-KE-bpKQ'),'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
 assert.equal(normalizeYouTubeUrl('https://youtu.be/aqz-KE-bpKQ?t=10'),'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
 assert.equal(normalizeYouTubeUrl('https://youtube.com/shorts/aqz-KE-bpKQ'),'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
 assert.equal(normalizeYouTubeUrl('https://youtube.com/embed/aqz-KE-bpKQ'),'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
});
test('Rejects non-YouTube hosts, malformed IDs and unsafe protocols',()=>{
 assert.throws(()=>normalizeYouTubeUrl('https://example.com/watch?v=aqz-KE-bpKQ'));
 assert.throws(()=>normalizeYouTubeUrl('javascript:alert(1)'));
 assert.throws(()=>normalizeYouTubeUrl('https://youtube.com/watch?v=short'));
});

test('yt-dlp search uses flat-playlist, correct pagination, and places options before the search target', () => {
  const args = buildSearchArgs('lofi focus session', { limit: 5, page: 2 });
  const targetIndex = args.findIndex(value => value.startsWith('ytsearch'));
  assert.equal(args[targetIndex], 'ytsearch11:lofi focus session');
  assert.ok(args.indexOf('--flat-playlist') >= 0);
  assert.ok(args.indexOf('--playlist-start') < targetIndex);
  assert.ok(args.indexOf('--playlist-end') < targetIndex);
  assert.equal(args[args.indexOf('--playlist-start') + 1], '6');
  assert.equal(args[args.indexOf('--playlist-end') + 1], '11');
  assert.equal(args.includes('lofi focus session'), false, 'query must remain part of a single ytsearch target');
});

test('yt-dlp defaults to a supported Node JavaScript runtime and EJS remote components', () => {
  const args = buildSearchArgs('javascript challenge test');
  assert.ok(args.includes('--js-runtimes'));
  assert.equal(args[args.indexOf('--js-runtimes') + 1], 'node:' + process.execPath);
  assert.ok(args.includes('--remote-components'));
  assert.equal(args[args.indexOf('--remote-components') + 1], 'ejs:github');
});

test('YouTube search normalizer produces fields expected by the WhatsApp result cards', () => {
  const item = normalizeSearchItem({
    id: 'aqz-KE-bpKQ',
    title: 'Sample video',
    channel: 'Sample channel',
    duration: 125,
    view_count: 12000,
    like_count: 350,
    upload_date: '20261219',
    thumbnails: [
      { url: 'https://img.example/low.jpg', width: 120, height: 90 },
      { url: 'https://img.example/high.jpg', width: 1280, height: 720 }
    ]
  });
  assert.equal(item.url, 'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
  assert.equal(item.durationSec, 125);
  assert.equal(item.views, 12000);
  assert.equal(item.likes, 350);
  assert.match(item.thumbnail, /high\.jpg/);
});

test('YouTube download progress parser accepts yt-dlp progress output', () => {
  const progress = parseProgressLine('[download]  45.2% of ~ 12.34MiB at 2.50MiB/s ETA 00:03');
  assert.equal(progress.percent, 45.2);
  assert.equal(progress.totalSize, '12.34MiB');
  assert.equal(progress.speed, '2.50MiB/s');
  assert.equal(progress.eta, '00:03');
});
