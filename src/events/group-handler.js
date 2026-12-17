import { safeMentionJid } from '../utils/jid.js';
import { sendCommandMessage } from '../core/command-context.js';

export class GroupEventHandler {
  constructor(app) { this.app = app; }
  async participantsUpdate(sock, update) {
    const { id, action, participants = [] } = update || {};
    if (!id) return;
    let group = this.app.groups.get(id);
    if (!group) group = await this.app.groups.ensure(sock, id);
    await this.app.groups.updateParticipants(id, action, participants);
    group = this.app.groups.get(id) || group;
    if (!group?.welcome || !['add', 'remove', 'leave'].includes(action)) return;
    for (const raw of participants) {
      const participant = typeof raw === 'string' ? { id: raw } : raw;
      const jid = participant.id || participant.lid || participant.phoneNumber || participant.participantPn || participant.participantAlt;
      if (!jid) continue;
      const lid = participant.lid || (String(participant.id || '').endsWith('@lid') ? participant.id : null);
      const pn = participant.participantPn || participant.phoneNumber || (String(participant.id || '').endsWith('@s.whatsapp.net') ? participant.id : null);
      if (pn && lid) await this.app.databases.get('jid-mappings').set(lid, { lid, pn, observedAt: Date.now(), source: 'group-participants.update' });
      const user = this.app.databases.get('users').get(jid) || this.app.databases.get('users').get(participant.id);
      const name = participant.notify || participant.pushName || participant.name || user?.name || `@${String(jid).split('@')[0]}`;
      let pictureUrl = null;
      try { pictureUrl = await sock.profilePictureUrl(jid, 'image'); } catch { /* user may hide their profile photo */ }
      const image = await this.app.canvas.welcome({ name, group: group.subject, action, pictureUrl });
      const caption = action === 'add' ? `Selamat datang, ${name}!\nSilakan baca deskripsi grup dan ikuti aturan komunitas.` : `${name} telah meninggalkan grup. Terima kasih atas kebersamaannya.`;
      const baseUrl = this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl);
      await sendCommandMessage({
        app: this.app,
        sock,
        chatId: id,
        commandUrl: baseUrl ? baseUrl + '/commands/welcome' : undefined,
        text: caption,
        options: { image }
      });
    }
  }
  async groupsUpdate(updates) {
    for (const update of updates || []) {
      const group = this.app.groups.get(update.id);
      if (!group) continue;
      if (update.subject !== undefined) group.subject = update.subject;
      if (update.desc !== undefined) group.desc = update.desc;
      if (update.announce !== undefined) group.announce = update.announce;
      if (update.restrict !== undefined) group.restrict = update.restrict;
      group.lastMetadataUpdateAt = Date.now();
      await this.app.groups.save(group);
    }
  }
}
