# Official Ocarliz Menu PNG Variants

The menu renderer uses exactly three owner-supplied PNG files in this folder:

- `ocarliz-menu-purple.png`
- `ocarliz-menu-red.png`
- `ocarliz-menu-green.png`

All files are 1536 × 864 (16:9). On each `.menu` invocation, the bot selects one of the three images uniformly at random and sends the image as-is. The renderer does not redraw, tint, crop, stretch, regenerate, or overlay substitute artwork.

## Coordinate reference

Coordinates use the original image's top-left corner as origin.

| Region | Position | Treatment |
|---|---:|---|
| Canvas | 1536 × 864 | Preserve native aspect ratio |
| Neural emblem | center (270, 432), radius ≈ 204 | Embedded in image |
| Status pill | x 1075, y 42, 414 × 40 | Embedded in image |
| Catalogue panel | x 1095, y 321, 373 × 226 | Embedded in image |
| Main identity area | x 497–1047, y 345–490 | Embedded in image |
| Category rail | x 170, y 716, 1196 × 76 | Embedded in image |
| Footer | center x 768, y ≈ 819 | Embedded in image |

The command directory is sent as a regular WhatsApp text message after the banner. It must not paint text over these final composed images. If a PNG is missing, the command may send the text directory with an asset warning; it must never generate a substitute design.
