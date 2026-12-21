# OCARLIZ BOT — Project State

Last updated: 2026-12-20
Repository: https://github.com/razzaqinspires/ocarliz-bot
Target branch: main
Base commit: 1bb5480c773c95cad0db18ee2b22565be0c8f3e9

## NEXORA Instagram CLI integration

### Implemented
- Optional local NEXORA service; disabled by default and requires private root configuration.
- Owner-only `.nexoraig` commands: status, terminal login instructions, doctor, Permission Gate status/enable/disable, queue status, one-shot dry-run and recurring dry-run Autopilot.
- CLI execution uses spawn with shell disabled, root validation, command allowlists, bounded output, timeouts and one concurrent process.
- Instagram passwords and challenge codes remain in the NEXORA terminal.
- WhatsApp Autopilot is dry-run only and never publishes to Instagram.
- Shared carousel sender normalizes card text, URLs, thumbnails and native-flow buttons for Instagram, YouTube and Google Search.

### Boundaries
- `.igsearch` remains public search-engine indexing; authenticated Instagram search remains within NEXORA.
- NEXORA dry-run may download and process explicitly permitted media and create local pending_approval jobs, but does not publish.
- Permission bypass is not creator consent.
- No real Instagram publication was performed.

### Changed files
- src/core/application.js
- src/core/config.js
- config.local.example.js
- src/core/command-context.js
- src/services/nexora-instagram-service.js
- src/plugins/user/nexoraig.js
- test/nexora-instagram-service.test.js
- test/search-carousel.test.js
- README.md
- PROJECT_STATE.md

### Verification
- Pending GitHub Actions CI for the implementation commit.
- Target-host Instagram login and WhatsApp client rendering are not verified by offline tests.

## Carousel text sanitizer correction — 20 December 2026

- Root cause: title/subtitle normalization used an over-escaped character class, which matched literal backslashes and the letters `r` and `n`; ordinary words therefore lost those letters.
- Corrected both normalizers in `src/core/command-context.js` to use `/[\\r\\n]+/g`, replacing actual CR/LF sequences only.
- Commit: `41420d8aff3d65830a62b1c65176988d8bd9d444`.
- Verified the updated source on GitHub contains the corrected regex in both title and subtitle paths.
- Automated Actions run was not returned for this commit; local Termux `npm test` and `npm run check` remain pending. Do not mark the full suite as passed until the user runs them.
## Owner menu visibility correction — 20 December 2026

- Root cause: `nexoraig` was registered with `hidden: true`, so the menu excluded it for all users unless separately allowlisted.
- Changed the plugin to visible while retaining `ownerOnly: true`; non-owners still do not receive it in their menu or gain access.
- Added explicit menu entries for status, login, doctor, Permission Gate status/enable/disable, queue, once, and Autopilot status/start/stop.
- Updated the menu renderer to display validated multi-word command paths, e.g. `.nexoraig permission status`.
- Updated README command documentation.
- Code commits: `d992cfa192a73940984e43c0b412c7708aa39166` (plugin) and `03f6122e3682932f35bc1af93d3a42e8b91331d2` (menu).
- Pending: run `npm run check` and `npm test` on Termux and verify the owner `.menu` output. No Instagram publishing performed.

## Progression system structure — 21 December 2026

- Created `src/systems/progression/` as the single source of truth for progression logic.
- `xp.js` owns XP normalization, per-level thresholds, level calculation, and progress percentage.
- `rank.js` owns the BRONZE → SINGULARITY rank thresholds and next-rank milestone metadata.
- `index.js` exports the unified `getProgression(xp)` resolver.
- Migrated user profile, status, menu, group welcome/leave cards, level-up notifications, event handlers, and leaderboard consumers to the shared module.
- Preserved `UserService` exports and `app.rankForLevel()` as compatibility interfaces.
- Added rank tier names to status and leaderboard visual/text output.
- Added unit coverage in `test/progression.test.js`.
- Work is isolated on `feature/progression-system-structure`; `main` was not changed.
- Pending verification: run `npm run check` and `npm test` on the Termux checkout. Runtime WhatsApp rendering has not been verified.


## Cloudflare-native speed test — 21 December 2026

- Replaced the optional `speedtest-net` / Ookla package with Node.js native Fetch and Cloudflare Network Quality measurement endpoints.
- Preserved the owner-only `.dashboard speedtest` command and the existing dashboard result fields: download Mbps, upload Mbps, latency, and server.
- Upload requests specify the exact `bytes` query parameter, avoiding Cloudflare's documented 4 GB default reservation when that parameter is omitted.
- Removed `speedtest-net` from `package.json` and pruned the unused lockfile dependency tree while retaining packages still reachable from other dependencies.
- Runtime network measurement, `npm run check`, `npm test`, and `npm audit` remain pending on the Termux host. Do not treat the dependency audit as clean until those commands are run.
