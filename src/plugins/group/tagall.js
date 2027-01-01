import { replyGroupCommand } from '../../services/group-command-service.js';

const BATCH_SIZE = 100;
const DELAY_MS = 250;

export default {
  name: 'tagall',
  aliases: ['everyone', 'mentionall'],
  category: 'GROUP',
  usage: '[pesan]',
  description: 'Mention peserta grup secara individual menggunakan cache metadata lokal.',
  groupOnly: true,
  adminOnly: true,
  capabilities: ['database-heavy', 'render'],
  complexity: 3,
  async execute(ctx) {
    const participants = ctx.app.groups.participantJids(ctx.group);
    if (!participants.length) return ctx.reply('Daftar peserta belum tersedia.');

    const batches = [];
    for (let index = 0; index < participants.length; index += BATCH_SIZE) {
      batches.push(participants.slice(index, index + BATCH_SIZE));
    }
    const prefixText = String(ctx.query || 'Perhatian semua anggota:').trim().slice(0, 500);
    for (let index = 0; index < batches.length; index++) {
      const mentions = batches[index];
      const tags = mentions.map(jid => '@' + jid.split('@')[0]).join(' ');
      const message = [
        prefixText,
        '',
        tags,
        ...(batches.length > 1 ? ['', 'Batch ' + (index + 1) + '/' + batches.length] : [])
      ].join('\n');
      if (index === 0) {
        await replyGroupCommand(ctx, message, {
          mode: 'mention',
          title: 'INDIVIDUAL GROUP MENTION',
          detail: 'MENTIONS ' + mentions.length + ' / ' + participants.length,
          mentions
        });
      } else {
        await ctx.sock.sendMessage(ctx.chatId, { text: message, mentions });
      }
      if (index + 1 < batches.length) {
        await new Promise(resolve => setTimeout(resolve, DELAY_MS));
      }
    }
    if (batches.length > 1) {
      await ctx.reply('Mention individual selesai: ' + participants.length + ' peserta dalam ' + batches.length + ' batch.');
    }
  }
};
