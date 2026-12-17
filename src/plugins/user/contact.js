import { isPnJid, jidNumber } from '../../utils/jid.js';

export default {
  name: 'contact', aliases: ['kontak'], category: 'USER', usage: '[optin|optout|status]', description: 'Mengatur persetujuan penyimpanan kontak agar dapat muncul dalam fitur cari teman.', capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    const action = (ctx.args[0] || 'status').toLowerCase();
    const db = ctx.app.databases.get('contacts');
    if (action === 'optout') { await db.delete(ctx.senderId); return ctx.reply('Persetujuan kontak dicabut. Data nomor yang tersimpan untuk fitur cari teman telah dihapus.', { quickReplies: [{ text: 'Daftar lagi', id: '.contact optin' }] }); }
    if (action === 'optin') {
      if (ctx.serialized.isGroup) return ctx.reply('Untuk persetujuan kontak, gunakan perintah ini di chat pribadi dengan bot.');
      if (!ctx.serialized.senderPn || !isPnJid(ctx.serialized.senderPn)) return ctx.reply('Nomor telepon tidak tersedia pada metadata pesan ini. Saya tidak akan menebak nomor dari LID.');
      const contact = { jid: ctx.senderId, phoneJid: ctx.serialized.senderPn, phone: jidNumber(ctx.serialized.senderPn), name: ctx.senderName, optIn: true, updatedAt: Date.now() };
      await db.set(ctx.senderId, contact);
      return ctx.reply('Kontak Anda terdaftar dengan persetujuan eksplisit. Anda dapat mencabutnya kapan saja.', { quickReplies: [{ text: 'Cabut persetujuan', id: '.contact optout' }] });
    }
    const current = db.get(ctx.senderId);
    await ctx.reply(`Status kontak: ${current?.optIn ? 'OPT-IN aktif' : 'belum ikut serta'}.`, { quickReplies: current?.optIn ? [{ text: 'Cabut persetujuan', id: '.contact optout' }] : [{ text: 'Daftar kontak', id: '.contact optin' }] });
  }
};
