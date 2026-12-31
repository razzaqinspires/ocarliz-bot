# OCARLIZ BOT — Project State

Last updated: 2026-12-25
Repository: https://github.com/razzaqinspires/ocarliz-bot
Target branch: main
Base commit: da8f87a961670647dfe27dacc53a6518cbb132ad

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


## Worker-backed dynamic progression — 21 December 2026

### Current-state audit
- XP previously came from a probabilistic worker decision during energy consumption; command XP could therefore be granted before the command handler completed.
- AI turns also had a separate small quality bonus, so XP sources were split across energy and AI paths.
- Level thresholds and rank tiers were centralized, but rank had no descriptive progression title.
- Coins were mainly awarded by game settlement; points came from AI random drops and group item drops.
- No progression role/title system was connected to rank, and the role title is explicitly cosmetic rather than an authorization role.

### Implemented
- Added a worker-backed `task-reward` evaluation path. Reward size now depends on plugin complexity, declared capabilities, AI quality, first daily task, five-task milestones, activity streaks, and repeated use of the same command.
- Separated energy consumption from XP/coin/point rewards. The energy worker no longer rolls random XP or point drops.
- Command rewards are evaluated only after the plugin handler completes without throwing. Passive/read-only commands and owner-only maintenance commands are excluded from command XP farming.
- Successful AI turns receive quality-based task rewards; AI provider failures do not grant XP.
- Completed Tic-Tac-Toe matches grant participation/win-scaled progression rewards to actual players. AI is not treated as a player account.
- Claimed item drops grant rewards based on item rarity.
- Added per-user idempotency keys to prevent duplicate event rewards, a daily XP cap of 300, daily coin cap of 100, and daily point cap of 30.
- Added daily task count and activity streak tracking using the configured timezone.
- Added cosmetic role titles derived from rank: Novice, Explorer, Veteran, Elite, Champion, Ascendant, and Singularity.
- Profile and status now expose role title, daily task count, streak, and daily XP progress.
- Fixed the previously ignored `freeEnergy` flag so energy-free commands actually receive zero energy cost.

### Reward policy
- Base XP scales with command complexity and capabilities such as network, render, database-heavy, performance, AI, web-sync, and group-mutation.
- Quality, first-task, milestone, and streak bonuses can increase the award.
- Repeated use of the same task is progressively reduced to discourage command farming.
- Coins scale from awarded XP; points are granted for task milestones and selected streak milestones.

### Verification status
- Added worker, reward-policy, idempotency, daily-cap, and role-title tests.
- GitHub Actions and Termux runtime tests have not yet been confirmed. Run `npm run check` and `npm test` before treating the implementation as verified.


### CI verification update
- GitHub Actions run #619 on commit `6ecd30b35406aeaba86b5a79015ed0c199b9b0ee` completed successfully: `npm ci`, `npm run check`, `npm test`, Python compile validation, and Python unit tests all passed.
- The initial CI attempt exposed a nested `hookified@2.2.0` lockfile entry that the dependency-pruning pass had removed; the nested entry was restored and the subsequent run passed.
- Added latest task reward summary to user records and profile output. Final branch-head GitHub Actions run #622 passed all steps, including clean `npm ci`, `npm run check`, `npm test`, Python compile validation, and Python unit tests.


## Quest & Achievement Engine + AI Relationship/Emotion Engine — 21 December 2026

### Quest progression
- Added a dedicated quest-state database for daily/weekly missions, lifetime metrics, achievements, group contribution totals, event deduplication and work-chain state.
- Each player receives three deterministic daily quests and three weekly quests per local period, rotated using the configured timezone.
- Achievements cover first work, quest milestones, perfect daily/weekly runs, community activity, AI discussions, game wins and work-chain milestones, with rarity tiers.
- Added the ordered chain command → AI → game → claim. Completion within 12 hours awards a special worker-backed reward, once per local day.
- Meaningful group messages use a 60-second per-user/per-group cooldown. Every fifth lifetime contribution grants a community bonus; group contributor totals are queryable.
- Quest, achievement, chain and community rewards reuse ProgressionRewardService and its idempotency/daily caps.

### AI relationship and adaptive emotion
- Player progression title is distinct from AI relationship role: Orang Asing, Kenalan, Akrab, Teman Dekat, Dipercaya, Inner Circle and Ikatan Kuat.
- Persisted closeness, trust, warmth, extroversion, excitement, irritation, mood, familiarity and interaction counters.
- Relationship evolves after successful AI generation only; provider errors do not change it. Standard and premium prompts both receive relationship context.
- Initial persona is guarded, concise and mildly aloof. Positive exchanges increase warmth and expressiveness; repeated hostile/pressuring exchanges may create an irritated or angry, firmer response.
- Emotion is a simulated response style. It cannot reduce factual accuracy, withhold safe information, falsify chronology, override access control, insult or threaten.

### Commands
- .quest / .quests: daily/weekly missions, work chain, achievements and group contributor ranks.
- .relationship / .bond: relationship role, closeness, trust, warmth, extroversion, excitement, irritation and mood.

### Verification
- Added unit tests for quest assignment, work-chain rewards, event deduplication, claim counting, group contribution cooldown/bonus and relationship evolution/bounds.
- GitHub Actions will verify the feature branch. Termux runtime and WhatsApp rendering still require deployment-side testing.


### Hardening update — 23 December 2026
- Group leaderboard writes now use a dedicated per-group lock, preventing concurrent contributions from different users from overwriting each other's counters.
- Quest Journal now exposes locked achievement targets and their current progress, in addition to unlocked achievements.
- Added concurrent group contribution and achievement-progress regression tests.
- Verified GitHub Actions run #635: `npm ci`, `npm run check`, `npm test` (146 passed, 0 failed), Python source compilation, and Python unit tests (9 passed) all succeeded.

## NEXORA local engine restoration — 23 December 2026

### Branch reconciliation
- Latest feature branch inspected: `feature/quest-emotional-engine`, HEAD `6ced099bdbf8a72317355bc127bdfe748c655881`, including the latest Quest/Achievement, Relationship/Emotion, and Progression work.
- This repair branch is based on that latest feature branch. It ports only the NEXORA-local changes; quest/progression/relationship source files are retained unchanged.
- Earlier NEXORA work on `fix/ocarliz-nexora-autopilot-once` was based on main and diverged from the latest feature branch. Do not use that older branch as the deployment base when the server is intended to run the current Quest feature line.

### NEXORA implementation
- Restore the local NEXORA service and owner WhatsApp command surface, including Permission Gate controls, dry-run, and explicit live one-shot Autopilot.
- Resolve the engine from private root config, `NEXORA_INSTAGRAM_ROOT`, embedded `data/nexora/engine`, or adjacent `../nexora-instagram-cli`.
- Empty example config `{ enabled:false, root:'' }` is a placeholder; a configured root is enabled unless `enabled:false` is explicit.
- Prefer the complete local engine that already contains `auth_ig/instagrapi-settings.json`; setup reuses an existing complete engine rather than duplicating source/session.
- Add `npm run nexora:setup` using built-in Fetch to download a pinned source archive without Git history, then install lockfile Node dependencies and Python dependencies.
- No Remote Control API, second host, or tunnel is part of this topology.

### Safety and verification
- Setup and automated tests do not log in, search Instagram, download media, mutate production queue, or publish.
- Archive validation rejects traversal, symlinks, private session material, and runtime-data paths.
- Copied session remains private and outside Git. No `.env`, `config.local.js`, session, backup, or runtime data is included in this commit.
- Target-server status and session path still require deployment-side smoke testing.

### Next steps
1. Check `git status -sb` on the internal server before switching branches; preserve any local changes and backups.
2. Pull this branch with fast-forward only, then run `npm ci`, `npm run nexora:setup`, `npm run check`, and `npm test`.
3. Verify the copied Python session exists at `auth_ig/instagrapi-settings.json` inside the selected engine without printing it.
4. Restart Ocarliz and verify `.nexoraig status` and `.nexoraig doctor`. Do not use live Autopilot as a connectivity test.

- CI workflow now includes the latest-base NEXORA repair branch and pull requests targeting `feature/quest-emotional-engine`, so the branch is validated by the same full Node/Python job.

- Initial CI run #51276250080 found one new setup-test fixture omitted two required manifests (`package-lock.json` and `python/requirements.txt`); the implementation guard was correct. Test fixture is amended to model a complete NEXORA checkout.


## Final NEXORA local integration verification — 23 December 2026

- Latest NEXORA repair branch head before this state-only update: `87d5a2ca36d6254cc9e9204cfe31e20cb659b2b6`.
- GitHub Actions run #51276549520 completed **success**. The workflow passed `npm ci`, `npm run check`, `npm test`, Python source compilation, and OCARLIZ Engine foundation unit tests.
- The earlier #51276250080 failure was isolated to the newly added test fixture omitting `package-lock.json` and `python/requirements.txt`, both required for a complete engine. The fixture was corrected; no runtime code change was needed for that test failure.
- PR #5 remains open, draft, targeting `feature/quest-emotional-engine`; current integration change is isolated to its own branch.
- PR #4 (Remote Control API architecture) was closed without merging. No remote API or tunnel deployment is required.
- No Instagram session was read or modified by CI; no real Instagram login, search, download, queue operation, or publication was performed.
- The internal Ocarliz host still requires a fast-forward pull, manual local engine setup/reuse, restart, and WhatsApp status/doctor smoke test. Actual device-side status cannot be claimed until that is done.


## NEXORA incomplete-engine repair — 23 December 2026

### User-side test result
- Termux run of `npm test` from the Ocarliz root: 316 tests, 310 passed, 6 failed.
- Failures are isolated to the nested NEXORA engine source under `data/nexora/engine`: XARVIONEX lock-up PNG missing, Space Grotesk font/OFL missing, and `python/auth_fallback.py` missing (the latter causes five Python-provider tests to fail).
- This is not an Instagram connectivity or Permission Gate failure. The nested engine folder was treated as complete because the previous resolver/installer checked only a small subset of source files.
- The pinned NEXORA source commit `0fa7863ea593430b9c2949502cc413d35d08ac22` contains all of these files in its tracked tree.

### Repair implemented
- Expanded installer, config auto-detection, and runtime root validation to require the Python provider, watermark implementation, lock-up PNG, bundled font/license, and relevant tests.
- Installer now detects an existing incomplete engine (preferring the directory with the copied Python session), downloads the pinned source archive, and copies only missing required source files into that directory.
- Existing regular files are never overwritten. Symlinks and non-regular paths are rejected. Session files are never read, copied, moved, printed, or deleted.
- Added regression tests proving incomplete engines are not reported ready and safe repair preserves existing package/session fixtures.
- Service-test fixtures were updated to model the complete runtime source contract, and config tests now assert that missing watermark/Python-provider files keep the integration disabled.
- The six local test failures were user-reported; they have not yet been rerun after this code change. Await CI before asking for another Termux run.


### Repair CI result — 23 December 2026
- Latest repair head: `d81a01233e2b37ee74535aefc6c2ff1bc1a12cdd`.
- GitHub Actions run [#51350517218](https://github.com/razzaqinspires/ocarliz-bot/actions/runs/51350517218) completed **success**.
- Node suite: 169 passed, 0 failed.
- OCARLIZ Engine Python suite: 9 tests run, 8 passed and 1 skipped because optional PyTorch training extra is not installed; Python source compilation passed.
- `npm ci`, `npm run check`, and `npm test` all passed.
- CI does not run Instagram login, media download, queue production mutation, or publication.
- The user's existing Termux checkout has not yet pulled this repair. Next action: fetch/fast-forward the branch, run `npm run nexora:setup` to add only missing source files, then run `npm test` again. Confirm the selected engine path contains the copied session without displaying its contents.


## Main branch consolidation — 25 December 2026

### Integrated feature set
- Search V2: native-flow button lists for YouTube, Google and public Instagram discovery; chat/sender/type-bound single-use tokens; carousel `cta_url` support and text fallback.
- Progression: worker-backed XP, coins and points with idempotency and daily caps; centralized XP/rank resolution.
- Quest & Achievement: deterministic daily/weekly missions, achievements, work chains, group contributions and concurrency hardening.
- AI Relationship/Emotion: persisted relationship state and bounded adaptive response style.
- NEXORA local engine: pinned safe source bootstrap/repair, local shell-free CLI adapter, owner WhatsApp controls, dry-run and explicit live one-shot Autopilot.
- Owner CLI: sequential allowlisted batches, bounded output, progress updates and overlap protection.
- Profile/loadout: profile skins, rank badges, HD image delivery, multi-page loadout navigation. Type 4 and Type 5 remain prototypes.
- Observability: component-aware spectrum logger, command response telemetry, NEXORA child stdout/stderr streaming with correlation IDs, timeout/exit/duration events and credential redaction.

### Integration verification
- Search V2 PR #1 was merged to main on 25 December 2026.
- NEXORA local engine PR #5 was merged into the Quest/Progression integration line before promotion to main.
- Consolidated PR #8 CI passed on head `7ed8391b77fd307da1fb69ecfd0292559b26b3a5` (run [#51780157056](https://github.com/razzaqinspires/ocarliz-bot/actions/runs/51780157056)); post-merge main CI passed on merge commit `da8f87a961670647dfe27dacc53a6518cbb132ad` (run [#51780303473](https://github.com/razzaqinspires/ocarliz-bot/actions/runs/51780303473)). Both passed `npm ci`, `npm run check`, NEXORA setup, shell syntax validation, `npm test`, Python source compilation, and OCARLIZ Engine Python tests.
- Consolidation PR #8 was merged into `main` on 25 December 2026 with merge commit `da8f87a961670647dfe27dacc53a6518cbb132ad`.
- WhatsApp Android rendering, Termux runtime, installed NEXORA session selection and `.nexoraig status/doctor` still require deployment-side smoke testing.
- CI/setup never performs Instagram login, media download, production queue mutation or publication. Do not use LIVE Autopilot as a connectivity test.

### Branch disposition
- Search V2, Progression/Quest, NEXORA local integration and Loadout are part of the main integration.
- The old Remote API branch/PR and the older NEXORA-local implementation are superseded and are not part of the target architecture.
- Spectrum logging changes are reconciled into the newer component logger and NEXORA child-process lifecycle logging. The stale divergent PR #6 was closed after porting its useful behavior, including the opt-in backup-first refresh of `src/cli.js` and `src/terminal-logger.js`.

- The 25 December consolidation also includes the opt-in NEXORA managed-source refresh. The default engine pin is `695e1898d9204712e8351bd6087b90300719f54d`; only `src/cli.js` and `src/terminal-logger.js` are eligible for backup-first refresh. Session, config, queue and media are excluded.


### Main merge completion
- PR #8 is merged and closed. Superseded PRs #2, #3, #6 and conflicted draft PR #7 are closed with disposition notes. PR #4 (Remote API) remains closed without merge.
- Historical backup branches are retained; they were not force-updated or deleted.
- Remaining deployment verification: Termux checkout fast-forward, dependency/setup checks, WhatsApp Android rendering, and the private NEXORA session/status smoke tests. No live Instagram publication was performed.


## Murid Bot Referral and Independent Affiliate Marketing — 31 December 2026

### Repository audit and shared message architecture
- The Murid Bot onboarding and independent Affiliate Marketing implementation was merged into `main` by PR #10 at commit `390e60dd8b0103aa18c1332b845d755578121d21`.
- The original integration audited the command plugins, registry, message dispatch, command context, payment services, database manager, web routing, and Cloudflare Quick Tunnel.
- `.menu` keeps Player Center in normal mode and adds the Murid Bot quick reply plus the protected website command CTA. In SELF mode, the quick-access list shows Murid Bot registration, Referral, and Affiliate Marketing separately.
- `.muridbot` provides program information, curriculum, advanced engineering topic queries, official Baileys docs, and one list with the `highlightLabel` `BACA DOCS @WHISKEYSOCKETS/BAILEYS`. Its message uses one CTA URL plus one native-flow list.

### Murid Bot registration and Referral
- Service: `MuridBotReferralService` in `src/services/muridbot-service.js`.
- Databases: `muridbot-registrations` and `referral-members`.
- Commands: `.daftarmuridbot` and `.referral`.
- Referral is for Murid Bot registrations only. A verified and owner-approved Rp40,000 registration generates Rp10,000 referral commission and Rp30,000 mentor/program contribution. It is independent of Affiliate Marketing.
- Registration invoices expire after 24 hours and reuse payment destinations from `.setpayment`; payment reference submission and approval are separate from Premium orders and do not modify `users.premiumUntil`.
- Referral payouts are manually transferred and then recorded by owner.

### Independent Affiliate Marketing
- Service: `AffiliateMarketingService` in `src/services/affiliate-marketing-service.js`.
- Databases: `affiliate-members`, `affiliate-campaigns`, `affiliate-links`, `affiliate-events`, `affiliate-wallets`, `affiliate-ledger`, `affiliate-withdrawals`, and `affiliate-settings`.
- Command: `.affiliate`. Registration is independent; no Murid Bot enrollment is required.
- Owner creates a campaign/catalog item with public destination URL, CPC/CPA/CPL/CPS reward model, reward value, and budget cap. Owner records funding only after advertiser money is received; activation is blocked when no campaign funds are available.
- Affiliate members choose campaigns, generate shareable tracking links, distribute them to WhatsApp groups or other channels, and inspect clicks/conversions, stats, balance, ledger history, and withdrawals.
- Public redirect is `GET /go/:token`. Only correctly formatted tracking paths bypass the private Cloudflare dashboard access gate. The tracking route does not set or expose the dashboard access cookie.
- The visitor address is stored only as a keyed HMAC hash for same-campaign/day deduplication. Raw IP is not persisted. Raw user-agent is retained in a bounded field to support traffic review.
- CPC clicks are pending until owner validation. Non-CPC clicks are tracking-only; CPA/CPL/CPS conversion events require external reference and owner review. Reward credits must fit within funded campaign balance.
- Wallet distinguishes available and reserved withdrawal balance, total approved earnings, and completed withdrawals. Ledger entries record reward, withdrawal reservation, refund, and paid withdrawal. Bank/e-wallet transfers remain manual.
- CPM impression tracking and automated third-party ad-network postbacks are not implemented. Clicks are not guaranteed income and must not be advertised as paid merely because a URL was opened.

### Access, tests, and remaining validation
- SELF mode public allowlist includes `.menu`, `.help`, `.muridbot`, `.daftarmuridbot`, `.referral`, and `.affiliate` plus aliases. Other commands remain restricted. Group mute remains an independent gate.
- Regression tests cover separate referral logic, registration payment/approval, affiliate registration, campaign funding, tracked and approved clicks, conversion deduplication, reward calculation, wallet settlement, withdrawals, and public tracking-route isolation.
- CI and WhatsApp client smoke checks must be verified against the latest PR head before merging. Real advertiser funding, external network conversion source, WhatsApp rendering, and actual bank/e-wallet transfers require operational validation.


## Affiliate Marketing reliability and owner operations hardening — 31 December 2026

### Changes on `feat/affiliate-ledger-hardening-20261231`
- Advertiser funding references are normalized and guarded by a cross-campaign lock. A reference already recorded against any campaign cannot be credited again, including casing/spacing variants. This prevents duplicate manual funding-entry inflation.
- CPS conversion input requires a safe integer sale amount. Calculated rewards outside the campaign money limit are rejected before entering the review queue.
- CPA/CPL/CPS conversion intake refuses new events when the campaign has no remaining funded balance.
- Added owner-only `.affiliate campaign inspect ID` reporting budget cap, external funds received, reward spend, remaining funds, click totals, and event-review totals.
- Added owner-only `.affiliate withdrawal-detail REQUEST_ID` for re-opening payout details in a private chat. Group requests are blocked so account numbers and account-holder names are not exposed to group members. The existing owner DM notification on withdrawal submission remains in place.
- Added regression coverage for duplicate funding references, CPS numeric boundaries, campaign report totals, exhausted campaign funding, and withdrawal-detail privacy.
- README and this state file describe the new operational commands and financial controls.
- CI, deployed WhatsApp delivery, advertiser settlement, and actual bank/e-wallet transfers remain separate verification requirements. The service still records manual funding and manual payout; it does not connect directly to banks or ad networks.


## Owner CLI group access — 1 January 2027

### Root cause
- `MessageHandler.#ownerOperator()` rejected all group messages before distinguishing between the sandboxed dollar-prefixed Owner CLI and the separate JavaScript eval operator.
- The request was therefore blocked even for a configured owner in a group.

### Implementation
- Allow the verified/configured owner to use the existing sandboxed `$ ...` Owner CLI from group chats.
- Keep the `=>` JavaScript evaluation path private-chat-only.
- Retain the existing Owner identity check, `runOwnerCli` command allowlist, shell-disabled child process execution, output bounds, and single-batch overlap guard.
- Preserve the independent hard group-mute gate; Owner CLI remains blocked while the group bot mute is active.
- Correct the Owner CLI log context to record `group` or `private` accurately.
- Added integration regression tests for owner group execution, non-owner denial, JavaScript eval denial in groups, and group-mute behavior.

### Verification
- GitHub Actions run #1371 for implementation commit `8b2cdc6b05e6a0fb2b6dd4a638b81df9097c2686` completed **success**. The workflow passed `npm ci`, `npm run check`, NEXORA setup, setup-shell validation, `npm test`, Python source compilation, and OCARLIZ Engine foundation tests.
- Termux local working-tree status cannot be observed through the remote GitHub repository. Pull and run the checks on the target device before live WhatsApp verification.
- Live WhatsApp group execution remains unverified on the deployed Termux runtime.
- No main-branch changes, local runtime data, WhatsApp sessions, or credentials were modified.
