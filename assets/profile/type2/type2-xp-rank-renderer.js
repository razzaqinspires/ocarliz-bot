/**
 * Ocarliz BOT — Type 2 XP + Rank renderer
 * Node.js ESM with @napi-rs/canvas.
 *
 * The Type 2 PNG includes one EMPTY XP track. This module paints live XP
 * progress and overlays one dynamic rank badge.
 */
import path from 'node:path';
import { loadImage, Path2D } from '@napi-rs/canvas';

export const TYPE2_CANVAS = Object.freeze({ width: 2560, height: 1440 });

export const RANK_TIERS = Object.freeze([
  Object.freeze({ name: 'BRONZE', minLevel: 1, file: 'bronze.png' }),
  Object.freeze({ name: 'SILVER', minLevel: 5, file: 'silver.png' }),
  Object.freeze({ name: 'GOLD', minLevel: 15, file: 'gold.png' }),
  Object.freeze({ name: 'PLATINUM', minLevel: 30, file: 'platinum.png' }),
  Object.freeze({ name: 'DIAMOND', minLevel: 50, file: 'diamond.png' }),
  Object.freeze({ name: 'MYTHIC', minLevel: 75, file: 'mythic.png' }),
  Object.freeze({ name: 'SINGULARITY', minLevel: 100, file: 'singularity.png' })
]);

export const TYPE2_XP_GEOMETRY = Object.freeze({
  inner: Object.freeze([
    [718, 600], [2332, 600], [2365, 620],
    [2332, 640], [718, 640], [690, 620]
  ]),
  rankBadge: Object.freeze({ x: 696, y: 480, width: 208, height: 125 }),
  label: Object.freeze({ x: 1527, y: 620, maxWidth: 1280 })
});

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function getRankTier(level) {
  const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
  for (let i = RANK_TIERS.length - 1; i >= 0; i -= 1) {
    if (safeLevel >= RANK_TIERS[i].minLevel) return RANK_TIERS[i];
  }
  return RANK_TIERS[0];
}

export async function loadType2RankBadge(level, rankBadgeDirectory) {
  if (!rankBadgeDirectory) {
    throw new TypeError('rankBadgeDirectory is required.');
  }
  const tier = getRankTier(level);
  const badgePath = path.resolve(rankBadgeDirectory, tier.file);
  return { tier, badgePath, image: await loadImage(badgePath) };
}

/** Draw one transparent rank icon into the fixed Type 2 rank slot. */
export function drawType2RankBadge(ctx, badgeImage, options = {}) {
  if (!ctx || !badgeImage) throw new TypeError('ctx and badgeImage are required.');

  const box = { ...TYPE2_XP_GEOMETRY.rankBadge, ...options };
  const sourceRatio = badgeImage.width / badgeImage.height;
  const boxRatio = box.width / box.height;
  let width = box.width;
  let height = box.height;

  if (sourceRatio > boxRatio) height = width / sourceRatio;
  else width = height * sourceRatio;

  ctx.drawImage(
    badgeImage,
    box.x + (box.width - width) / 2,
    box.y + (box.height - height) / 2,
    width,
    height
  );
}

/**
 * Paint the live XP fill and label into the repaired empty track.
 * currentXp = earned XP within the current level.
 * requiredXp = amount needed to reach the next level.
 */
export function drawType2XpProgress(ctx, {
  currentXp = 0,
  requiredXp = 1,
  level = 1,
  accent = '#29c9e8',
  endColor = '#f3d8ff',
  textColor = '#f4f8ff',
  showLabel = true,
  label = null,
  font = 'bold 30px sans-serif'
} = {}) {
  if (!ctx) throw new TypeError('Canvas context is required.');

  const current = Math.max(0, Number(currentXp) || 0);
  const required = Math.max(1, Number(requiredXp) || 1);
  const ratio = clamp(current / required, 0, 1);
  const p = TYPE2_XP_GEOMETRY.inner;

  const clipPath = new Path2D();
  clipPath.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i += 1) clipPath.lineTo(p[i][0], p[i][1]);
  clipPath.closePath();

  ctx.save();
  ctx.clip(clipPath);

  // Reset the track interior each render to avoid trails if a canvas is reused.
  ctx.fillStyle = '#060d1e';
  ctx.fillRect(680, 596, 1700, 50);

  const fillWidth = Math.max(0, (2365 - 690) * ratio);
  if (fillWidth > 0) {
    const gradient = ctx.createLinearGradient(690, 0, 690 + fillWidth, 0);
    gradient.addColorStop(0, accent);
    gradient.addColorStop(1, endColor);
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
    ctx.fillStyle = gradient;
    ctx.fillRect(690, 600, fillWidth, 40);
  }

  ctx.restore();

  if (showLabel) {
    const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
    const text = label ?? `XP ${Math.round(current).toLocaleString('en-US')} / ${Math.round(required).toLocaleString('en-US')}  •  LEVEL ${safeLevel}`;
    ctx.save();
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.86)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
    ctx.shadowBlur = 5;
    ctx.strokeText(text, TYPE2_XP_GEOMETRY.label.x, TYPE2_XP_GEOMETRY.label.y, TYPE2_XP_GEOMETRY.label.maxWidth);
    ctx.fillStyle = textColor;
    ctx.fillText(text, TYPE2_XP_GEOMETRY.label.x, TYPE2_XP_GEOMETRY.label.y, TYPE2_XP_GEOMETRY.label.maxWidth);
    ctx.restore();
  }

  return { ratio, percent: ratio * 100 };
}
