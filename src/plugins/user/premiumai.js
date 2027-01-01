import { getAiChatPolicy } from '../../services/ai-chat-control.js';

export default {
  name: 'premiumai',
  aliases: ['pai', 'ai-pro', 'reasoning'],
  category: 'USER',
  usage: '<pertanyaan atau instruksi kompleks>',
  description: 'AI Premium dengan analisis bertahap, desain sistem, evaluasi risiko, dan sintesis solusi.',
  capabilities: ['network', 'database-heavy'],
  complexity: 5,
  async execute(ctx) {
    const ownerConfig = ctx.app.databases.get('owner-config');
    const globalControls = ownerConfig.get('global', {});
    const chatScope = {
      chatId: ctx.chatId || ctx.serialized?.chatId || '',
      isGroup: ctx.serialized?.isGroup === true
    };
    if (!getAiChatPolicy(globalControls, chatScope).enabled) {
      if (globalControls.aiChatEnabled === false) {
        return ctx.reply('OCARLIZ AI sedang dinonaktifkan secara global oleh owner. Permintaan ini tidak akan dikirim ke provider AI.');
      }
      const scopeName = chatScope.isGroup ? 'grup ini' : 'pesan pribadi';
      return ctx.reply('OCARLIZ AI sedang dinonaktifkan untuk ' + scopeName + '. Permintaan ini tidak akan dikirim ke provider AI.');
    }

    const entitlement = ctx.app.premium.getStatus(ctx.senderId);
    if (!entitlement.active) {
      return ctx.reply([
        '*OCARLIZ PREMIUM AI · AKSES DIBATASI*',
        'Fitur ini hanya tersedia untuk akun dengan membership Premium aktif.',
        'Status: ' + (entitlement.remainingLabel || 'Tidak aktif'),
        '',
        'Lihat paket dan aktivasi: .premium',
        'Periksa masa aktif: .premium status'
      ].join('\n'), {
        quickReplies: [
          { text: 'Lihat Premium', id: '.premium' },
          { text: 'Status Premium', id: '.premium status' }
        ],
        footer: 'OCARLIZ PREMIUM AI'
      });
    }

    const prompt = String(ctx.query || ctx.args.join(' ')).trim();
    if (!prompt) {
      return ctx.reply([
        '*OCARLIZ PREMIUM AI*',
        'Gunakan: .premiumai <pertanyaan>',
        '',
        'Mode ini menjalankan tiga tahap internal:',
        '1. Analisis kebutuhan, batasan, dan arsitektur.',
        '2. Review logika, dependensi, trade-off, dan risiko.',
        '3. Sintesis solusi, langkah implementasi, dan verifikasi.',
        '',
        'Cocok untuk rekayasa/manufaktur, desain sistem, pemrograman, strategi teknis, dan pemecahan masalah kompleks.',
        'Contoh: .premiumai Rancang lini produksi modular untuk perangkat IoT skala kecil, dari BOM konseptual sampai quality control.'
      ].join('\n'), { footer: 'OCARLIZ PREMIUM AI · ADVANCED MODE' });
    }

    await ctx.react('🧠');
    await ctx.reply('OCARLIZ PREMIUM AI sedang menjalankan analisis bertahap. Proses ini menggunakan beberapa panggilan model dan dapat memerlukan waktu lebih lama.');
    try {
      const answer = await ctx.app.ai.chatPremium(ctx.senderId, ctx.senderName, prompt);
      // A scope can be disabled while a Premium AI generation is running.
      const latestControls = ownerConfig.get('global', {});
      if (!getAiChatPolicy(latestControls, chatScope).enabled) return;
      const taskId = String(ctx.message?.key?.id || Date.now());
      try {
        await ctx.app.progressionRewards?.award({
          userId: ctx.senderId, eventId: 'premiumai:' + ctx.chatId + ':' + taskId, kind: 'ai',
          plugin: { name: 'premiumai', category: 'USER', capabilities: ['network', 'database-heavy', 'ai'], complexity: 5 },
          quality: 5
        });
      } catch (rewardError) { ctx.app.logger.warn({ err: rewardError, userId: ctx.senderId }, 'Premium AI progression reward failed'); }
      try {
        await ctx.app.questEngine?.recordEvent({ userId: ctx.senderId, eventId: 'premiumai-quest:' + ctx.chatId + ':' + taskId, kind: 'ai' });
      } catch (questError) { ctx.app.logger.warn({ err: questError, userId: ctx.senderId }, 'Premium AI quest tracking failed'); }
      return ctx.reply('*OCARLIZ PREMIUM AI · HASIL ANALISIS*\n\n' + answer, {
        footer: 'PREMIUM REASONING · PLAN / REVIEW / SYNTHESIS'
      });
    } catch (error) {
      ctx.app.logger.error({ err: error, userId: ctx.senderId }, 'Premium AI pipeline failed');
      return ctx.reply('Premium AI belum dapat menyelesaikan permintaan karena provider AI sedang tidak tersedia. Riwayat percakapan tidak akan diisi dengan jawaban gagal. Silakan coba kembali beberapa saat lagi.');
    }
  }
};
