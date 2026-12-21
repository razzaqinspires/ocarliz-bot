export const RANK_TIERS = Object.freeze([
  Object.freeze({ name: 'BRONZE', minLevel: 1 }),
  Object.freeze({ name: 'SILVER', minLevel: 5 }),
  Object.freeze({ name: 'GOLD', minLevel: 15 }),
  Object.freeze({ name: 'PLATINUM', minLevel: 30 }),
  Object.freeze({ name: 'DIAMOND', minLevel: 50 }),
  Object.freeze({ name: 'MYTHIC', minLevel: 75 }),
  Object.freeze({ name: 'SINGULARITY', minLevel: 100 })
]);

function normalizeLevel(level) {
  const numeric = Number(level);
  return Number.isFinite(numeric) ? Math.max(1, Math.floor(numeric)) : 1;
}

export function rankDetailsForLevel(level) {
  const normalizedLevel = normalizeLevel(level);
  let currentIndex = 0;

  for (let index = 1; index < RANK_TIERS.length; index += 1) {
    if (normalizedLevel < RANK_TIERS[index].minLevel) break;
    currentIndex = index;
  }

  const current = RANK_TIERS[currentIndex];
  const next = RANK_TIERS[currentIndex + 1] || null;

  return {
    name: current.name,
    minLevel: current.minLevel,
    maxLevel: next ? next.minLevel - 1 : null,
    nextRank: next?.name || null,
    nextRankLevel: next?.minLevel || null
  };
}

export function rankForLevel(level) {
  return rankDetailsForLevel(level).name;
}
