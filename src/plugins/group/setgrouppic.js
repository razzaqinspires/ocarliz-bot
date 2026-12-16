import { downloadMediaMessage } from '@whiskeysockets/baileys';

export default {
  name: 'setgrouppic', aliases: ['grouppic'], category: 'GROUP', usage: '[reply gambar]', description: 'Mengubah foto profil grup menggunakan gambar yang direply.', groupOnly: true, adminOnly: true, capabilities: ['network', 'render', 'group-mutation'], complexity: 3,
  async execute(ctx) {
    const quoted = ctx.message.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    if (!quoted?.imageMessage) return ctx.reply('Reply sebuah gambar lalu ketik .setgrouppic.');
    const quotedMessage = { key: { remoteJid: ctx.chatId, id: ctx.message.message.extendedTextMessage.contextInfo.stanzaId, participant: ctx.message.message.extendedTextMessage.contextInfo.participant }, message: quoted };
    const buffer = await downloadMediaMessage(quotedMessage, 'buffer', {}, { logger: ctx.app.logger, reuploadRequest: ctx.sock.updateMediaMessage });
    await ctx.sock.updateProfilePicture(ctx.chatId, buffer);
    await ctx.reply('Foto profil grup berhasil diperbarui.');
  }
};
