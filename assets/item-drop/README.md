# OCARLIZ BOT — Item Drop Assets v1.0

- `data/item_drop.json`: complete 200-item catalog.
- `data/rarity-tiers.json`: rarity probabilities, point ranges, quality values, and UI colors.
- `templates/item-drop-notification-background.svg`: blank 1920×1080 landscape shell; central portal, three statistic panels, and footer timer are empty.
- `icons/itm_001.png` … `icons/itm_200.png`: transparent 512×512 PNGs rendered by the generator.
- `item-icons-atlas.png`: 10×20 sprite atlas rendered by the generator.

Run `npm run assets:item-drop:generate` to create the PNG assets.

Rarity counts: Common 80, Uncommon 50, Rare 30, Epic 20, Legendary 15, Mythic 5. Tier weights are 50/25/13/7/4/1 percent. Claim point/quality buffs pass through ProgressionRewardService; its daily cap is unchanged. Catalog attributes are not active combat stats.
