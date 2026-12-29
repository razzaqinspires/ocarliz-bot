import test from 'node:test';
import assert from 'node:assert/strict';
import fizzoPlugin, { parseFizzoCommandArgs } from '../src/plugins/user/fizzo.js';

const BOOK_ID = '7334240270306753786';

function context(args, providerResult) {
  const sent = [];
  const logged = [];
  const ctx = {
    args,
    prefix: '.',
    serialized: { command: 'fizzo' },
    plugin: { name: 'fizzo' },
    app: {
      featureProviders: {
        async execute(feature, input, options) {
          assert.equal(feature, 'fizzo.novel.catalog');
          const result = providerResult(input);
          if (options?.validateResult) await options.validateResult(result);
          return {
            result,
            provider: { id: 'fizzo-novel-rin-imup', name: 'Fizzo Novel', team: 'Rin imup' },
            attempts: [{ providerId: 'fizzo-novel-rin-imup', status: 'success' }]
          };
        }
      },
      logger: { info(...values) { logged.push(values); }, warn(...values) { logged.push(values); } }
    },
    async react() {},
    async reply(message) { sent.push(String(message)); return message; }
  };
  return { ctx, sent, logged };
}

test('.fizzo detail routes through FeatureProviderEngine and formats public novel metadata', async () => {
  const target = context(['detail', BOOK_ID], input => ({
    ok: true, status: 200, data: {
      bookId: input.bookId, title: 'Novel Fizzo', author: 'Rin',
      synopsis: 'Sinopsis publik', language: 'id', category: 'Fantasi',
      totalChaptersPreview: 5, cover: '', url: 'https://www.fizzo.org/page/share/?bid=' + BOOK_ID,
      note: 'Katalog publik.'
    }
  }));
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0], /FIZZO NOVEL — DETAIL/);
  assert.match(target.sent[0], /Novel Fizzo/);
  assert.match(target.sent[0], /Sinopsis publik/);
  assert.match(target.sent[0], /page\/share/);
  assert.equal(target.logged.length, 1);
});

test('.fizzo chapters displays only chapter preview titles', async () => {
  const target = context(['chapters', BOOK_ID, '--limit', '2'], input => ({
    ok: true, status: 200, data: {
      title: 'Novel Fizzo', author: 'Rin', total: 2, availablePreview: 23,
      items: [{ no: 1, title: 'Bab 1' }, { no: 2, title: 'Bab 2' }],
      url: 'https://www.fizzo.org/page/share/?bid=' + BOOK_ID,
      note: 'Daftar judul preview; bukan isi bab.'
    }
  }));
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0], /CHAPTER PREVIEW/);
  assert.match(target.sent[0], /01\. Bab 1/);
  assert.match(target.sent[0], /02\. Bab 2/);
  assert.doesNotMatch(target.sent[0], /teks lengkap bab/i);
});

test('.fizzo help returns valid usage without contacting the provider', async () => {
  const target = context(['--help'], () => { throw new Error('provider should not run'); });
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0], /\.fizzo detail/);
  assert.match(target.sent[0], /\.fizzo chapters/);
});

test('.fizzo provider failure is reported instead of pretending the request succeeded', async () => {
  const target = context(['detail', BOOK_ID], () => ({
    ok: false, status: 500, data: { message: 'bad response' }
  }));
  target.ctx.app.featureProviders.execute = async () => {
    throw new Error('Fizzo upstream unavailable');
  };
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0], /Fizzo upstream unavailable/);
});
