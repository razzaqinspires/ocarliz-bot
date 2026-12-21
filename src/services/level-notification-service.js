import { sendCommandMessage } from '../core/command-context.js';
import { getProgression } from '../systems/progression/index.js';

export class LevelNotificationService {
  constructor({ databases, canvas, logger }) {
    this.databases = databases;
    this.canvas = canvas;
    this.logger = logger;
  }

  getPreference(userId) {
    return this.databases.get('user-preferences').get(userId, {
      levelNotifications: { enabled: true, mutedUntil: 0, permanent: false }
    }).levelNotifications || { enabled: true, mutedUntil: 0, permanent: false };
  }

  async setPreference(userId, preference) {
    const db = this.databases.get('user-preferences');
    const record = db.get(userId, {});
    record.levelNotifications = { ...this.getPreference(userId), ...preference, updatedAt: Date.now() };
    await db.set(userId, record);
    return record.levelNotifications;
  }

  async notify({ sock, userId, user, previousLevel, currentLevel }) {
    if (!sock || !user || !Number.isFinite(currentLevel) || currentLevel <= previousLevel) return false;
    const preference = this.getPreference(userId);
    if (preference.permanent) return false;
    if (preference.mutedUntil && preference.mutedUntil > Date.now()) return false;
    if (preference.mutedUntil && preference.mutedUntil <= Date.now()) {
      await this.setPreference(userId, { enabled: true, mutedUntil: 0, permanent: false });
    } else if (preference.enabled === false) return false;

    const targetChat = user.lastActivityChatId || userId;
    const progression = getProgression(user.xp || 0);
    const image = await this.canvas.levelUpNotification({
      name: user.name || 'Player',
      previousLevel,
      level: currentLevel,
      rank: progression.rank,
      xp: progression.xp,
      currentXp: progression.currentXp,
      nextLevelXp: progression.nextLevelXp,
      progress: progression.progress
    });
    await sendCommandMessage({
      app: { config: { botName: 'OCARLIZ BOT' }, logger: this.logger },
      sock,
      chatId: targetChat,
      message: null,
      commandUrl: undefined,
      text: [
        '*LEVEL UP DETECTED*',
        (user.name || 'Player') + ' naik dari Level ' + previousLevel + ' ke Level ' + currentLevel + '.',
        'Rank: ' + progression.rank,
        'Total XP: ' + Number(user.xp || 0).toLocaleString('id-ID'),
        '',
        'Notifikasi ini dikirim ke percakapan terakhir Anda. Anda dapat mengatur jeda notifikasi kapan saja.'
      ].join('\n'),
      options: {
        cta: false,
        image,
        footer: 'OCARLIZ BOT  •  PROGRESSION CENTER',
        quickReplies: [{ text: 'Matikan notifikasi', id: '.levelnotify mute' }]
      }
    });
    this.logger.info({ userId, previousLevel, currentLevel, targetChat }, 'Level-up notification delivered');
    return true;
  }
}
