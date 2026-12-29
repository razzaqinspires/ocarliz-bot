import {
  FizzoNovelService,
  FIZZO_FEATURE,
  parseFizzoBookId
} from '../../../services/fizzo-novel-service.js';

const fizzo = new FizzoNovelService();

export default {
  id: 'fizzo-novel-rin-imup',
  feature: FIZZO_FEATURE,
  version: '1.0.0',

  async execute(input = {}, { signal } = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      const error = new Error('Input Fizzo harus berupa objek.');
      error.code = 'INVALID_INPUT';
      error.noFallback = true;
      throw error;
    }

    const bookId = parseFizzoBookId(input.bookId);
    const action = String(input.action || 'detail').toLowerCase();

    if (action === 'detail') return fizzo.detail(bookId, { signal });
    if (action === 'chapters') {
      return fizzo.chapters(bookId, { limit: input.limit, signal });
    }

    const error = new Error('Action Fizzo tidak dikenal. Gunakan detail atau chapters.');
    error.code = 'INVALID_INPUT';
    error.noFallback = true;
    throw error;
  }
};
