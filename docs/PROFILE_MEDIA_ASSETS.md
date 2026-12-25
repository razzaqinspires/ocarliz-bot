# Ocarliz BOT — Profile Media Assets

## Install the supplied recovery package

Place \`OCARLIZ_PROFILE_FLAGSHIP_V8_RECOVERY_COMPLETE.zip\` in the repository root and run:

\`\`\`bash
npm run profile:assets:install -- ./OCARLIZ_PROFILE_FLAGSHIP_V8_RECOVERY_COMPLETE.zip
\`\`\`

The installer checks the ZIP CRC and the 181-entry inventory, validates expected media counts, extracts to staging, then atomically installs to \`assets/profile\`.

## Commands

- \`.profile\` — render the saved profile skin.
- \`.profile skin list\` — list all installed skins.
- \`.profile skin list 3\` — list only Type 3.
- \`.profile skin set 1 4\` — select Type 1 skin 4.
- \`.profile skin set 3 8\` — select Type 3 Mythic skin 8.
- \`.profile skin reset\` — reset to Type 1 default.

Selection is stored in the existing users JSON database as \`profileSkinType\` and \`profileSkinId\`.

## Actual archive inventory

The recovery archive contains 23 Type 1 PNG, 23 Type 2 PNG, 26 Type 3 Mythic GIF, one Type 4 prototype GIF, one Type 5 prototype GIF, seven static rank badges, seven animated Type 2 rank GIFs, and six font files. Type 4 and Type 5 are therefore shown as prototypes, not as 26 complete skins.

## Rendering

The existing \`@napi-rs/canvas\` dependency draws avatar, profile fields, dynamic rank badge, and XP progress using the coordinate files in the archive. Type 1 is sent as PNG. Types 2–5 are composed into MP4/H.264 through FFmpeg and sent by Baileys with \`gifPlayback: true\`. If FFmpeg is unavailable, the GIF profile falls back to its static poster when one exists.

FFmpeg must be installed and available on \`PATH\`.
