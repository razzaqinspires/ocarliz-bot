export const MAX_LEVEL = 1000;

export function normalizeXp(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, Math.floor(numeric)) : 0;
}

export function xpForLevel(level) {
  const numeric = Number(level);
  const normalizedLevel = Number.isFinite(numeric)
    ? Math.min(MAX_LEVEL, Math.max(1, Math.floor(numeric)))
    : 1;

  return Math.floor(100 * Math.pow(normalizedLevel, 1.35));
}

export function levelFromXp(xp) {
  const totalXp = normalizeXp(xp);
  let level = 1;
  let remaining = totalXp;

  while (level < MAX_LEVEL) {
    const requiredXp = xpForLevel(level);
    if (remaining < requiredXp) break;

    remaining -= requiredXp;
    level += 1;
  }

  const nextLevelXp = xpForLevel(level);
  const progress = level >= MAX_LEVEL
    ? 100
    : Number(Math.min(100, (remaining / nextLevelXp) * 100).toFixed(1));

  return {
    level,
    currentXp: remaining,
    nextLevelXp,
    progress,
    totalXp
  };
}
