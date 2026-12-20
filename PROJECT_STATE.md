# OCARLIZ BOT — Project State

Last updated: 2026-12-20
Repository: https://github.com/razzaqinspires/ocarliz-bot
Target branch: feature/search-v2-button-list
Base commit: b03073cc9367087bcf61b0ca748a8393f9fe3d68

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

## Search response reliability, button-list V2, and console telemetry — 20 December 2026

### Branch and implementation
- Work branch: `feature/search-v2-button-list`.
- Base commit: `b03073cc9367087bcf61b0ca748a8393f9fe3d68` on `main`.
- Original carousel search commands remain available: `.ytsearch`, `.gsearch`, and `.igsearch`.
- Added button-list variants:
  - `.ytsearchv2` (alias `.ytsv2`)
  - `.gsearchv2` (alias `.gsv2`)
  - `.igsearchv2` (alias `.igsv2`)
- V2 uses native-flow `single_select` rows. Selected row IDs route through the existing serializer to the V2 plugin. Opaque selection tokens are bound to chat, sender, and search kind, expire after 10 minutes, and are consumed once.
- V2 selection opens a detail response with source/watch actions; YouTube also exposes MP3/MP4 quick replies.
- Search-list fallback does not print internal selection tokens.
- Carousel URL buttons now use `cta_url` with `display_text`, `url`, and `merchant_url`, matching the native-flow structure supplied for this project.
- Carousel media preparation has a 12-second timeout; delivery failures fall back to readable text and log the transport outcome.
- Console telemetry now records command receipt, execution start/completion, elapsed time, response delivery, and command block/error outcomes. Preflight policy/cooldown failures are caught and return a user-visible failure response.
- Logger calls in the message handler tolerate test/runtime logger adapters that do not implement `info`.
- New plugin modules are categorized under SEARCH and should appear in the dynamic command menu.

### Root-cause findings
- Existing search unit tests exercised mocked `ctx.carousel` calls and card normalization, not real WhatsApp native-flow rendering.
- The old carousel URL CTA used `open_webview`; the supplied reference structure uses `cta_url`. The shared carousel helper has been aligned to `cta_url`.
- Carousel image preparation previously had no local timeout around upload preparation. The helper now times out and degrades to a text response.
- Command preflight checks (leaderboard/policy/cooldown) previously ran outside the main execution try/catch; failures there could bypass the normal command error reply.
- A full live WhatsApp rendering test is still required on the target Termux session. Unit tests cannot prove client-side rendering or Baileys relay acceptance.

### Files changed on this branch
- `src/core/command-context.js`
- `src/events/message-handler.js`
- `src/services/search-list-session.js` (new)
- `src/plugins/user/ytsearchv2.js` (new)
- `src/plugins/user/gsearchv2.js` (new)
- `src/plugins/user/igsearchv2.js` (new)
- `test/search-carousel.test.js`
- `test/search-list-v2.test.js` (new)
- `README.md`
- `PROJECT_STATE.md`

### Verification status
- Source edits and commits are present on the feature branch.
- Added tests cover single-select payload structure, sender/chat/kind-bound token consumption, V2 search-to-detail flows, and parsing both list/native-flow click responses.
- Updated existing carousel test expectations for `cta_url`.
- GitHub Actions CI #573 passed on code/test commit `3af08a455a65f3d912e985c6b8a8d07559ce4d09` (run ID `50586599880`).
  - Node.js 22.24.0: `npm run check` passed, 102/102 JavaScript files.
  - `npm test`: 133 passed, 0 failed.
  - Python compile check passed.
  - OCARLIZ Engine Python tests: 9 run, 8 passed, 1 skipped because the optional PyTorch training extra is not installed.
- GitHub PR #1 is open against `main`; it has not been merged.
- Target-host WhatsApp Android/Termux button rendering remains **pending**.
- User's Termux worktree could not be inspected from this session; the branch/commit/worktree state on the user's device is unknown.
- No real Instagram publication was performed or attempted.
- The successful CI run reported 15 npm audit findings during `npm ci` (5 moderate, 8 high, 2 critical). No automatic dependency upgrades or `npm audit fix` were run in this patch.
- Do not merge this branch to `main` until check/test and WhatsApp render verification are complete.

### Next steps
1. Run `npm run check` and `npm test` on Termux after switching to this feature branch.
2. Verify the three V2 list buttons render and that row selections return a detail response.
3. Verify original carousel commands either render or return text fallback, with corresponding terminal delivery logs.
4. Inspect GitHub Actions status and address any failures before merge. The current CI workflow runs on pull requests targeting `main`, not on direct pushes to feature branches.

## NEXORA local integration auto-discovery — 20 December 2026

### Problem
- The WhatsApp integration was implemented in the repository, but src/core/config.js defaulted nexoraInstagram.enabled to false and required a machine-specific private root path.
- This produced the message asking the owner to enable the integration in private config.local.js, even when the NEXORA repository was installed beside OCARLIZ.

### Change
- OCARLIZ now checks for a sibling ../nexora-instagram-cli directory relative to the bot repository.
- Auto-discovery is accepted only when package.json, src/cli.js, and python/nexora_instagram_auth/cli.py exist. The service still performs its existing root validation before spawning the CLI.
- When the sibling installation is detected, the integration defaults to enabled and uses the resolved absolute path.
- A custom private root path still takes precedence. Legacy config.local.js entries with enabled:false no longer block sibling auto-discovery; explicit opt-out uses nexoraInstagram.disabled: true.
- No private configuration, account data, Instagram session, or credential was added to Git.
- README and example configuration explain automatic discovery and custom-path override behavior.

### Changed files
- src/core/config.js
- config.local.example.js
- README.md
- PROJECT_STATE.md

### Git status
- Branch: feature/search-v2-button-list
- Previous verified branch HEAD: b03073cc9367087bcf61b0ca748a8393f9fe3d68
- Initial code/config commit: a04c196ec66e0e031946b344038e5d30fc36abc2
- Legacy-config compatibility fix: 89fe23479341738673bddb74cddf700645eab178
- Example configuration correction: 0e252084f66932b9574f77e1174c85fca99bba6e
- README update: 0d9e91ce2c159aa05799c9782bb1e94df9031bf6
- Previous README commit: 18268f307b8c4a72d3a1d2a6a11281d28813a310
- No merge to main was performed.

### Verification status
- GitHub file writes completed successfully.
- Automated CI and target-device Termux tests have not yet been run for this change.
- Runtime auto-discovery requires both repositories to be sibling directories and the three marker files to exist.
- If the repositories are not siblings, configure nexoraInstagram.enabled: true and an absolute root in private config.local.js.
- WhatsApp command remains dry-run only; no Instagram publishing was performed.

### Next steps
1. Fast-forward pull feature/search-v2-button-list.
2. Run npm ci, npm run check, and npm test.
3. Restart OCARLIZ, then verify .nexoraig status and .nexoraig doctor.
4. Only after status reports the integration ready, start .nexoraig autopilot start if desired.

## NEXORA root discovery follow-up — 20 December 2026

### Reported runtime issue
- Owner reported that WhatsApp still showed Integration DISABLED and Root (not configured) after the previous auto-discovery change.
- This indicates the actual Termux folder layout was not covered by the original sibling-only candidate, or the local bot was still running an older revision. The report does not establish which condition occurred.

### Follow-up implementation
- NEXORA root discovery now checks, in order: private config.local.js root, NEXORA_INSTAGRAM_ROOT, the sibling ../nexora-instagram-cli folder, and ~/nexora-instagram-cli.
- A candidate is accepted only if package.json, src/cli.js, and python/nexora_instagram_auth/cli.py exist.
- Legacy enabled:false no longer blocks a valid discovered install. Explicit opt-out remains nexoraInstagram.disabled=true.
- README updated to document the additional discovery candidates.
- No credentials, Instagram session files, or private config were committed.

### Git
- Branch: feature/search-v2-button-list
- Previous verified HEAD: c40cf5a4523c860afab28dce2b5fdb2c137e2c7d
- Code fix: a9fb6bce75b969d2780bb6870f6db8da05025032
- README update: 09d7e6b92c08f9214c1e64c34681e1b163929f7c

### Verification
- GitHub writes succeeded and the updated source was fetched for inspection.
- CI and Termux runtime verification are pending; do not treat the reported issue as resolved until local status reports Integration ENABLED and Ready YES.
- `.nexoraig auth` is not a supported command. Use `.nexoraig login` for terminal login instructions.
- WhatsApp Autopilot remains dry-run only; no Instagram publishing was performed.

### Next action
1. Pull feature/search-v2-button-list on the Termux bot host.
2. Run npm run check and npm test.
3. Restart OCARLIZ and verify .nexoraig status and .nexoraig doctor.
4. If still disabled, inspect the actual NEXORA path with pwd -P and set NEXORA_INSTAGRAM_ROOT to that absolute path, then restart the bot.


## NEXORA Instagram adapter refactor — 20 December 2026

### Decision
- NEXORA runs on a separate device. OCARLIZ must not discover or execute a NEXORA project root on the bot device.
- Keep the integration small: copy only the read-only Instagram session/search adapter into OCARLIZ. OCARLIZ owns the runtime and WhatsApp command surface.
- The NEXORA device is not required to stay online after the session file has been copied.

### Implemented on this branch
- Added `python/nexora_bridge.py`, a compact adapter based on NEXORA's `nexora_instagram_auth` session handling and authenticated `fbsearch_reels_v2` search implementation.
- Added `python/requirements.txt` pinning `instagrapi==3.2.26`.
- Replaced the local NEXORA-root CLI runner with a Python bridge runner in `src/services/nexora-instagram-service.js`.
- Replaced old commands with owner-only `.nexoraig status`, `.nexoraig doctor`, `.nexoraig session`, and read-only `.nexoraig search <hashtags...>`.
- Added tests for hashtag validation, deduplication, session destination and preflight validation.
- Updated README, private config example, and `.gitignore`. A dedicated `.venv-nexora/` is ignored by Git and automatically preferred by the service. No NEXORA root path, remote API, `.env`, session file, or credential is committed.

### Session location
- Source on NEXORA device: `~/nexora-instagram-cli/auth_ig/instagrapi-settings.json`.
- Destination on OCARLIZ device: `~/ocarliz-bot/data/nexora/auth_ig/instagrapi-settings.json`.
- The session file is ignored by the existing `data/**` Git ignore rule.

### Safety and scope
- Search reads Reel metadata only; it does not download, edit, watermark, approve, or publish media.
- The adapter never calls password login. It loads the copied existing session and uses account_info before searching.
- The session file is not printed or returned by any command.
- No live Instagram publishing was performed.

### Changed files
- `python/nexora_bridge.py` (new)
- `python/requirements.txt` (new)
- `src/services/nexora-instagram-service.js`
- `src/plugins/user/nexoraig.js`
- `test/nexora-instagram-service.test.js` (new)
- `config.local.example.js`
- `README.md`
- `PROJECT_STATE.md`

### Git and verification
- Branch: `feature/search-v2-button-list`
- Previous known branch baseline: `1c7449f2551a4d19b8b54b59bb9c9152f8c83812`
- Implementation commits: `18ab3a1f32c1b01c5307bd19d3ad184ec2e86776`, `a683a4e23a9fdb67cb484bdd1567372b71cf9f4e`, `b2a91e37b93c6244ab04de2f798cb002182b92f9`, `85911e15ccbdb0113bd669b2f4ae5011bb08fa8a`, `3083d4c325f80d8dba2d70010de0cd0555865210`, `7ad91bac14a8c3826b0f67597920724166479d3d`.
- GitHub file writes succeeded. CI run 590 was started against the initial implementation commit and was still in progress when last checked; the final follow-up commits require a fresh CI result. Target-device Termux tests have not yet been run.
- Python bridge syntax and live session compatibility still require local verification on the OCARLIZ device.
- No merge to main was performed.

### Next steps
1. Pull the feature branch on the OCARLIZ device.
2. Install the Python dependency and copy the session file to the destination above.
3. Run `.nexoraig doctor` and `.nexoraig status`.
4. Run a read-only test such as `.nexoraig search robotics`.
5. Run `npm run check` and `npm test`; inspect the latest CI run before treating the integration as complete.

- Follow-up commits: `18737719ce692786c0304115a832e10df3f6b0d7`, `acbbcb2929cc7c1f1cedaf8d1ded172ed3550bbb`, `a8dc660a64164c07e5e831ca85cee00843d20271`, `04c55763ca1369f67248c912a9e208d0bbe00864`, `ff062b0072c7a0180be6577edb309105756096f0`, `a1fd477be4e13770ac2dbcd9a965bd2c5c14262f`.


## NEXORA full CLI engine integration — 20 December 2026

### Design correction
- The previous compact Python bridge exposed only `status`, `doctor`, `session`, and one hashtag search. It could not implement Permission Gate, queue, scheduler, watermark pipeline, or Autopilot without duplicating substantial NEXORA internals.
- Replaced that limited integration model with the official NEXORA repository installed as an isolated local engine at `data/nexora/engine` (inside OCARLIZ's existing gitignored `data/` directory).
- `src/services/nexora-instagram-service.js` is now the service boundary. It starts the NEXORA Node CLI or its Python CAA subcommands via argument arrays, `spawn`, `shell:false`, bounded output, and explicit command allowlists. No HTTP daemon, remote bridge, or second-phone server is used.
- Engine is pinned to NEXORA commit `42a1f0751a79f9d760496ead4bde5432d1eb7642` from branch `feature/watermark-space-grotesk-circle`. NEXORA PR #3 remains open/unmerged; do not assume the source branch is merged into NEXORA main.
- Added `scripts/setup-nexora-engine.sh`. It refuses to replace a non-Git destination and aborts if the existing engine has tracked local changes. It installs Node dependencies and an isolated Python 3.11+ virtualenv. It copies the prior private session into the engine only if the engine session does not already exist; it never deletes the source session or overwrites the destination session.
- Updated config auto-discovery to use `data/nexora/engine` by default, with `NEXORA_ENGINE_ROOT` or private config override support. No private session or credential was added to Git.

### WhatsApp command surface
- Owner-only plugin now delegates these operations to NEXORA:
  - `status`, `doctor`, `session`, public query `search <phrase> [--type all|reel|post|profile]`, authenticated account `users <phrase>`.
  - Authenticated read-only `reels`, recent `discover`, `saved`, `profile`, and `caption`.
  - `permission status|enable|disable|approve|revoke`.
  - `queue status|approve|reject`.
  - `download <reel-url>` and `pipeline <reel-url>`.
  - `autopilot status|start|once|stop`.
- Multi-word queries are passed as one string. The bot forces `target.downloadSelectedResults=false` before using the CLI search to avoid an interactive download prompt.
- Bot download always forces `--no-upload`; pipeline creates `pending_approval` jobs. WhatsApp Autopilot start/once always forces `--dry-run`; there is no WhatsApp live-publish mode.
- Permission Gate bypass is exposed only as an owner debugging command. Disabling it stops the managed Autopilot process; the service then blocks download, pipeline, and Autopilot start/once until the gate is re-enabled. This does not convert saved/favorited content into creator permission.
- Password login, logout, direct upload, and live Autopilot remain terminal-only.

### Files changed
- `src/services/nexora-instagram-service.js`
- `src/plugins/user/nexoraig.js`
- `src/core/config.js`
- `config.local.example.js`
- `scripts/setup-nexora-engine.sh` (new)
- `test/nexora-instagram-service.test.js`
- `README.md`
- `PROJECT_STATE.md`

### Git and verification
- OCarliz branch: `feature/search-v2-button-list`.
- Previous branch head before this implementation: `fa87b39bf4f4ddc4de4cf4e6c38152b75a1d94ef`.
- Implementation commits (OCarliz feature branch): `3c6f9fe274aa1ec5e4d7a9c85df2b11edf829b50`, `5b37746849ded364ae9cfb5377071e960f101f5c`, `6fe782896ff402143b5e67ec712add9ca102dd8d`, `f8b9de7e840459b963e40e29aa3fb3ed74200834`, `e9efe95ee7d6d84189a43698172ffd40ac5db667`, `d1438f6afdf16daa7523f9b8d80a2ede0860fd54`, `593e5dc89dfc6d8d60e14068a79e7583785c1443`, `f09d152cd3482a15e55e260f3c3b334745162ec2`, `cb6dbb4dac7da8e1b23ebb1102c8caad90023fbd`, `439fc7771135de4f73619cf1cbb52631f56c9a7a`, `912df5355da49a8ed8654f9218a8f2e2dfcc7852`, `f748d407126a2c02bbf0ef07659a1c6af240f5ec`, `f6bdae177eddf75a187947082010cc7ecc07bf71`, `c81dbc65babcf9f5d7d212f40bfc2a4b5742f03a`, `cf414cbd05a6a5e85cd03c693eef10bac1d7cde2`, `9f1684323f81db67c73d23f0a40a57bd78f2c3d4`, `0bc43f08f75231fbc544bacd05b4ce7f58ae25f2`, and test repair `ab22f0d24082df5f0085b97201d9a47fd8c3eaf1`.
- OCarliz CI run #605 (run ID `50602601119`) passed on test-repair head `ab22f0d24082df5f0085b97201d9a47fd8c3eaf1`. `npm ci`, `npm run check`, `npm test`, `bash -n scripts/setup-nexora-engine.sh`, Python compile validation, and engine foundation tests all passed. Node test summary: 142 passed, 0 failed.
- CI runs #602–#604 failed because the additional NEXORA test assertions had literal `\\n` text in one source line. This was corrected by splitting the assertions into real lines; final run #605 passed.
- NEXORA source CI run #50490854439 passed on the exact pinned engine commit `42a1f0751a79f9d760496ead4bde5432d1eb7642` (PR #3 branch).
- No local Termux Git status is available from this session. User-side worktree, runtime session validity, Python package installation, and WhatsApp runtime rendering remain pending until the setup script and test commands run on the device.
- No Instagram upload/publishing was executed.
- The older `python/nexora_bridge.py` and `python/requirements.txt` files were retained rather than deleted; the current service no longer invokes the compact bridge.

### Next steps
1. Pull `feature/search-v2-button-list` on the OCARLIZ host after checking for local changes.
2. Run `bash scripts/setup-nexora-engine.sh`.
3. Run `npm run check` and `npm test`, then restart OCARLIZ.
4. Verify `.nexoraig doctor`, `.nexoraig status`, `.nexoraig search man ana`, `.nexoraig permission status`, and `.nexoraig autopilot status`.
5. If the read-only session search fails, retain safe diagnostic output and stop repeated requests during rate limits. Do not test real publication.


### CI script-validation follow-up
- Added a CI step to run `bash -n scripts/setup-nexora-engine.sh` so the new installer is syntax-checked on every PR run.
- The CI workflow change is committed separately and was validated successfully in OCarliz CI run #605.


### Additional read-only account search
- Added `.nexoraig users <phrase>` using NEXORA Python `search-users`.
- Added `--type all|reel|post|profile` to public `.nexoraig search`.
- Added tests for multi-word account search, valid type filtering, invalid types, and control-character rejection.
- Latest verified feature-code head before this state update: `ab22f0d24082df5f0085b97201d9a47fd8c3eaf1`.


## 20 Desember 2026 — WhatsApp Autopilot LIVE once

### Branch dan commit
- Branch perbaikan: `fix/nexora-autopilot-live-once`.
- Base branch feature head: `110534f57176a249e1cc1b60a6f7c63cbccab319`.
- Service: `b9042b6f8d7045ee6bce33e0ea627ace8e1cf247`.
- Plugin/help: `a01907415e5b7748a2b9c03b89757de2f967e5d5`.
- Regression tests: `0f41a9747ac102a716dea997e361ee92e56f6790`.

### Perubahan
- `.nexoraig autopilot once` sekarang memanggil `autopilot --once` (LIVE), bukan `autopilot --dry-run --once`.
- `.nexoraig autopilot start` tetap DRY-RUN kontinu.
- Menghapus preflight WhatsApp yang sebelumnya menghentikan download, pipeline, Autopilot start, dan once saat Permission Gate nonaktif. Keputusan bypass dan audit dilakukan oleh engine NEXORA.
- Help dan pesan status menjelaskan bahwa once dapat memublikasikan job yang sudah jatuh tempo tanpa approval manual.

### Verifikasi
- Test unit memeriksa argumen CLI LIVE dan memastikan service tidak menjalankan preflight Permission Gate.
- CI dan smoke test perangkat masih menunggu hasil.
- Tidak ada upload Instagram nyata yang dijalankan.


### Status CI — WhatsApp Autopilot LIVE once
- PR #2: https://github.com/razzaqinspires/ocarliz-bot/pull/2.
- CI belum berjalan karena workflow `.github/workflows/ci.yml` pada base branch hanya memicu `pull_request` untuk base `main`, sedangkan PR ini menargetkan `feature/search-v2-button-list` agar tidak memasukkan seluruh feature branch ke main.
- Test baru sudah ditambahkan, tetapi belum boleh dinyatakan lulus sebelum pengguna menjalankan `npm run check` dan `npm test` di checkout branch ini atau workflow CI diubah secara terpisah.
- Tidak ada publikasi Instagram nyata.
