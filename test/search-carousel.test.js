import test from 'node:test';
import assert from 'node:assert/strict';
import gsearch from '../src/plugins/user/gsearch.js';
import { googleSearch } from '../src/services/google-search.js';
import igsearch from '../src/plugins/user/igsearch.js';
import youtube from '../src/plugins/user/youtube.js';
import { YouTubeService } from '../src/services/youtube-service.js';
import { sendCarouselMessage, buildCarouselButton } from '../src/core/command-context.js';

function context({ args = [], command = '', carouselResult = null } = {}) {
  const calls = { carousel: null, replies: [], reactions: [] };
  const ctx = {
    args,
    serialized: { command, isGroup: false },
    plugin: { name: command },
    app: { logger: { warn() {} }, publicBaseUrl: 'https://ocarliz.example/access/test-token', config: { botName: 'OCARLIZ BOT' } },
    sock: { async sendMessage(...args) { calls.sent = args; return {}; } },
    publicUrl: 'https://ocarliz.example/access/test-token',
    chatId: '6281234567890@s.whatsapp.net',
    message: { key: { remoteJid: '6281234567890@s.whatsapp.net', id: 'TEST' } },
    async react(value) { calls.reactions.push(value); },
    async reply(value) { calls.replies.push(value); return value; },
    async carousel(payload) { calls.carousel = payload; return carouselResult || { status: 'OK' }; }
  };
  return { ctx, calls };
}

test('googleSearch is exported and gsearch sends results through the carousel interface', async () => {
  assert.equal(typeof googleSearch, 'function');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true, status: 200,
    headers: { get: () => 'text/html' },
    async text() {
      return '<div class="g"><a href="https://example.com/halo"><h3>Halo search result</h3></a></div></div>';
    }
  });
  try {
    const { ctx, calls } = context({ args: ['ocarliz-gsearch-test-' + Date.now()] });
    await gsearch.execute(ctx);
    assert.ok(calls.carousel, 'expected carousel payload');
    assert.equal(calls.carousel.cards.length, 2);
    assert.equal(calls.carousel.cards[0].buttons[0].type, 'webview');
    assert.equal(calls.carousel.cards[0].buttons[0].text, 'Buka Ocarliz');
    assert.equal(calls.carousel.cards[1].title, 'PENCARIAN DI OCARLIZ');
    assert.match(calls.carousel.body, /Provider:/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('igsearch uses carousel cards for public Instagram discovery results', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true, status: 200,
    headers: { get: () => 'text/html' },
    async text() {
      return '<div class="g"><a href="https://www.instagram.com/p/ABC123/"><h3>Instagram public post</h3></a></div></div>';
    }
  });
  try {
    const { ctx, calls } = context({ args: ['ocarliz-ig-test-' + Date.now(), 'posts'] });
    await igsearch.execute(ctx);
    assert.ok(calls.carousel, 'expected carousel payload');
    assert.equal(calls.carousel.cards[0].buttons[0].type, 'webview');
    assert.equal(calls.carousel.cards[0].buttons[0].text, 'Buka Ocarliz');
    assert.equal(calls.carousel.cards[0].buttons[1].text, 'Buka Instagram');
    assert.match(calls.carousel.body, /POSTS/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('YouTube search emits result cards with thumbnails and watch actions', async () => {
  const originalSearch = YouTubeService.prototype.search;
  YouTubeService.prototype.search = async () => [{
    title: 'Test YouTube video',
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    channel: 'Test Channel',
    durationSec: 120,
    views: 1234,
    likes: 120,
    description: 'Full video description for test metadata.',
    uploadDate: '20261219',
    thumbnail: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg'
  }];
  try {
    const { ctx, calls } = context({ args: ['sample', 'video'], command: 'ytsearch' });
    await youtube.execute(ctx);
    assert.ok(calls.carousel, 'expected carousel payload');
    assert.equal(calls.carousel.cards[0].url, 'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
    assert.equal(calls.carousel.cards[0].imageUrl, 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg');
    assert.equal(calls.carousel.cards[0].buttons[0].type, 'webview');
    assert.equal(calls.carousel.cards[0].buttons[0].text, 'Buka Ocarliz');
    assert.equal(calls.carousel.cards[0].buttons[1].text, 'Tonton');
    assert.match(calls.carousel.cards[0].body, /Tayangan: 1.234/);
    assert.match(calls.carousel.cards[0].body, /Full video description/);
  } finally {
    YouTubeService.prototype.search = originalSearch;
  }
});

test('carousel helper falls back to a readable message when fewer than two cards exist', async () => {
  const calls = [];
  const sock = { async sendMessage(...args) { calls.push(args); return { status: 'sent' }; } };
  await sendCarouselMessage({
    app: { config: { botName: 'OCARLIZ BOT' }, logger: { warn() {} } },
    sock,
    chatId: '6281234567890@s.whatsapp.net',
    message: { key: { id: 'T1' } },
    body: 'One search result',
    cards: [{ title: 'Result', url: 'https://example.com', body: 'Snippet' }]
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0][1].text, /Result/);
  assert.match(calls[0][1].text, /Snippet/);
  assert.doesNotMatch(calls[0][1].text, /https:\/\/example.com/);
});

test('carousel URL CTA is serialized as WhatsApp in-app open_webview', () => {
  const action = buildCarouselButton({
    type: 'webview',
    text: 'Buka Ocarliz',
    title: 'OCARLIZ SEARCH',
    url: 'https://ocarliz.example/access/token/search?type=google&q=halo'
  });
  assert.equal(action.name, 'cta_url');
  const params = JSON.parse(action.buttonParamsJson);
  assert.equal(params.display_text, 'Buka Ocarliz');
  assert.equal(params.url, 'https://ocarliz.example/access/token/search?type=google&q=halo');
  assert.equal(params.merchant_url, params.url);
});

test('carousel URL CTA rejects unsafe schemes and credentials', () => {
  assert.equal(buildCarouselButton({ type: 'webview', text: 'Unsafe', url: 'javascript:alert(1)' }), null);
  assert.equal(buildCarouselButton({ type: 'webview', text: 'Unsafe', url: 'https://user:pass@example.com' }), null);
});

test('shared carousel normalizer applies one safe card contract to Instagram, YouTube and Google', async () => {
  const { normalizeCarouselCard } = await import('../src/core/command-context.js');
  const cards = [
    { title: 'Instagram post', url: 'https://www.instagram.com/p/ABC/', imageUrl: 'https://encrypted-tbn0.gstatic.com/img.jpg', buttons: [{ type: 'webview', text: 'Open IG', url: 'https://www.instagram.com/p/ABC/' }] },
    { title: 'YouTube video', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', imageUrl: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg', buttons: [{ type: 'webview', text: 'Watch', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' }] },
    { title: 'Google result', url: 'https://example.com/result', buttons: [{ type: 'webview', text: 'Source', url: 'https://example.com/result' }] }
  ];
  for (const card of cards) {
    const normalized = normalizeCarouselCard(card);
    assert.equal(normalized.title, card.title);
    assert.equal(normalized.url, card.url);
    assert.ok(normalized.buttons.length <= 3);
    assert.ok(normalized.body.length <= 950);
  }
});

test('shared carousel normalizer strips unsafe links and bounds text', async () => {
  const { normalizeCarouselCard } = await import('../src/core/command-context.js');
  const card = normalizeCarouselCard({ title: '  Unsafe\nTitle  ', url: 'javascript:alert(1)', imageUrl: 'file:///etc/passwd', buttons: [{ type: 'webview', text: 'Bad', url: 'javascript:alert(1)' }] });
  assert.equal(card.title, 'Unsafe Title');
  assert.equal(card.url, null);
  assert.equal(card.imageUrl, null);
  assert.equal(card.buttons.length, 0);
});
