import { formatDuration } from '../utils/text.js';
import { levelFromXp, xpForLevel } from '../systems/progression/index.js';

export { levelFromXp, xpForLevel };

export class UserService {
  constructor(databases, policyManager, logger) { this.databases = databases; this.policyManager = policyManager; this.logger = logger; }
  async ensure(userId, name = 'Pengguna', aliases = []) {
    const db = this.databases.get('users');
    let user = db.get(userId);
    if (!user && Array.isArray(aliases)) {
      // Migrate a legacy LID-keyed profile to the PN key without deleting the
      // old record. This preserves progression when Baileys starts exposing PN.
      for (const alias of aliases) {
        if (!alias || alias === userId) continue;
        const legacy = db.get(alias);
        if (!legacy) continue;
        user = { ...legacy, id: userId };
        await db.set(userId, user);
        break;
      }
    }
    if (user) {
      if (name && name !== 'Pengguna' && user.name !== name) { user.name = name; await db.set(userId, user); }
      return user;
    }
    const now = Date.now();
    const created = { id: userId, name, createdAt: now, lastSeenAt: now, xp: 0, level: 1, energy: 100, energyUpdatedAt: now, coins: 0, points: 0, aiCloseness: 0, aiRelationshipLevel: 1, aiRelationshipRole: 'Orang Asing', aiTrust: 10, aiWarmth: 12, aiExtroversion: 8, aiExcitement: 8, aiIrritation: 0, aiMood: 'reserved', aiFamiliarity: 0, aiPositiveInteractions: 0, aiNegativeInteractions: 0, aiFrustrationStreak: 0, totalMessages: 0, commandHits: {}, warnings: 0, bannedUntil: 0, performanceScore: 0, items: [] };
    await db.set(userId, created);
    return created;
  }
  async reward(userId, decision, { ai = false } = {}) {
    const db = this.databases.get('users');
    const user = await this.ensure(userId);
    const now = Date.now();
    const elapsedHours = Math.max(0, (now - (user.energyUpdatedAt || now)) / 3600000);
    const regen = Math.min(100, (user.energy || 0) + elapsedHours * 4.5);
    const energy = Math.max(0, Math.min(100, regen - (decision.energyCost || 0)));
    user.energy = Number(energy.toFixed(2));
    user.energyUpdatedAt = now;
    // XP, coins and points are granted only by ProgressionRewardService after
    // a completed task has been evaluated by the worker.
    user.lastSeenAt = now;
    if (ai) user.totalMessages = (user.totalMessages || 0) + 1;
    await db.set(userId, user);
    return user;
  }
  async addXp(userId, amount, reason = 'reward') {
    const user = await this.ensure(userId);
    user.xp = (user.xp || 0) + Math.max(0, Math.floor(amount));
    user.level = levelFromXp(user.xp).level;
    user.lastXpReason = reason;
    await this.databases.get('users').set(userId, user);
    return user;
  }
  async ban(userId, durationMs = 24 * 60 * 60 * 1000) {
    const user = await this.ensure(userId);
    user.bannedUntil = Date.now() + durationMs;
    await this.databases.get('users').set(userId, user);
    return user.bannedUntil;
  }
  async getStatus(userId) {
    const user = await this.ensure(userId);
    if (user.bannedUntil && user.bannedUntil <= Date.now()) {
      user.bannedUntil = 0; user.warnings = 0;
      await this.databases.get('users').set(userId, user);
    }
    return { ...user, banRemaining: user.bannedUntil > Date.now() ? formatDuration(user.bannedUntil - Date.now()) : null, levelInfo: levelFromXp(user.xp) };
  }
}
