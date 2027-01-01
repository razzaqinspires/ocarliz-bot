import { getProgression, levelFromXp } from '../systems/progression/index.js';

const DAILY_XP_CAP = 300;
const EVENT_HISTORY_LIMIT = 300;

function localDayKey(timestamp, timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone || 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + '-' + values.month + '-' + values.day;
}

function dayDistance(previous, current) {
  if (!previous || !/^\d{4}-\d{2}-\d{2}$/.test(previous)) return null;
  const a = Date.parse(previous + 'T00:00:00Z');
  const b = Date.parse(current + 'T00:00:00Z');
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : null;
}

export class ProgressionRewardService {
  constructor({ databases, policyManager, inventory = null, timezone = 'UTC', logger }) {
    this.databases = databases;
    this.policyManager = policyManager;
    this.inventory = inventory;
    this.timezone = timezone;
    this.logger = logger;
    this.locks = new Map();
  }

  async award({ userId, eventId, kind = 'command', plugin = null, quality = 3, bonusPoints = 0 }) {
    if (!userId) throw new Error('Progression reward requires a user ID.');
    const key = String(userId);
    const previous = this.locks.get(key) || Promise.resolve();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    this.locks.set(key, gate);
    await previous;

    try {
      const users = this.databases.get('users');
      const user = users.get(key);
      if (!user) throw new Error('Progression user record not found.');
      const id = String(eventId || (kind + ':' + key + ':' + Date.now()));
      const rewardedEvents = Array.isArray(user.progressionRewardEvents) ? user.progressionRewardEvents : [];
      if (rewardedEvents.includes(id)) {
        return { duplicate: true, user, reward: null, progression: getProgression(user.xp || 0) };
      }

      const now = Date.now();
      const dayKey = localDayKey(now, this.timezone);
      const oldDaily = user.progressionDaily || {};
      const sameDay = oldDaily.dayKey === dayKey;
      const distance = sameDay ? 0 : dayDistance(oldDaily.dayKey, dayKey);
      const streakDays = sameDay
        ? Math.max(1, Number(oldDaily.streakDays) || 1)
        : distance === 1 ? Math.max(1, Number(oldDaily.streakDays) || 1) + 1 : 1;
      const dailyTaskCount = sameDay ? Math.max(0, Number(oldDaily.taskCount) || 0) : 0;
      const commandCounts = sameDay && oldDaily.commandCounts && typeof oldDaily.commandCounts === 'object'
        ? { ...oldDaily.commandCounts }
        : {};
      const taskKey = String(plugin?.name || kind);
      const repeatCount = Math.max(0, Number(commandCounts[taskKey]) || 0);

      const evaluated = await this.policyManager.evaluateTaskReward({
        kind,
        capabilities: plugin?.capabilities || (kind === 'ai' ? ['ai'] : []),
        complexity: plugin?.complexity || (kind === 'ai' ? 2 : 1),
        quality,
        dailyTaskCount,
        repeatCount,
        streakDays
      });

      let equipmentModifiers = { xpPct: 0, coinsPct: 0, pointsPct: 0, sources: [], activeCount: 0 };
      try {
        equipmentModifiers = this.inventory?.getRewardModifiers?.(key, now) || equipmentModifiers;
      } catch (error) {
        this.logger?.warn?.({ err: error, userId: key }, 'Equipment reward modifiers unavailable; neutral reward applied');
      }
      const applyEquipmentPercent = (value, keyName) => Math.max(0, Math.floor(
        (Math.max(0, Number(value) || 0)) * (1 + Math.max(-60, Math.min(60, Number(equipmentModifiers[keyName]) || 0)) / 100)
      ));
      const adjusted = {
        ...evaluated,
        xp: applyEquipmentPercent(evaluated.xp, 'xpPct'),
        coins: applyEquipmentPercent(evaluated.coins, 'coinsPct'),
        points: applyEquipmentPercent(Math.max(0, Number(evaluated.points) || 0) + Math.max(0, Number(bonusPoints) || 0), 'pointsPct')
      };
      const remainingDailyXp = Math.max(0, DAILY_XP_CAP - (sameDay ? Math.max(0, Number(oldDaily.xp) || 0) : 0));
      const xp = Math.min(Math.max(0, Math.floor(Number(adjusted.xp) || 0)), remainingDailyXp);
      const remainingDailyCoins = Math.max(0, 100 - (sameDay ? Math.max(0, Number(oldDaily.coins) || 0) : 0));
      const coins = Math.min(Math.max(0, Math.floor(Number(adjusted.coins) || 0)), remainingDailyCoins);
      const remainingDailyPoints = Math.max(0, 30 - (sameDay ? Math.max(0, Number(oldDaily.points) || 0) : 0));
      const points = Math.min(Math.max(0, Math.floor(Number(adjusted.points) || 0)), remainingDailyPoints);
      const previousLevel = levelFromXp(user.xp || 0).level;

      user.xp = Math.max(0, Number(user.xp) || 0) + xp;
      user.level = levelFromXp(user.xp).level;
      user.points = Math.max(0, Number(user.points) || 0) + points;
      user.lastXpReason = kind + ':' + taskKey;
      user.lastProgressionAt = now;
      user.lastProgressionReward = {
        kind,
        task: taskKey,
        xp,
        coins,
        points,
        breakdown: adjusted.breakdown || {},
        equipmentModifiers: { xpPct: equipmentModifiers.xpPct, coinsPct: equipmentModifiers.coinsPct, pointsPct: equipmentModifiers.pointsPct },
        at: now
      };
      user.progressionDaily = {
        dayKey,
        taskCount: dailyTaskCount + 1,
        xp: (sameDay ? Math.max(0, Number(oldDaily.xp) || 0) : 0) + xp,
        coins: (sameDay ? Math.max(0, Number(oldDaily.coins) || 0) : 0) + coins,
        points: (sameDay ? Math.max(0, Number(oldDaily.points) || 0) : 0) + points,
        streakDays,
        commandCounts: { ...commandCounts, [taskKey]: repeatCount + 1 }
      };
      user.progressionRewardEvents = [...rewardedEvents, id].slice(-EVENT_HISTORY_LIMIT);
      user.lastSeenAt = now;

      const economy = this.databases.get('economy');
      const wallet = economy.get(key, { coins: 0, escrow: 0 });
      await economy.set(key, { ...wallet, coins: Math.max(0, Number(wallet.coins) || 0) + coins });
      const progression = getProgression(user.xp);
      user.progressionRole = progression.role;
      await users.set(key, user);

      const reward = {
        ...adjusted,
        xp,
        coins,
        points,
        dailyXpRemaining: Math.max(0, DAILY_XP_CAP - user.progressionDaily.xp),
        equipmentModifiers,
        previousLevel,
        currentLevel: progression.level,
        levelUp: progression.level > previousLevel
      };
      this.logger?.debug?.({ userId: key, task: taskKey, reward }, 'Progression task reward applied');
      return { duplicate: false, user, reward, progression };
    } finally {
      release();
      if (this.locks.get(key) === gate) this.locks.delete(key);
    }
  }
}
