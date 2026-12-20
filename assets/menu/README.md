# Ocarliz Menu Visual Assets

This folder owns the official 16:9 menu composition used by `.menu` and its randomized color themes.

## Asset
- `template.svg`: 1536 × 864 vector background, used as the fixed composition layer.
- The source reference set supplied by the project owner contains four visual families: violet, ember/red-orange, mint/green, and cyan/blue. Runtime theme selection changes only the color treatment; it must not reposition or resize the composition.

## Coordinate map (1536 × 864 canvas)
| Element | Reference coordinates | Notes |
|---|---:|---|
| Full canvas | 0, 0 → 1536, 864 | 16:9 landscape |
| Neural core | center (270, 432), outer radius ≈ 204 | Keep entirely in left third |
| Main title lane | x 497; title baseline y 449 | Main typography remains in center lane |
| Main subtitle | x 497; baseline y 488 | Below title |
| Accent underline | x 498–1038; y 520–531 | Separates title from dynamic greeting |
| Catalogue panel | x 1096, y 321, w 372, h 226 | Right-side information panel |
| Category rail | x 171, y 718, w 1194, h 72 | Seven category slots |
| Rail footer | center x 768, baseline y 820 | Footer remains centered |

## Runtime overlay anchors
- Catalogue text: x ≈ 1125; baselines around y 410, 445, and 471.
- Greeting/owner line: x ≈ 497; baselines around y 565 and 596.
- Category chips: seven equal slots inside the rail, aligned to its inner rectangle.
- Operational status pill remains in the upper-right header.

## Rules
1. Always render at 1536 × 864. Scale only if a future output target explicitly requires it.
2. Keep the neural core, title lane, catalogue panel, category rail, corner marks, and grid fixed.
3. Randomize only among the four approved palettes. Never randomize layout geometry.
4. Keep all user-, bot-, category-, and command-specific copy in the runtime overlay; do not bake it into the background.
5. If this asset cannot load, fail visibly in tests and use the same composition's vector fallback—not the unrelated generic dashboard renderer.
