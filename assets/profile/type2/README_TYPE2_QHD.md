# OCARLIZ BOT — TYPE 2 XP TRACK REPAIR

All 23 Type 2 profile backgrounds have been rebuilt around one consistent XP track.

## What was wrong
The previous export left part of the original colored XP fill visible and placed a second rounded dark patch underneath it. This created a split/stacked appearance and looked like a damaged bar.

## What changed
- Removed the old static sample fill and its glow.
- Removed the misplaced second capsule.
- Rebuilt one continuous beveled XP track with a dark empty interior.
- Kept all 23 skin themes and the existing compact icon rows.
- The track is empty in every PNG; Canvas draws the live fill at runtime.
- QHD background size remains 2560×1440.

## Type 2 XP coordinates (QHD)
- Outer frame: `x=665, y=586, width=1725, height=68`
- Inner track: polygon in `coordinates_type2.json`
- Text baseline: `y=630`
- Fill direction: left to right

## Dynamic fill
Use `type2-xp-rank-renderer.js`:
```js
import {
  drawType2XpProgress,
  drawType2RankBadge,
  loadType2RankBadge
} from './type2-xp-rank-renderer.js';

const { image: badge } = await loadType2RankBadge(profile.level, rankBadgeDirectory);
drawType2RankBadge(ctx, badge);

drawType2XpProgress(ctx, {
  currentXp: profile.currentLevelXp,
  requiredXp: profile.xpToNextLevel,
  level: profile.level,
  accent: '#29c9e8'
});
```

Important: `currentXp` should represent XP earned within the current level, not lifetime XP, unless your progression model explicitly uses lifetime thresholds.

## Included
- 23 fixed Type 2 QHD profile templates.
- Shared coordinates and catalog JSON.
- Renderer helper for live XP progress and rank badge overlay.
- Preview contact sheet.
