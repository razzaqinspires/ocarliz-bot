import { sendCommandMessage } from '../core/command-context.js';

const ITEMS = [
  { name: 'Quantum Shard', rarity: 'rare', points: 5 },
  { name: 'Nebula Core', rarity: 'epic', points: 12 },
  { name: 'Stellar Fragment', rarity: 'common', points: 2 },
  { name: 'Aurora Crystal', rarity: 'uncommon', points: 3 },
  { name: 'Singularity Relic', rarity: 'legendary', points: 25 }
];

export class ItemDropScheduler {
  constructor({ app, databases, groups, canvas, config, logger }) {
    this.app = app; this.databases = databases; this.groups = groups; this.canvas = canvas; this.config = config; this.logger = logger; this.timer = null;
  }
  start(getSockets) {
    this.timer = setInterval(() => this.tick(getSockets()).catch(error => this.logger.error({ err: error }, 'Item drop scheduler failed')), 60_000);
    this.timer.unref?.();
  }
  async tick(sockets) {
    const groups = this.databases.get('group-metadata').entries();
    if (!groups.length) return;
    for (const [jid, record] of groups) {
      if (record.botMuted || record.activeDrop || !record.nextDropAt || Date.now() < record.nextDropAt) continue;
      const item = ITEMS[Math.floor(Math.random() * ITEMS.length)];
      record.activeDrop = { ...item, id: `${Date.now()}-${Math.random().toString(36).slice(2,7)}`, droppedAt: Date.now(), expiresAt: Date.now() + 10 * 60 * 1000, claimedBy: null };
      record.nextDropAt = Date.now() + (6 + Math.floor(Math.random() * 12)) * 60 * 60 * 1000;
      await this.groups.save(record);
      const sock = sockets.find(candidate => candidate.user);
      if (!sock) continue;
      try {
        const image = await this.canvas.itemDrop({ item: item.name, group: record.subject, rarity: item.rarity });
        const baseUrl = this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.config.publicBaseUrl);
        await sendCommandMessage({
          app: this.app,
          sock,
          chatId: jid,
          commandUrl: baseUrl ? baseUrl + '/commands/claim' : undefined,
          text: `ITEM DROP: ${item.name}\nRarity: ${item.rarity}\nReward: ${item.points} poin\nGunakan .claim sebelum ${new Date(record.activeDrop.expiresAt).toLocaleTimeString('id-ID', { timeZone: this.config.timezone })}.`,
          options: { image, quickReplies: [{ text: 'Klaim item', id: '.claim' }] }
        });
      } catch (error) { this.logger.warn({ jid, err: error }, 'Item drop notification failed'); }
    }
  }
  close() { clearInterval(this.timer); }
}
