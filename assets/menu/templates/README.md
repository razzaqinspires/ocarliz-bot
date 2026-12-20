# Ocarliz Menu — Official Original PNGs

Install the three PNG files from `ocarliz-menu-final-png.zip` supplied in the project conversation into this exact directory.

Required files:
- `ocarliz-menu-purple.png`
- `ocarliz-menu-red.png`
- `ocarliz-menu-green.png`

Each source is 1536 × 864 (16:9). Each contains the complete artwork. The random menu renderer selects one full image per `.menu` invocation. It must not generate a new layout, tint the image, crop it, stretch it, repaint embedded labels, or substitute the older SVG design.

Coordinate reference (top-left origin):
- Neural emblem: center (270, 432), radius approximately 204.
- Status pill: (1075, 42), 414 × 40.
- Catalogue panel: (1095, 321), 373 × 226.
- Main identity band: x 497–1047, y 345–490.
- Category rail: (170, 716), 1196 × 76.
- Footer center: (768, 819).

The artwork's labels and visual components are part of the image. Live command totals and the detailed command directory remain in the following regular WhatsApp text message. If assets are missing or invalid, the renderer returns no image and the bot sends the text directory with an explicit warning.

## Live text placement

The PNG artwork is the untouched background. Runtime text is rendered only into these designated clear areas:

| Dynamic information | Position / baseline | Content |
|---|---:|---|
| Main title | x 497, baseline y 450 | OCARLIZ BOT |
| Command count | x 1126, baseline y 410 | Total canonical commands |
| Category count | x 1126, baseline y 449 | Total visible categories |
| Visible entries | x 1126, baseline y 486 | Same canonical command count |
| Help hint | x 1126, baseline y 519 | /MENU and /HELP instructions |
| Seven category tabs | centers x 259, 418, 595, 774, 944, 1123, 1285; baseline y 757 | Seven categories with the highest canonical-command counts |

The menu text directory below the image lists canonical plugin command names only. Plugin aliases remain executable, but must not be counted or printed as separate entries.
