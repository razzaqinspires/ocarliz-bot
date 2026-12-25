# OCARLIZ Store, Loadout & Bank

## Menu shortcuts

The main \`.menu\` response exposes a WhatsApp list button with three destinations:
- Store: \`.store\`
- Upgrade Premium: \`.upgrade\` (alias of the existing \`.premium\` payment flow)
- Loadout: \`.loadout\`

The premium checkout remains based on the configured DANA/OVO/GoPay/ShopeePay/Bank payment methods and owner review. Store purchases do not create real-money invoices.

## Starter cosmetics

Every user receives these three free skins automatically the first time they open Store, Loadout or Profile:
- T1-01 — Cyberpunk Nexus
- T1-02 — Aurora Glass
- T2-11 — Frostborne

Starter ownership is stored on the user record in \`ownedProfileSkins\`. Existing equipped profile skins are grandfathered into the inventory, so deployment does not lock a user's current profile.

## Store price list

| Family | Tier | Price |
|---|---|---:|
| Type 1 #03–12 | Standard | 350 coins |
| Type 1 #13–16 | Premium | 900 coins |
| Type 1 #17–23 | Special | 1,600 coins |
| Type 2 #12–15 | Standard | 1,200 coins |
| Type 2 #03–10, #16, #18–22 | Premium | 2,600 coins |
| Type 2 #01, #02, #17, #23 | Legendary | 4,500 coins |
| Type 3 #01–08 | Mythic | 6,000 coins |
| Type 3 #09–18 | Mythic | 7,000 coins |
| Type 3 #19–25 | Mythic | 8,500 coins |
| Type 3 #26 Singularity Crown | Mythic · Singularity | 10,500 coins |
| Type 4 prototype | Ascendant Prototype | 14,000 coins |
| Type 5 prototype | Singularity Prototype | 18,000 coins |

Prices are internal design values, not cash exchange rates. They rise with tier, animation, exclusivity and the prototype/flagship status. Only the three starter SKUs are free; all other listed products are paid with wallet coins.

## Commands

- \`.store\` — Store landing page, wallet balance and category list.
- \`.store list 1\` — Type 1 catalogue.
- \`.store list 2 2\` — Type 2 catalogue, page 2.
- \`.store buy T1-03\` — purchase a skin using wallet coins.
- \`.store history\` — the user's Store purchase history.
- \`.loadout\` — inventory and equipped skin.
- \`.loadout equip T2-11\` — equip an owned skin.
- \`.loadout equip 1 3\` — alternative type/number syntax.
- \`.loadout reset\` — equip the first free starter skin.
- \`.profile\` — render the active profile skin.
- \`.upgrade\` / \`.premium\` — existing paid membership and payment flow.
- \`.bank\` — wallet and savings balance.
- \`.bank deposit 500\` — move 500 wallet coins into personal savings.
- \`.bank withdraw 500\` — move 500 personal savings coins back to wallet.
- \`.bank history\` — bank account movements.
- \`.bank treasury\` — owner-only Store treasury and revenue ledger.

## Coin accounting

The economy wallet remains the spendable balance. Personal savings are stored separately in the new \`bank\` database. Deposits move coins from wallet to the user's savings; withdrawals reverse the transfer. No interest or transfer fee is applied.

Store checkout debits wallet coins and credits the bot's Store treasury. Every movement receives a transaction ID and an idempotency marker in the economy wallet. Store grants are recorded in \`ownedProfileSkins\`; a charged-but-not-yet-granted purchase is recovered during startup or before a retry. This protects against duplicate debits following a repeated message or process interruption.

Loadout replies include a generated 16:9 landscape preview image and an interactive owned-skin selector. Profile cards use the coordinate JSON safe areas so labels and values stay clear of template icons. If WhatsApp does not expose a profile-picture URL or the image cannot be fetched, the renderer draws a consistent generated avatar placeholder rather than leaving the avatar frame empty. Font preference is stored on the user's record and applied to every profile template family.

The treasury is a coin ledger, not a real-money payment account. Real-money Premium invoices continue to use the existing \`premium-orders\` and \`payment-config\` services.

## Loadout card assets

The loadout preview uses the separate visual bundle supplied as `ocarliz_loadout_lengkap_bundle-v5.zip`. Copy the ZIP into the repository root, then install it with:

```bash
npm run loadout:assets:install -- "./ocarliz_loadout_lengkap_bundle-v5.zip"
```

The installer validates the ZIP entries, path safety, and 2688×1512 coordinate canvas before atomically placing the media in `assets/profile/loadout-ui`. It does not replace profile skins, font files, or Type 1–5 catalogues. The renderer scales the supplied coordinates to a 1600×900 WhatsApp image, displays the equipped skin without cropping, renders six metadata cards, and shows up to five owned-skin thumbnails. The existing WhatsApp list selector continues to handle selection across the full inventory.
