import { levelFromXp } from './user-service.js';

export class LeaderboardService {
  constructor(databases) { this.databases = databases; }
  topUsers(limit = 10) {
    return this.databases.get('users').values().sort((a,b) => (b.xp || 0) - (a.xp || 0)).slice(0, limit).map((user, index) => ({ rank: index + 1, id: user.id, name: user.name, xp: user.xp || 0, level: levelFromXp(user.xp || 0).level, coins: this.databases.get('economy').get(user.id, { coins: user.coins || 0 }).coins || 0 }));
  }
  topCommands(limit = 15) {
    return this.databases.get('command-stats').entries().map(([name, data]) => ({ name, hits: data.hits || 0, users: Object.keys(data.users || {}).length })).sort((a,b) => b.hits - a.hits).slice(0, limit);
  }
  async hit(command, userId) {
    const db = this.databases.get('command-stats');
    const record = db.get(command, { hits: 0, users: {}, lastUsedAt: 0 });
    record.hits++;
    record.users[userId] = (record.users[userId] || 0) + 1;
    record.lastUsedAt = Date.now();
    await db.set(command, record);
    const users = this.databases.get('users');
    const user = users.get(userId);
    if (user) { user.commandHits ||= {}; user.commandHits[command] = (user.commandHits[command] || 0) + 1; user.lastSeenAt = Date.now(); await users.set(userId, user); }
    return record;
  }
}
