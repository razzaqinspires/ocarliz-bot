import { formatDuration } from '../utils/text.js';

export function xpForLevel(level) { return Math.floor(100 * Math.pow(Math.max(1, level), 1.35)); }
export function levelFromXp(xp) {
  let level = 1;
  let remaining = Math.max(0, xp || 0);
  while (remaining >= xpForLevel(level) && level < 1000) { remaining -= xpForLevel(level); level++; }
  return { level, currentXp: remaining, nextLevelXp: xpForLevel(level), progress: Number((remaining / xpForLevel(level) * 100).toFixed(1)) };
}

export class UserService {
  constructor(databases, policyManager, logger) { this.databases = databases; this.policyManager = policyManager; this.logger = logger; }
  async ensure(userId, name = 'Pengguna') {
    const db = this.databases.get('users');
    const user = db.get(userId);
    if (user) {
      if (name && name !== 'Pengguna' && user.name !== name) { user.name = name; await db.set(userId, user); }
      return user;
    }
    const now = Date.now();
    const created = { id: userId, name, createdAt: now, lastSeenAt: now, xp: 0, level: 1, energy: 100, energyUpdatedAt: now, coins: 0, points: 0, aiCloseness: 0, aiRelationshipLevel: 1, aiMood: 'calm', totalMessages: 0, commandHits: {}, warnings: 0, bannedUntil: 0, performanceScore: 0, items: [] };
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
    user.xp = (user.xp || 0) + (decision.xp || 0);
    user.aiCloseness = Math.min(1000, (user.aiCloseness || 0) + (decision.closeness || 0));
    user.aiRelationshipLevel = Math.max(1, Math.floor(user.aiCloseness / 100) + 1);
    user.aiMood = decision.mood || user.aiMood;
    if (decision.pointDrop) user.points = (user.points || 0) + 1;
    user.level = levelFromXp(user.xp).level;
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
