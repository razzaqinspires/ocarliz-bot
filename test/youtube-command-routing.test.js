import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDownloaderArgs } from '../src/plugins/user/youtube.js';

test('.ytdl --v2 explicitly selects v2 and preserves URL', () => {
  const parsed = parseDownloaderArgs(['--v2', 'https://youtu.be/aqz-KE-bpKQ']);
  assert.equal(parsed.error, null);
  assert.equal(parsed.versionTag, 'v2');
  assert.equal(parsed.providerId, null);
  assert.equal(parsed.type, 'mp4');
  assert.equal(parsed.url, 'https://youtu.be/aqz-KE-bpKQ');
});

test('.ytdl supports audio settings and pinned provider id', () => {
  const parsed = parseDownloaderArgs([
    '--audio', '--quality', 'best', '--bitrate', '256k',
    '--provider', 'youtube-team-b', 'https://youtu.be/aqz-KE-bpKQ'
  ]);
  assert.equal(parsed.error, null);
  assert.equal(parsed.type, 'mp3');
  assert.equal(parsed.quality, 'best');
  assert.equal(parsed.bitrate, '256k');
  assert.equal(parsed.providerId, 'youtube-team-b');
});

test('.ytdl rejects conflicting selectors, invalid format, and unknown options', () => {
  assert.match(parseDownloaderArgs(['--v2', '--provider', 'youtube-team-b', 'https://youtu.be/aqz-KE-bpKQ']).error, /bukan keduanya/);
  assert.match(parseDownloaderArgs(['--unknown', 'https://youtu.be/aqz-KE-bpKQ']).error, /tidak dikenal/);
  assert.match(parseDownloaderArgs(['--format', 'avi', 'https://youtu.be/aqz-KE-bpKQ']).error, /Format harus/);
});

test('.ytmp3 and .ytmp4 keep forced formats', () => {
  assert.equal(parseDownloaderArgs(['https://youtu.be/aqz-KE-bpKQ'], 'mp3').type, 'mp3');
  assert.equal(parseDownloaderArgs(['https://youtu.be/aqz-KE-bpKQ'], 'mp4').type, 'mp4');
  assert.match(parseDownloaderArgs(['--video', 'https://youtu.be/aqz-KE-bpKQ'], 'mp3').error, /tidak dapat digabung/);
});
