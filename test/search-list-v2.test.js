import test from 'node:test';
import assert from 'node:assert/strict';
import youtubeV2 from '../src/plugins/user/ytsearchv2.js';
import googleV2 from '../src/plugins/user/gsearchv2.js';
import instagramV2 from '../src/plugins/user/igsearchv2.js';
import { YouTubeService } from '../src/services/youtube-service.js';
import { serializeMessage } from '../src/utils/serializer.js';
import { sendCommandMessage } from '../src/core/command-context.js';
import {
  buildSearchListButton,
  consumeSearchListSelection,
  saveSearchListSelection
} from '../src/services/search-list-session.js';

function makeContext(command, args = [], overrides = {}) {
  const calls = { replies: [], reactions: [] };
  const ctx = {
    args,
    serialized: { command, isGroup: false },
    plugin: { name: command },
    app: {
      logger: { info() {}, warn() {}, error() {} },
      config: { botName: 'OCARLIZ BOT' }
    },
    sock: {},
    chatId: '6281234567890@s.whatsapp.net',
    senderId: '6281234567890@s.whatsapp.net',
    senderName: 'Tester',
    prefix: '.',
    async react(value) { calls.reactions.push(value); },
    async reply(text, options = {}) {
      calls.replies.push({ text, options });
      return { key: { id: 'SENT-' + calls.replies.length } };
    },
    ...overrides
  };
  return { ctx, calls };
}

function readList(calls) {
  const message = calls.replies.at(-1);
  const button = message?.options?.nativeButtons?.find(item => item.name === 'single_select');
  assert.ok(button, 'expected a native single_select button');
  return JSON.parse(button.buttonParamsJson);
}

function parseSelectionId(id) {
  const match = String(id).match(/^\.(ytsearchv2|gsearchv2|igsearchv2) --open ([A-Za-z0-9_-]+)$/);
  assert.ok(match, 'expected a V2 command with an opaque token');
  return { command: match[1], token: match[2] };
}

test('search list helper emits native single_select with bounded row labels', () => {
  const button = buildSearchListButton({
    title: 'Pilih hasil pencarian',
    sectionTitle: 'HASIL WEB',
    rows: [{ title: 'Judul hasil yang sangat panjang melebihi batas aman', description: 'Ringkasan', id: '.gsearchv2 --open token123' }]
  });
  assert.equal(button.name, 'single_select');
  const params = JSON.parse(button.buttonParamsJson);
  assert.equal(params.title, 'Pilih hasil pencarian');
  assert.equal(params.sections[0].rows[0].title.length, 24);
  assert.equal(params.sections[0].rows[0].id, '.gsearchv2 --open token123');
});

test('search list selections are bound to chat, sender and kind and consumed once', () => {
  const token = saveSearchListSelection({
    chatId: 'chat-A',
    senderId: 'sender-A',
    kind: 'google-v2',
    payload: { action: 'item', id: 'result-A' }
  });
  assert.equal(consumeSearchListSelection({ token, chatId: 'chat-B', senderId: 'sender-A', kind: 'google-v2' }), null);
  assert.equal(consumeSearchListSelection({ token, chatId: 'chat-A', senderId: 'sender-B', kind: 'google-v2' }), null);
  assert.equal(consumeSearchListSelection({ token, chatId: 'chat-A', senderId: 'sender-A', kind: 'instagram-v2' }), null);
  assert.deepEqual(
    consumeSearchListSelection({ token, chatId: 'chat-A', senderId: 'sender-A', kind: 'google-v2' }),
    { action: 'item', id: 'result-A' }
  );
  assert.equal(consumeSearchListSelection({ token, chatId: 'chat-A', senderId: 'sender-A', kind: 'google-v2' }), null);
});

test('YouTube Search V2 returns a button list and opens selected video details', async () => {
  const originalSearch = YouTubeService.prototype.search;
  YouTubeService.prototype.search = async () => {
    const items = [{
      id: 'aqz-KE-bpKQ',
      title: 'Test YouTube video',
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      channel: 'Test Channel',
      durationSec: 120,
      views: 1234,
      likes: 120,
      description: 'Full video description.',
      uploadDate: '20261219'
    }];
    items.hasNextPage = true;
    return items;
  };
  try {
    const { ctx, calls } = makeContext('ytsearchv2', ['sample', 'video']);
    await youtubeV2.execute(ctx);
    const list = readList(calls);
    assert.match(calls.replies[0].text, /YOUTUBE SEARCH V2/);
    assert.equal(list.sections[0].rows.length, 2);
    const { token } = parseSelectionId(list.sections[0].rows[0].id);
    const detail = makeContext('ytsearchv2', ['--open', token]);
    await youtubeV2.execute(detail.ctx);
    assert.match(detail.calls.replies[0].text, /DETAIL VIDEO/);
    assert.equal(detail.calls.replies[0].options.urlButton.url, 'https://www.youtube.com/watch?v=aqz-KE-bpKQ');
    assert.equal(detail.calls.replies[0].options.quickReplies.length, 2);
  } finally {
    YouTubeService.prototype.search = originalSearch;
  }
});

async function withSearchHtml(run, href, heading) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'text/html' },
    async text() {
      return '<div class="g"><a href="' + href + '"><h3>' + heading + '</h3></a></div></div>';
    }
  });
  try { await run(); }
  finally { globalThis.fetch = originalFetch; }
}

test('Google Search V2 returns a button list and opens the selected source', async () => {
  await withSearchHtml(async () => {
    const query = 'google-v2-' + Date.now();
    const { ctx, calls } = makeContext('gsearchv2', [query]);
    await googleV2.execute(ctx);
    const list = readList(calls);
    assert.match(calls.replies[0].text, /GOOGLE SEARCH V2/);
    const { token } = parseSelectionId(list.sections[0].rows[0].id);
    const detail = makeContext('gsearchv2', ['--open', token]);
    await googleV2.execute(detail.ctx);
    assert.match(detail.calls.replies[0].text, /DETAIL HASIL/);
    assert.equal(detail.calls.replies[0].options.urlButton.url, 'https://example.com/google-v2-result');
  }, 'https://example.com/google-v2-result', 'Google V2 Sample Result');
});

test('Instagram Search V2 returns a button list and opens the selected public post', async () => {
  await withSearchHtml(async () => {
    const query = 'instagram-v2-' + Date.now();
    const { ctx, calls } = makeContext('igsearchv2', [query, 'posts']);
    await instagramV2.execute(ctx);
    const list = readList(calls);
    assert.match(calls.replies[0].text, /INSTAGRAM DISCOVERY V2/);
    const { token } = parseSelectionId(list.sections[0].rows[0].id);
    const detail = makeContext('igsearchv2', ['--open', token]);
    await instagramV2.execute(detail.ctx);
    assert.match(detail.calls.replies[0].text, /INSTAGRAM DISCOVERY V2 · DETAIL/);
    assert.equal(detail.calls.replies[0].options.urlButton.url, 'https://www.instagram.com/p/IGV2SAMPLE/');
  }, 'https://www.instagram.com/p/IGV2SAMPLE/', 'Instagram V2 Public Post');
});

test('WhatsApp list and native-flow row responses are decoded as bot commands', () => {
  const chatId = '6281234567890@s.whatsapp.net';
  const commandId = '.ytsearchv2 --open opaqueToken123';
  const listMessage = {
    key: { remoteJid: chatId, participant: chatId, id: 'LIST-1', fromMe: false },
    message: { listResponseMessage: { singleSelectReply: { selectedRowId: commandId } } }
  };
  const nativeMessage = {
    key: { remoteJid: chatId, participant: chatId, id: 'NATIVE-1', fromMe: false },
    message: { interactiveResponseMessage: { nativeFlowResponseMessage: { paramsJson: JSON.stringify({ id: commandId }) } } }
  };
  for (const message of [listMessage, nativeMessage]) {
    const serialized = serializeMessage(message, { prefix: '.', prefixes: ['.'] });
    assert.equal(serialized.isCommand, true);
    assert.equal(serialized.command, 'ytsearchv2');
    assert.deepEqual(serialized.args, ['--open', 'opaqueToken123']);
  }
});

test('native-flow failure returns a readable list fallback without leaking selection tokens', async () => {
  const sent = [];
  const app = {
    config: { botName: 'OCARLIZ BOT' },
    logger: { warn() {} }
  };
  const sock = {
    async relayMessage() { throw new Error('native flow unsupported by test socket'); },
    async sendMessage(chatId, content) {
      sent.push({ chatId, content });
      return { key: { id: 'TEXT-FALLBACK-1' } };
    }
  };
  const token = 'internalSecretToken123';
  await sendCommandMessage({
    app,
    sock,
    chatId: '6281234567890@s.whatsapp.net',
    message: { key: { id: 'ORIGINAL-1' } },
    text: 'GOOGLE SEARCH V2 — hasil tersedia',
    options: {
      cta: false,
      nativeButtons: [buildSearchListButton({
        title: 'Pilih hasil',
        sectionTitle: 'HASIL WEB',
        rows: [
          { title: 'Example result', description: 'Ringkasan contoh', id: '.gsearchv2 --open ' + token },
          { title: 'Kembali ke menu', description: 'Buka menu utama', id: '.menu' }
        ]
      })]
    }
  });
  assert.equal(sent.length, 1);
  assert.match(sent[0].content.text, /Example result/);
  assert.match(sent[0].content.text, /Ringkasan contoh/);
  assert.doesNotMatch(sent[0].content.text, new RegExp(token));
  assert.doesNotMatch(sent[0].content.text, /ID: \.gsearchv2 --open/);
  assert.match(sent[0].content.text, /ID: \.menu/);
  assert.match(sent[0].content.text, /token internal yang tidak ditampilkan/);
});
