import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeYouTubeUrl } from '../src/services/youtube-service.js';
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
