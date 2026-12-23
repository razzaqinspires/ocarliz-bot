# OCARLIZ BOT — Project State

Last updated: 2026-12-23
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

## NEXORA WhatsApp Autopilot one-shot integration — 20 December 2026

### Source reconciliation
- Ocarliz main base checked before changes: `b03073cc9367087bcf61b0ca748a8393f9fe3d68` on `main`.
- NEXORA CLI branch checked: `feature/watermark-space-grotesk-circle`, HEAD `42a1f0751a79f9d760496ead4bde5432d1eb7642`.
- The exact user-facing error text reported in the Termux log was not present in the checked committed Ocarliz plugin/service or the checked NEXORA CLI source. This points to a local checkout/configured NEXORA root that differs from the inspected GitHub revisions; verify the configured path and local HEAD after pulling.
- The checked Ocarliz service had no live WhatsApp one-shot path: `once()` was intentionally dry-run only and the autopilot allowlist rejected `--once`.

### Changes on branch `fix/ocarliz-nexora-autopilot-once`
- `src/services/nexora-instagram-service.js`
  - Added `autopilot --once` to the explicit command allowlist.
  - Added `publishOnce()`, which starts one live CLI cycle using the existing shell-free `spawn`, root validation, child lock, timeout, and bounded output.
  - Preserved `once()` as dry-run.
  - Fixed an over-escaped control-character regex. The previous form could reject ordinary characters in `--dry-run` before the child CLI started.
- `src/plugins/user/nexoraig.js`
  - Added `.nexoraig autopilot once` for one live cycle.
  - Added `.nexoraig autopilot dry-run` for non-publishing preparation.
  - Preserved `.nexoraig once` and recurring `.nexoraig autopilot start` as dry-run.
  - Owner-only access remains unchanged.
- `test/nexora-instagram-service.test.js`
  - Added tests for the command allowlist, live process invocation, dry-run invocation, CLI Permission Gate error propagation, and WhatsApp command routing.
- `README.md`
  - Documented live once versus dry-run behavior and the remaining content-use authorization requirement.

### Permission and publication behavior
- With Permission Gate ENABLED, each candidate must have valid content-use permission records.
- With Gate DISABLED, the explicit owner override bypasses per-Reel permission records and manual queue confirmation; each bypass is written to NEXORA's local audit log.
- In live mode, previously prepared `pending_approval` jobs are promoted to `queued` with bypass metadata and audit records. Scheduled uploads still pass through media, path, session, and upload validation.
- Use the bypass only for content the account owner owns or already has permission to publish. The Gate defaults to ENABLED; enabling it restores per-Reel record checks.
- No separate manual queue-confirmation step is required for live Autopilot once the owner chooses this mode.
- No real Instagram publication was performed.

### Validation
- Isolated Node.js v22.16.0 integration fixture: 5/5 tests passed.
- Syntax checks passed for the service and plugin.
- Full repository `npm test` and `npm run check` have not been run in a local Git checkout during this session.
- Draft PR #3: https://github.com/razzaqinspires/ocarliz-bot/pull/3
- GitHub Actions CI run #50633659126 on head `f8eaf72573dde29ef1b58d7a7da8445d5e2d9061`: **success**. Full CI job passed, including `npm ci`, `npm run check`, `npm test`, and OCARLIZ Engine Python validation.
- GitHub Actions CI run #50633787671 on final handoff head `8e9f7104e287f7660a57e95c5c1695554c07266c`: **success**. `npm run check`, `npm test` (131/131), and OCARLIZ Engine Python validation passed.
- NEXORA CLI branch now contains the owner bypass implementation. Current NEXORA branch head at the time of this update: `0fa7863ea593430b9c2949502cc413d35d08ac22`; code-level CI succeeded at `30c3e4761bf502c2b617655102d28abb34f29a63` (150/150 Node tests; 49/49 Python tests on each supported Python version).
- Both related pull requests remain open and draft; neither repository has been merged or deployed from this session.

### Next steps
1. Pull the latest feature branches into the intended host after checking local Git status and preserving any untracked/backup files.
2. Pull the PR branch into the target runtime and verify `config.local.js` points to the expected NEXORA checkout.
3. Verify the local NEXORA CLI HEAD matches the inspected branch and that the reported stale error text no longer appears.
4. Use `.nexoraig permission status` to inspect the mode. Gate ENABLED requires per-Reel records; Gate DISABLED is the audited owner override that skips those records and queue confirmation for Autopilot LIVE. Use only content the account owner owns or has permission to publish.


## NEXORA Permission Gate behavior alignment — 20 December 2026

- Updated `src/plugins/user/nexoraig.js` and README to match the NEXORA CLI owner override behavior.
- `.nexoraig autopilot once` is live one-shot. When Gate is disabled, it can bypass per-Reel permission registry checks and queue confirmation under the owner override. NEXORA records every bypass locally.
- Gate enabled continues to require per-Reel permission records. Gate default remains enabled.
- Dry-run commands remain non-publishing. No real Instagram upload was performed.
- Related NEXORA CLI PR #3: https://github.com/razzaqinspires/nexora-instagram-cli/pull/3 (draft; CI re-running).

## Embedded NEXORA configuration auto-detection — 23 December 2026

### Implemented
- Ocarliz now detects the embedded NEXORA engine at `data/nexora/engine` when all required entry files exist: `package.json`, `src/cli.js`, and `python/nexora_instagram_auth/cli.py`.
- A missing local NEXORA setting or the untouched example placeholder `{ enabled: false, root: '' }` now activates the embedded engine automatically when it is complete.
- An explicit disable remains available by keeping a configured root and setting `enabled: false`; a custom root with `enabled: true` remains supported.
- Added isolated unit tests for auto-detection, incomplete engine, placeholder config, explicit disable, and custom root.
- No Instagram login, download, or publication is executed by this configuration change.

### Changed files
- `src/core/nexora-config.js` (new)
- `src/core/config.js`
- `config.local.example.js`
- `test/nexora-config.test.js` (new)
- `README.md`
- `PROJECT_STATE.md`

### Validation
- Automated GitHub Actions validation is pending for the updated branch head. Do not mark the full suite as passed until CI completes.
- Target-device `.nexoraig status` and `.nexoraig doctor` remain required after fast-forward pull.

## Ebot self-mode wake trigger — 23 December 2026

### Implemented
- Added the exact prefix-independent self-chat token `_<m.s>`.
- The token is accepted only when Baileys marks the message `fromMe` and the private destination JID matches the connected bot account's own PN/LID identity.
- On a valid trigger, the owner-config `access-mode` state is persisted as `mode: self` and `ebotEnabled: true`; this restores owner + Ebot access after PUBLIC mode disabled Ebot.
- Ordinary users, incoming messages, messages sent to other contacts, group messages, prefixed variants, and case variants cannot trigger the transition.
- The handler returns immediately after transition; the token is not sent to command dispatch or AI chat. A self-chat confirmation is attempted and outbound echoes remain subject to existing echo suppression.
- Added focused identity/trigger tests and updated mode help and README.
- No Instagram publication or other external action is involved.

### Changed files
- `src/services/access-mode.js`
- `src/events/message-handler.js`
- `src/plugins/owner/mode.js`
- `test/access-mode.test.js`
- `README.md`
- `PROJECT_STATE.md`

### Validation
- Focused access-mode tests added; execution and full repository test suite are pending GitHub Actions CI.
- Device smoke test still required: set `.mode public`, send `_<m.s>` from the connected account's own self-chat, then verify `.mode status` shows SELF and that a different user cannot invoke commands.


## NEXORA local source bootstrap and disabled-status correction — 23 December 2026

### Repository inspection
- Inspected Ocarliz main at b03073cc9367087bcf61b0ca748a8393f9fe3d68. Its active config still defaulted NEXORA to enabled:false/root:'' and did not import embedded-engine detection.
- Continued from local-engine branch fix/ocarliz-nexora-autopilot-once at 410de0cee70bcdad7f8ec088a68ffb0b3fb247c6, not the incorrect Remote Control API branch.
- Inspected NEXORA branch feature/watermark-space-grotesk-circle at source commit 0fa7863ea593430b9c2949502cc413d35d08ac22 (v1.23.0).
- The disabled status on Ocarliz main is explained by config default + missing root. The local engine branch already contained auto-detection, but no fetch-based source bootstrap existed.

### Implemented on local-engine branch
- Added npm run nexora:setup. It fetches a pinned GitHub source tarball using Node.js built-in fetch, without Git history or a .git directory.
- Installs source at data/nexora/engine, then installs locked Node.js dependencies and Python 3.11+ requirements in the engine-local .venv.
- Installer is manual, never auto-runs at bot startup, refuses to overwrite an existing incomplete engine, validates archive paths and rejects symlinks/private session/runtime paths.
- Installer never reads, copies, rewrites, deletes, or prints Instagram session contents.
- NEXORA config resolver now recognizes a private configured root, NEXORA_INSTAGRAM_ROOT, the embedded engine, or an adjacent ../nexora-instagram-cli checkout. Empty disabled example config is an auto-detection placeholder.
- No Remote Control API, second server, or tunnel is part of this implementation.

### Changed files
- scripts/setup-nexora-engine.mjs (new)
- src/core/nexora-config.js
- test/nexora-engine-setup.test.js (new)
- test/nexora-config.test.js
- config.local.example.js
- package.json
- scripts/check.mjs
- README.md
- PROJECT_STATE.md

### Safety and verification
- Tests use offline fixtures only. No Instagram login, search, download, queue mutation, or publishing is invoked.
- No .env, config.local.js, session, backup, or runtime data is included in the commit.
- GitHub Actions validation is required for this commit before marking it complete.
- A green CI run cannot verify the target server's private session file or WhatsApp runtime.

### Next steps
1. On the Ocarliz host, inspect git status -sb and preserve local changes/backups before switching to this branch.
2. Pull this branch with fast-forward only; run npm ci, npm run nexora:setup, npm run check, and npm test.
3. Confirm the copied private Python session exists at data/nexora/engine/auth_ig/instagrapi-settings.json without printing its contents.
4. Restart Ocarliz and verify .nexoraig status, .nexoraig doctor, .nexoraig permission status, and .nexoraig queue.
5. Do not run .nexoraig autopilot once as a connectivity test; it is a live publishing command.

- Follow-up configuration default: a private `nexoraInstagram.root` enables the integration unless `enabled: false` is explicitly set. This keeps older local configs that specify only a root working without weakening an intentional disable.


## Final CI verification and PR disposition — 23 December 2026

- Latest local-engine branch head: `1c2d8b30794fa78dc53eac84247c2a629a01c795`.
- GitHub Actions run #51274803688 completed **success**. `npm ci`, `npm run check`, `npm test`, OCARLIZ Engine Python validation, and Engine foundation tests all passed.
- Branch comparison against `main`: 27 commits ahead, 0 behind.
- PR #3 remains open and draft pending target-host deployment/smoke test: https://github.com/razzaqinspires/ocarliz-bot/pull/3.
- The incorrect Remote Control API PR #4 was closed without merging. Its branch/history was retained; no repository files or user data were deleted.
- The code and CI are verified, but the internal Ocarliz server has not been updated or restarted from this chat. Confirm the private transferred session file and WhatsApp `.nexoraig status` after deploying the branch.

- Session preservation follow-up: local engine detection and setup now prefer/reuse an existing complete installation that already contains `auth_ig/instagrapi-settings.json`. This prevents a second embedded source copy from shadowing the copied session in an adjacent checkout.
