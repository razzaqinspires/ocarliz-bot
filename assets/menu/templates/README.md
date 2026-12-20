# Official Ocarliz Menu PNG Variants

The menu renderer expects the owner's four original, fully composed 1536 × 864 PNG images in this folder:

- `ocarliz-menu-purple.png`
- `ocarliz-menu-red.png`
- `ocarliz-menu-green.png`
- `ocarliz-menu-cyan.png`

Each PNG is selected as a complete background with uniform random choice on every `.menu` invocation. The renderer must not redraw, tint, crop, stretch, regenerate, or overlay a substitute design. Keep the original 16:9 pixels intact.

## Coordinate reference

Canvas: 1536 × 864 px. All coordinates below refer to the source image's top-left origin.

| Region | Approximate coordinates | Treatment |
|---|---:|---|
| Corner frame and grid | full canvas | preserve as part of source image |
| Neural network emblem | center (270, 432), radius ≈ 204 | preserve |
| Status pill | x 1075, y 42, w 414, h 40 | preserve |
| Main title / identity | x 497–1047, y 345–490 | preserve |
| Catalogue panel | x 1095, y 321, w 373, h 226 | preserve |
| Lower category rail | x 170, y 716, w 1196, h 76 | preserve |
| Footer | centered x 768, y ≈ 819 | preserve |

All title text, catalogue labels, category tabs, status indicators, and visual ornamentation are already embedded in the owner's source PNGs. The runtime may append the live command directory as a normal WhatsApp text message, but it must not paint over the source image.

If one selected PNG is missing, the command sends the text directory with a clear asset warning instead of substituting a generated banner.
