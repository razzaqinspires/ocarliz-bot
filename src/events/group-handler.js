import { safeMentionJid, resolveParticipantIdentity, isLidJid } from '../utils/jid.js';
import { levelFromXp } from '../services/user-service.js';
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
      const participant = typeof raw === 'string' ? { id: raw } : (raw || {});
      const identity = resolveParticipantIdentity(participant);
      let pn = identity.pn;
      let lid = identity.lid;

      // Baileys v7 normally supplies participantAlt beside participant in MessageKey.
      // Participant-update payloads can be strings or objects; if only a LID is
      // available, resolve it only from Baileys' already-cached LID↔PN mapping.
      if (!pn && lid) {
        try {
          pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(lid) || null;
        } catch (error) {
          this.app.logger?.debug?.({ err: error, lid }, 'Could not resolve participant LID to PN');
        }
      }
      if (pn && !lid && isLidJid(participant.id)) lid = participant.id;
      if (pn && lid) {
        const mappings = this.app.databases.get('jid-mappings');
        await mappings.set(lid, { lid, pn, observedAt: Date.now(), source: 'group-participants.update' });
        const reverseKey = 'pn:' + pn;
        const reverse = mappings.get(reverseKey, { pn, lids: [] });
        await mappings.set(reverseKey, {
          pn,
          lids: [...new Set([...(reverse.lids || []), lid])],
          observedAt: Date.now(),
          source: 'group-participants.update'
        });
      }

      // Prefer the phone-number JID for mention, profile lookup and user records.
      // Keep the LID as a fallback because WhatsApp may not expose a PN for every user.
      const jid = pn || identity.jid || lid;
      if (!jid) continue;
      const usersDb = this.app.databases.get('users');
      const user = usersDb.get(pn) || usersDb.get(lid) || usersDb.get(jid);
      const name = participant.notify || participant.pushName || participant.name || user?.name || ('@' + String(pn || jid).split('@')[0]);
      let pictureUrl = null;
      const pictureTargets = [...new Set([pn, lid, identity.jid].filter(Boolean))];
      for (const target of pictureTargets) {
        try {
          pictureUrl = await sock.profilePictureUrl(target, 'image');
          if (pictureUrl) break;
        } catch { /* Try the alternate identity; private photos are expected. */ }
      }

      const xp = Math.max(0, Number(user?.xp) || 0);
      const levelInfo = levelFromXp(xp);
      const level = levelInfo.level;
      const rank = level >= 100 ? 'SINGULARITY'
        : level >= 75 ? 'MYTHIC'
        : level >= 50 ? 'DIAMOND'
        : level >= 30 ? 'PLATINUM'
        : level >= 15 ? 'GOLD'
        : level >= 5 ? 'SILVER' : 'BRONZE';
      const cardData = {
        name,
        group: group.subject,
        pictureUrl,
        jid: pn || jid,
        level,
        rank,
        xp,
        currentXp: levelInfo.currentXp,
        nextLevelXp: levelInfo.nextLevelXp,
        progress: levelInfo.progress,
        totalMessages: user?.totalMessages || 0,
        points: user?.points || 0
      };
      // Join and departure have independent visual systems and assets.
      // The blue/cyan welcome template is never used for a leave notification.
      const image = action === 'add'
        ? await this.app.canvas.welcome({ ...cardData, action: 'add' })
        : await this.app.canvas.leave(cardData);
      const mention = safeMentionJid(pn || jid);
      const caption = action === 'add'
        ? 'Selamat datang, ' + name + '!\nSilakan baca deskripsi grup dan ikuti aturan komunitas.'
        : name + ' telah meninggalkan grup. Terima kasih atas kebersamaannya.';
      const baseUrl = this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl);
      await sendCommandMessage({
        app: this.app,
        sock,
        chatId: id,
        commandUrl: baseUrl ? baseUrl + '/commands/welcome' : undefined,
        text: caption,
        options: { image, mentions: mention ? [mention] : [] }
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
