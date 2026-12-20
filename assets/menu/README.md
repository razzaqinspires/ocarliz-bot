# Ocarliz Menu Visual Assets

This folder owns the fixed visual composition used by `.menu` and randomized menu color variants.

## Canonical user reference

The project owner's approved reference is a 1536 × 864 (16:9) image. It must be used as the actual background asset, not redrawn, regenerated, or replaced with a different layout.

Expected repository asset path: `assets/menu/reference-original.png`

The image currently attached in the design conversation is the source of truth. Preserve its pixel composition and dimensions. Do not crop, stretch, add new decorative geometry, or regenerate the neural emblem. Dynamic text may be drawn only in the designated live-text areas described below.

## Coordinate map — 1536 × 864

Coordinates are measured from the top-left corner of the reference image.

| Element | Coordinates | Runtime rule |
|---|---:|---|
| Canvas | 1536 × 864 | Render at native dimensions; scale uniformly only for delivery |
| Corner frame and grid | Full canvas | Static; never redraw or move |
| Neural emblem | center (270, 432), outer radius ≈ 204 | Static image; no overlay text |
| Top status pill | x 1075, y 42, w 414, h 40 | Keep status text within the pill |
| Catalogue panel | x 1095, y 321, w 373, h 226 | Dynamic command count, category count, visible entries |
| Catalogue text inset | x 1126 | Align all three lines to this left edge |
| Accent divider | x 498–1047, y ≈ 518 | Static image |
| Welcome line | x 498, baseline ≈ 566 | Dynamic user greeting |
| Owner/time line | x 498, baseline ≈ 596 | Dynamic owner and local timestamp |
| Category rail outer frame | x 170, y 716, w 1196, h 76 | Static image |
| Category tabs | x ≈ 181–1355, y ≈ 706–741 | Seven slots; dynamic labels only |
| Footer | center x 768, baseline ≈ 819 | Dynamic operational status |

## Random themes

Random mode may change only the color treatment (for example violet, ember, mint, or cyan) if the owner explicitly enables palette variants. The source composition, element positions, sizes, linework, typography placement, and spacing remain fixed. Prefer a non-destructive tint/overlay that does not obscure text or weaken contrast. The default menu must use the reference image's original palette.

## Implementation requirements

1. Use `reference-original.png` as the canonical background for both `.menu` and random menu variants.
2. Do not use the legacy `template.svg` as a substitute for the approved image.
3. Keep all dynamic data in a transparent runtime overlay; never bake user names, timestamps, command totals, or category labels into the source image.
4. Preserve the source aspect ratio. Never stretch to fit.
5. If the canonical PNG is missing, fail with a clear asset error rather than silently rendering a different design.
6. Keep this file as the coordinate/specification reference for future renderer changes.
