const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function evaluateTaskReward({
  kind = 'command',
  capabilities = [],
  complexity = 1,
  quality = 3,
  dailyTaskCount = 0,
  repeatCount = 0,
  streakDays = 1
} = {}) {
  const caps = new Set(Array.isArray(capabilities) ? capabilities : []);
  const normalizedComplexity = clamp(Number(complexity) || 1, 1, 5);
  const normalizedQuality = clamp(Number(quality) || 3, 1, 5);
  const taskIndex = Math.max(0, Math.floor(Number(dailyTaskCount) || 0));
  const repeats = Math.max(0, Math.floor(Number(repeatCount) || 0));
  const streak = Math.max(1, Math.floor(Number(streakDays) || 1));

  const baseXp = 4 + normalizedComplexity * 2;
  const capabilityBonus = [
    ['network', 2],
    ['render', 3],
    ['database-heavy', 2],
    ['performance', 4],
    ['ai', 3],
    ['web-sync', 2],
    ['group-mutation', 2]
  ].reduce((total, [capability, value]) => total + (caps.has(capability) ? value : 0), 0);
  const qualityBonus = Math.max(0, normalizedQuality - 3) * 2;
  const firstTaskBonus = taskIndex === 0 ? 10 : 0;
  const milestoneBonus = taskIndex > 0 && (taskIndex + 1) % 5 === 0 ? 8 : 0;
  const streakBonus = streak >= 30 ? 15 : streak >= 7 ? 8 : streak >= 3 ? 4 : 0;
  const repeatMultiplier = repeats <= 2 ? 1 : Math.max(0.25, 1 - (repeats - 2) * 0.15);

  const rawXp = Math.floor((baseXp + capabilityBonus + qualityBonus) * repeatMultiplier
    + firstTaskBonus + milestoneBonus + streakBonus);
  const xp = Math.max(1, rawXp);
  const coins = Math.max(1, Math.floor(xp / 5));
  const points = (milestoneBonus > 0 ? 1 : 0) + (streak >= 7 && taskIndex === 0 ? 1 : 0);

  return {
    kind,
    xp,
    coins,
    points,
    breakdown: {
      baseXp,
      capabilityBonus,
      qualityBonus,
      firstTaskBonus,
      milestoneBonus,
      streakBonus,
      repeatMultiplier: Number(repeatMultiplier.toFixed(2))
    },
    evaluatedAt: Date.now(),
    agent: 'ocarliz-progression-worker',
    version: 1
  };
}
