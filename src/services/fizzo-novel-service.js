const DEFAULT_BASE_URL = 'https://www.fizzo.org';
export const FIZZO_CREATOR = 'Rin imup';
export const FIZZO_SOURCE_URL = 'https://whatsapp.com/channel/0029Vb8SClgHQbRwhvyMDo0m';
export const FIZZO_FEATURE = 'fizzo.novel.catalog';
const MAX_BOOK_ID_LENGTH = 30;
const MAX_PREVIEW_CHAPTERS = 23;
const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);
const DEFAULT_HEADERS = Object.freeze({
  'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
  'accept-language': 'id-ID,id;q=0.9',
  accept: 'application/json, text/plain, */*'
});

export class FizzoNovelError extends Error {
  constructor(message, { code = 'FIZZO_ERROR', statusCode = 502, retryAfterMs = null, noFallback = false, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'FizzoNovelError';
    this.code = code;
    this.statusCode = statusCode;
    if (retryAfterMs !== null) this.retryAfterMs = retryAfterMs;
    if (noFallback) this.noFallback = true;
  }
}

function abortError(signal) {
  const error = signal?.reason instanceof Error ? signal.reason : new Error('Permintaan Fizzo dibatalkan.');
  error.code ||= 'ABORT_ERR';
  error.noFallback = true;
  return error;
}

function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError(signal));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, Math.max(0, ms));
    function cleanup() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
    function done() {
      cleanup();
      resolve();
    }
    function onAbort() {
      cleanup();
      reject(abortError(signal));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function parseRetryAfter(value, now = Date.now()) {
  if (value === null || value === undefined || value === '') return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 6 * 60 * 60_000);
  const date = Date.parse(String(value));
  return Number.isFinite(date) ? Math.max(0, Math.min(date - now, 6 * 60 * 60_000)) : null;
}

function assertBookId(value) {
  const id = String(value || '').trim();
  if (!new RegExp('^\\d{10,' + MAX_BOOK_ID_LENGTH + '}$').test(id)) {
    throw new FizzoNovelError(
      'book_id tidak valid. Gunakan ID angka atau link share Fizzo yang memiliki parameter bid.',
      { code: 'INVALID_INPUT', statusCode: 400, noFallback: true }
    );
  }
  return id;
}

export function parseFizzoBookId(input) {
  const text = String(input || '').trim();
  if (/^\d{10,30}$/.test(text)) return assertBookId(text);
  if (!text) {
    throw new FizzoNovelError('book_id/link share Fizzo belum diberikan.', {
      code: 'INVALID_INPUT', statusCode: 400, noFallback: true
    });
  }

  let parsed;
  try {
    parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : 'https://' + text);
  } catch {
    throw new FizzoNovelError('Link Fizzo tidak valid.', {
      code: 'INVALID_INPUT', statusCode: 400, noFallback: true
    });
  }

  const host = parsed.hostname.toLowerCase();
  if (!['fizzo.org', 'www.fizzo.org'].includes(host) || parsed.protocol !== 'https:') {
    throw new FizzoNovelError('Link harus berasal dari https://www.fizzo.org.', {
      code: 'INVALID_INPUT', statusCode: 400, noFallback: true
    });
  }

  const id = parsed.searchParams.get('bid') || parsed.searchParams.get('book_id');
  return assertBookId(id);
}

function mapCategories(raw) {
  try {
    const source = Array.isArray(raw) ? raw : JSON.parse(raw || '[]');
    if (!Array.isArray(source)) return [];
    return source.map(item => ({
      id: String(item?.ObjectId ?? item?.id ?? ''),
      name: String(item?.Name ?? item?.name ?? '').trim()
    })).filter(item => item.name);
  } catch {
    return [];
  }
}

function shareUrl(bookId, baseUrl) {
  const url = new URL('/page/share/', baseUrl);
  url.search = new URLSearchParams({
    bid: bookId,
    isNew: '1',
    language: 'id',
    region: 'ID'
  }).toString();
  return url.toString();
}

function normalizeBook(payload, requestedBookId) {
  const data = payload?.data;
  if (Number(payload?.code) !== 0 || !data || !String(data.book_name || '').trim()) {
    throw new FizzoNovelError('Novel tidak ditemukan atau halaman share Fizzo tidak menyediakan detail publik.', {
      code: 'FIZZO_BOOK_NOT_FOUND',
      statusCode: 404
    });
  }

  const responseBookId = data.book_id;
  const responseBookIdIsComparable = typeof responseBookId === 'string'
    ? /^\d{10,30}$/.test(responseBookId)
    : typeof responseBookId === 'number' && Number.isSafeInteger(responseBookId);
  if (responseBookIdIsComparable && String(responseBookId) !== requestedBookId) {
    throw new FizzoNovelError('Identitas novel dari respons Fizzo tidak cocok dengan permintaan.', {
      code: 'FIZZO_RESPONSE_MISMATCH',
      statusCode: 502
    });
  }

  return {
    bookId: requestedBookId,
    title: String(data.book_name).trim(),
    author: String(data.author || '').trim(),
    synopsis: String(data.abstract || '').trim(),
    cover: String(data.thumb_url || '').trim(),
    language: String(data.language || '').trim(),
    categories: mapCategories(data.category_info),
    titleList: Array.isArray(data.title_list) ? data.title_list : [],
    itemList: Array.isArray(data.item_list) ? data.item_list : []
  };
}

export class FizzoNovelService {
  constructor({
    baseUrl = DEFAULT_BASE_URL,
    sourceUrl = FIZZO_SOURCE_URL,
    fetchImpl = globalThis.fetch,
    sleepImpl = sleep,
    now = () => Date.now(),
    requestTimeoutMs = 20_000,
    maxAttempts = 3,
    maxAutoRetryMs = 10_000,
    maxResponseBytes = 2 * 1024 * 1024
  } = {}) {
    if (typeof fetchImpl !== 'function') throw new TypeError('Node.js Fetch API is required.');
    this.baseUrl = new URL(baseUrl).origin;
    this.sourceUrl = sourceUrl;
    this.fetchImpl = fetchImpl;
    this.sleepImpl = sleepImpl;
    this.now = now;
    this.requestTimeoutMs = Math.max(1000, Math.min(60_000, Number(requestTimeoutMs) || 20_000));
    this.maxAttempts = Math.max(1, Math.min(3, Math.trunc(Number(maxAttempts) || 3)));
    this.maxAutoRetryMs = Math.max(0, Math.min(10_000, Number(maxAutoRetryMs) || 10_000));
    this.maxResponseBytes = Math.max(1024, Math.min(4 * 1024 * 1024, Number(maxResponseBytes) || 2 * 1024 * 1024));
  }

  #endpoint(bookId) {
    const url = new URL('/i18n_novel/book/land_page_info/v:version/', this.baseUrl);
    url.search = new URLSearchParams({ book_id: bookId, aid: '4171' }).toString();
    return url;
  }

  async #request(url, bookId, signal) {
    let lastError = null;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      if (signal?.aborted) throw abortError(signal);
      const controller = new AbortController();
      const onAbort = () => controller.abort(signal.reason);
      const timer = setTimeout(() => {
        const error = new Error('Fizzo request timeout.');
        error.code = 'FIZZO_TIMEOUT';
        controller.abort(error);
      }, this.requestTimeoutMs);
      signal?.addEventListener('abort', onAbort, { once: true });

      try {
        let response;
        try {
          response = await this.fetchImpl(url, {
            method: 'GET',
            headers: {
              ...DEFAULT_HEADERS,
              referer: this.baseUrl + '/page/share/?bid=' + bookId
            },
            redirect: 'follow',
            signal: controller.signal
          });
        } catch (error) {
          if (signal?.aborted) throw abortError(signal);
          if (controller.signal.aborted) {
            throw new FizzoNovelError('Permintaan ke Fizzo melewati batas waktu.', {
              code: 'FIZZO_TIMEOUT', statusCode: 504, cause: error
            });
          }
          throw error;
        }

        if (RETRYABLE_STATUSES.has(response.status) && attempt < this.maxAttempts) {
          const retryAfter = parseRetryAfter(response.headers?.get?.('retry-after'), this.now());
          const waitMs = retryAfter ?? attempt * 1500;
          if (waitMs <= this.maxAutoRetryMs) {
            await this.sleepImpl(waitMs, signal);
            continue;
          }
        }
        return response;
      } catch (error) {
        if (signal?.aborted || error?.code === 'ABORT_ERR') throw abortError(signal);
        lastError = error;
        if (attempt >= this.maxAttempts) break;
        await this.sleepImpl(attempt * 1000, signal);
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      }
    }

    if (lastError instanceof FizzoNovelError) throw lastError;
    throw new FizzoNovelError('Tidak dapat terhubung ke layanan Fizzo setelah beberapa percobaan.', {
      code: 'FIZZO_NETWORK_ERROR',
      statusCode: 503,
      cause: lastError
    });
  }

  async #readPayload(response) {
    const declaredBytes = Number(response.headers?.get?.('content-length') || 0);
    if (declaredBytes > this.maxResponseBytes) {
      throw new FizzoNovelError('Respons Fizzo melebihi batas ukuran yang diizinkan.', {
        code: 'FIZZO_RESPONSE_TOO_LARGE', statusCode: 502
      });
    }
    let text;
    try {
      text = await response.text();
    } catch (error) {
      throw new FizzoNovelError('Respons Fizzo tidak dapat dibaca.', {
        code: 'FIZZO_INVALID_RESPONSE', statusCode: 502, cause: error
      });
    }
    if (Buffer.byteLength(text, 'utf8') > this.maxResponseBytes) {
      throw new FizzoNovelError('Respons Fizzo melebihi batas ukuran yang diizinkan.', {
        code: 'FIZZO_RESPONSE_TOO_LARGE', statusCode: 502
      });
    }
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new FizzoNovelError('Fizzo mengembalikan respons yang bukan JSON valid.', {
        code: 'FIZZO_INVALID_RESPONSE', statusCode: 502, cause: error
      });
    }
  }

  async #fetchBook(input, signal) {
    const bookId = parseFizzoBookId(input);
    const response = await this.#request(this.#endpoint(bookId), bookId, signal);
    if (response.status !== 200) {
      const retryAfterMs = parseRetryAfter(response.headers?.get?.('retry-after'), this.now());
      const statusCode = Number(response.status) || 502;
      const code = statusCode === 429 ? 'FIZZO_RATE_LIMIT'
        : statusCode === 401 || statusCode === 403 ? 'FIZZO_ACCESS_DENIED'
          : statusCode === 404 ? 'FIZZO_BOOK_NOT_FOUND'
            : statusCode >= 500 ? 'FIZZO_UPSTREAM_ERROR' : 'FIZZO_HTTP_ERROR';
      const message = statusCode === 429
        ? 'Fizzo sedang membatasi permintaan. Coba lagi setelah cooldown.'
        : statusCode === 403 || statusCode === 401
          ? 'Fizzo menolak permintaan publik. Akses mungkin dibatasi sementara.'
          : statusCode === 404
            ? 'Halaman novel tidak ditemukan di Fizzo.'
            : 'Fizzo mengembalikan HTTP ' + statusCode + '.';
      throw new FizzoNovelError(message, {
        code, statusCode,
        retryAfterMs: retryAfterMs ?? (statusCode === 429 ? 60_000 : null)
      });
    }

    const payload = await this.#readPayload(response);
    return normalizeBook(payload, bookId);
  }

  #success(data) {
    return {
      ok: true,
      status: 200,
      creator: FIZZO_CREATOR,
      source: this.sourceUrl,
      data
    };
  }

  async detail(input, { signal } = {}) {
    const book = await this.#fetchBook(input, signal);
    const categories = book.categories;
    return this.#success({
      bookId: book.bookId,
      title: book.title,
      author: book.author,
      synopsis: book.synopsis,
      cover: book.cover,
      language: book.language,
      categories,
      category: categories.map(item => item.name).join(', '),
      totalChaptersPreview: book.titleList.length,
      url: shareUrl(book.bookId, this.baseUrl),
      note: 'Katalog publik Fizzo. Isi bab dibaca di aplikasi Fizzo melalui link share; modul ini tidak mengambil teks bab.'
    });
  }

  async chapters(input, { limit = MAX_PREVIEW_CHAPTERS, signal } = {}) {
    const book = await this.#fetchBook(input, signal);
    const normalizedLimit = Math.min(
      MAX_PREVIEW_CHAPTERS,
      Math.max(1, Math.trunc(Number(limit) || MAX_PREVIEW_CHAPTERS))
    );
    const items = book.titleList.slice(0, normalizedLimit).map((title, index) => ({
      no: index + 1,
      itemId: String(book.itemList[index] ?? ''),
      title: String(title ?? '').trim()
    })).filter(item => item.title);

    if (!items.length) {
      throw new FizzoNovelError('Daftar bab preview publik Fizzo kosong.', {
        code: 'FIZZO_CHAPTERS_EMPTY', statusCode: 404
      });
    }

    return this.#success({
      bookId: book.bookId,
      title: book.title,
      author: book.author,
      total: items.length,
      availablePreview: Math.min(MAX_PREVIEW_CHAPTERS, book.titleList.length),
      items,
      url: shareUrl(book.bookId, this.baseUrl),
      note: 'Daftar bab preview publik Fizzo, maksimal 23 bab pertama. Ini bukan isi bab; baca lengkapnya di aplikasi Fizzo.'
    });
  }
}

export { MAX_PREVIEW_CHAPTERS };
