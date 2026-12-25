import { levelFromXp } from './xp.js';
import { rankDetailsForLevel } from './rank.js';

export { MAX_LEVEL, normalizeXp, xpForLevel, levelFromXp } from './xp.js';
export { RANK_TIERS, rankDetailsForLevel, rankForLevel } from './rank.js';

export function getProgression(xp) {
  const levelInfo = levelFromXp(xp);
  const rankInfo = rankDetailsForLevel(levelInfo.level);

  return {
    ...levelInfo,
    xp: levelInfo.totalXp,
    rank: rankInfo.name,
    role: rankInfo.title,
    rankInfo
  };
}
