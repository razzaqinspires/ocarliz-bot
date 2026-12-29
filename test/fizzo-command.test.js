import test from 'node:test';
import assert from 'node:assert/strict';
import fizzoPlugin, { parseFizzoCommandArgs } from '../src/plugins/user/fizzo.js';

const BOOK_ID = '7334240270306753786';
function context(args, providerResult) {
  const sent = [];
  const logged = [];
  const ctx = {
    args, prefix: '.', publicUrl: 'https://bot.example', serialized: { command: 'fizzo' }, plugin: { name: 'fizzo' },
    app: {
      featureProviders: {
        async execute(feature, input, options) {
          assert.equal(feature, 'fizzo.novel.catalog');
          const result = providerResult(input);
          if (options?.validateResult) await options.validateResult(result);
          return {
            result, provider: { id: 'fizzo-novel-rin-imup', name: 'Fizzo Novel', team: 'Rin imup' },
            attempts: [{ providerId: 'fizzo-novel-rin-imup', status: 'success' }]
          };
        }
      },
      canvas: { async fizzoNovelCard(payload) { logged.push(['image', payload]); return Buffer.from('fizzo-landscape-png'); } },
      logger: { info(...values) { logged.push(values); }, warn(...values) { logged.push(values); } }
    },
    async react() {},
    async reply(message, options) { sent.push({ message: String(message), options }); return message; }
  };
  return { ctx, sent, logged };
}
function assertFizzoList(response) {
  const button = response.options.nativeButtons.find(item => item.name === 'single_select');
  assert.ok(button);
  const params = JSON.parse(button.buttonParamsJson);
  assert.equal(params.title, 'Buka Fizzo Journal');
  assert.equal(params.sections.length, 3);
  assert.deepEqual(params.sections.map(section => section.highlight_label), ['POPULAR', 'CHAPTER MODE', 'OFFICIAL SOURCE']);
  assert.ok(params.sections.every(section => section.highlight_label.trim().length > 0));
  const rows = params.sections.flatMap(section => section.rows || []);
  assert.equal(rows.length, 5);
  for (const row of rows) {
    assert.ok(row.title.startsWith('.fizzo'));
    assert.equal(row.id, row.title);
    assert.ok(row.description.length > 12);
    assert.ok(row.header.length > 4);
  }
}

test('.fizzo overview combines landscape image, native list, quick reply, URL and footer', async () => {
  const target = context([], () => { throw new Error('Provider must not run for overview.'); });
  await fizzoPlugin.execute(target.ctx);
  assert.equal(target.sent.length, 1);
  assert.match(target.sent[0].message, /PUBLIC CATALOG/);
  assert.ok(Buffer.isBuffer(target.sent[0].options.image));
  assertFizzoList(target.sent[0]);
  assert.deepEqual(target.sent[0].options.quickReplies, [{ text: 'Panduan Fizzo', id: '.fizzo help' }]);
  assert.deepEqual(target.sent[0].options.urlButtons, [{ text: 'Fizzo Studio', url: 'https://bot.example/fizzo' }]);
  assert.equal(target.sent[0].options.footer, 'OCARLIZ BOT · FIZZO NOVEL · RIN IMUP');
});

test('one canonical .fizzo command defaults to detail and renders public metadata', async () => {
  const target = context([BOOK_ID], input => ({
    ok: true, status: 200, data: {
      bookId: input.bookId, title: 'Novel Fizzo', author: 'Rin',
      synopsis: 'Sinopsis publik', language: 'id', category: 'Fantasi',
      totalChaptersPreview: 5, cover: '', url: 'https://www.fizzo.org/page/share/?bid=' + BOOK_ID,
      note: 'Katalog publik.'
    }
  }));
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0].message, /BOOK DETAIL/);
  assert.match(target.sent[0].message, /Novel Fizzo/);
  assert.match(target.sent[0].message, /Sinopsis publik/);
  assert.ok(Buffer.isBuffer(target.sent[0].options.image));
  assertFizzoList(target.sent[0]);
  assert.equal(target.logged.find(item => item[0] === 'image')[1].mode, 'detail');
});

test('.fizzo --chapters uses the same command with a bounded preview count', async () => {
  const target = context([BOOK_ID, '--chapters', '--limit', '2'], input => ({
    ok: true, status: 200, data: {
      title: 'Novel Fizzo', author: 'Rin', total: 2, availablePreview: 23,
      items: [{ no: 1, title: 'Bab 1' }, { no: 2, title: 'Bab 2' }],
      url: 'https://www.fizzo.org/page/share/?bid=' + BOOK_ID,
      note: 'Daftar judul preview; bukan isi bab.'
    }
  }));
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0].message, /CHAPTER PREVIEW/);
  assert.match(target.sent[0].message, /01\. Bab 1/);
  assert.match(target.sent[0].message, /02\. Bab 2/);
  assert.doesNotMatch(target.sent[0].message, /teks lengkap bab/i);
  assert.ok(Buffer.isBuffer(target.sent[0].options.image));
  assert.equal(target.logged.find(item => item[0] === 'image')[1].mode, 'chapters');
});

test('Fizzo parser keeps legacy syntax but help documents only the single command format', async () => {
  assert.deepEqual(parseFizzoCommandArgs([BOOK_ID]), {
    action: 'detail', input: BOOK_ID, limit: 23, list: false, copyId: '', page: 1, help: false, helpTopic: '', error: null, legacyAction: false
  });
  assert.deepEqual(parseFizzoCommandArgs([BOOK_ID, '--chapters', '--limit', '10']), {
    action: 'chapters', input: BOOK_ID, limit: 10, list: false, copyId: '', page: 1, help: false, helpTopic: '', error: null, legacyAction: false
  });
  assert.equal(parseFizzoCommandArgs(['chapters', BOOK_ID, '--limit', '3']).legacyAction, true);
  assert.match(parseFizzoCommandArgs([BOOK_ID, '--limit', '2']).error, /hanya digunakan/);
  assert.match(parseFizzoCommandArgs([BOOK_ID, '--download']).error, /tidak dikenal/);
  const help = context(['help'], () => { throw new Error('Provider must not run for help.'); });
  await fizzoPlugin.execute(help.ctx);
  assert.match(help.sent[0].message, /\.fizzo <book_id\/link> \[--list\|--chapters\]/);
  assert.doesNotMatch(help.sent[0].message, /\.fizzo detail|\.fizzo chapters/);
});

test('.fizzo provider failure returns an error card instead of claiming success', async () => {
  const target = context([BOOK_ID], () => ({ ok: false, status: 500, data: { message: 'bad response' } }));
  target.ctx.app.featureProviders.execute = async () => { throw new Error('Fizzo upstream unavailable'); };
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0].message, /Fizzo upstream unavailable/);
  assert.ok(Buffer.isBuffer(target.sent[0].options.image));
  assert.equal(target.logged.find(item => item[0] === 'image')[1].mode, 'error');
});
