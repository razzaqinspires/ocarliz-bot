# OCARLIZ BOT — Project State

Last updated: 2027-01-01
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


## Owner eval and PN/LID identity hardening — 29 December 2026

- Owner JavaScript eval output is now sent through one plain-text WhatsApp message. The previous 3,500-character chunk loop and interactive-message wrapper are removed from successful eval results; send failures are logged without automatic resend to avoid duplicate delivery.
- Outbound self-chat echo suppression now keys by the returned WhatsApp message ID rather than the exact chat JID, so PN/LID routing aliases cannot cause a bot reply to be processed again as a fresh owner command. The send wrappers associate the message ID with its pre-send echo reservation.
- Sender identity resolution prefers `@s.whatsapp.net` from `participantPn`, `participantAlt`, `remoteJidPn`, or `remoteJidAlt`, while preserving the original `remoteJid` as the transport target. The bot identity resolver prefers the PN exposed through `sock.user.id` or `sock.user.phoneNumber` and retains LID as an alias.
- If a sender is initially available only as a LID, message handling now attempts the stored LID-to-PN mapping and Baileys' cached mapping before owner authorization. Existing LID-keyed user profiles are copied to the PN key when needed; the legacy record is retained.
- Added regression coverage for PN-first sender resolution, bot self-chat alias detection, cross-alias echo suppression, single-message full eval output, and legacy LID profile migration.
- GitHub source updates are committed to `fix/nexora-local-engine-bootstrap`. GitHub Actions and Termux runtime verification are pending; do not treat the changes as runtime-verified until both are checked.

- Tightened the mode gate: only the configured owner identity bypasses it. A validated Ebot self-chat can execute owner commands in SELF mode when Ebot is enabled, but ordinary Ebot self-chat messages remain blocked in PUBLIC mode; the exact recovery trigger remains the explicit exception.
- Quoted-message sender resolution now checks participantPn, participantAlt, and PN/LID mappings before exposing m.quoted.sender and m.quoted.key.participant. Profile-avatar lookup passes PN JIDs only; LIDs are retained strictly as internal mapping keys.
- Canonical senderId and bot sender identity are now PN-only. A LID-only sender is left without a canonical sender ID until a verified PN alias/mapping is available; the original remoteJid remains unchanged as the transport destination so replies go to the correct WhatsApp chat.
- Added an owner-only command authorization regression test for a private message whose routing JID is LID but whose alternate identity is the configured owner's PN.
- Repository search did not find a registered plugin/alias literally named keymaster or Key Master in this branch. The owner-only authorization path is repaired generically; a literal Key Master command still needs to exist in the command registry before it can be executed.
- Initial CI run #976 exposed outdated expectations in the existing contact and recovery tests. Those fixtures are updated to expect PN-first identities and the new successful recovery confirmation. A follow-up CI run is required after the latest commits.

- Follow-up CI run #994 isolated two remaining failures to the private-message resolver retaining LID fallback (the group path was already PN-first). The DM branch has now been corrected to return an empty canonical sender ID when only a LID is present; message handling resolves a verified PN mapping before continuing. Re-run CI is pending.
- Eval regressions now cover one-message full output and PN resolution for both quoted participant and the quoted key. The owner-only private command regression verifies authorization using PN alternate while the transport chat ID remains the incoming LID route.
## Owner eval from another private chat — 29 December 2026

- Root cause: handleMessage discarded every outgoing fromMe message except validated Ebot self-chat and group mute controls. Therefore owner `=>` eval typed from the connected bot account in a one-to-one chat with another person never reached owner authorization or the evaluator.
- Added a narrow exception for outgoing private controls: only `=>` eval, `$` owner CLI, or a registered ownerOnly command can pass, and only when the connected account's resolved PN is recognized by app.isOwner. Ordinary outgoing messages and outgoing group messages remain ignored.
- For an accepted outbound owner control, canonical sender identity is set to the connected account's PN while chatId remains the original recipient remoteJid. This keeps owner authorization separate from message routing and sends results back to the intended private chat.
- Eval quote resolution now uses the peer PN as m.quoted.sender for a quoted message in an outbound private chat when WhatsApp supplies no participant PN/LID field.
- Added regression coverage for owner eval from the bot account into another private chat, including owner PN, recipient chat routing, and quoted peer sender. CI run for latest test commit is pending; do not treat the new regression as passed until run #1006 completes.

## Owner CLI WhatsApp output delivery hardening — 29 December 2026

- Removed the fixed 3,400-character chunk loop and the 3,800-character command-message sanitizer from Owner CLI result delivery. The complete result is now attempted once as a plain-text WhatsApp message.
- Adaptive splitting activates only after an explicit WhatsApp text/payload-size rejection (HTTP 413 or a recognized message-length error). It tries 90/10, 80/20, 70/30, 60/40 and 50/50 splits, preferring line and whitespace boundaries. If half is still rejected, both halves are recursively split until accepted.
- Non-size transport errors are not retried, preventing duplicate delivery when the transport outcome is ambiguous. Only the first successfully delivered output part quotes the original command.
- Increased bounded stdout/stderr capture from 12,000 to 65,536 characters per stream so normal test-suite output is less likely to lose its beginning. Output remains bounded to protect process memory.
- Added regression tests for single-message delivery, percentage fallback, recursive splitting, Unicode integrity, no retry on ambiguous errors, and long process-output retention.
- Local Termux and GitHub Actions verification for this update are pending.

## Ebot recovery notifications moved to official WhatsApp Channel — 29 December 2026

- Recovery trigger remains the existing validated private Ebot self-chat control `_<m.s>`; human messages and group messages cannot invoke it.
- Recovery success and persistence-failure notices now post to OCARLIZ-BOT OFFICIAL, JID `120363434509710428@newsletter`, instead of replying to the private self-chat.
- Before posting, the notifier resolves the destination with `sock.newsletterMetadata('jid', channelJid)` and verifies the returned JID. The Channel display name is informational and may change; it is not used as an identity gate. The post is plain text through `sock.sendMessage(channelJid, { text })`; no quote or private-chat fallback is attached.
- Access-mode persistence and Channel notification delivery are separate. A Channel posting error is logged but cannot turn an already-saved recovery into a false "recovery failed" notification. A persistence exception sends a neutral failure notice to the Channel.
- Baileys official Channels documentation describes `@newsletter` JIDs, metadata lookup by JID, and posting via `sock.sendMessage`. Issue #2687 was marked Done; a maintainer stated channel text/media/thumbnail/reply support was fixed in stages through v7.2.3.
- The repository currently pins `@whiskeysockets/baileys@7.2.3`, so this change uses the API already available and does not change dependency versions or session state. Latest release at implementation time is v7.3.1, a separate security update; dependency upgrade is kept out of this focused notification change.
- Added tests for success/failure Channel posts, exact channel identity verification, no private-chat notification, and isolation between persistence and post delivery. CI and runtime Channel-admin posting verification are pending.

## Ebot Channel display-name validation correction — 29 December 2026

- Runtime reported `Official OCARLIZ Channel name does not match the configured destination` even though the configured newsletter JID was supplied by the user's Channel invite.
- Removed exact display-name matching as a delivery gate. WhatsApp Channel JID is the authoritative destination identity; display names may be renamed or normalized and are not stable identifiers.
- Kept strict metadata JID verification: no post is attempted if the returned metadata JID differs from `120363434509710428@newsletter`.
- Added a regression test proving recovery notification succeeds when the display name differs but the metadata JID matches.
- Runtime Channel-admin posting permission still determines whether WhatsApp accepts the actual post.
- GitHub Actions and live Termux verification for this correction are pending.

## Private-chat commands sent from the connected bot account — 29 December 2026

### Root cause
- The outbound-message gate only admitted `=>`, `$`, and commands whose plugin was marked `ownerOnly`.
- Ordinary commands such as `.menu` were therefore discarded when sent manually from the connected bot account to another user's private chat.
- The owner checks later in the pipeline still depended on `app.isOwner(senderId, senderPn)`, which could reject a valid bot-originated action when Baileys exposed only a LID or the configured owner PN differed from the transport identity.

### Implemented
- Private messages with `key.fromMe === true` and a recognized command prefix, `$`, or `=>` are treated as owner actions.
- Actor identity is taken from the connected socket identity (PN first, then LID); the recipient's `remoteJid` remains the reply destination.
- Applied the outbound-owner flag consistently to access-mode authorization, owner CLI/eval, and plugin dispatch, including non-owner-only commands such as `.menu`.
- Outbound message IDs from both `sendMessage` and `relayMessage` are now tracked for every destination, so Baileys echoes of bot-generated replies are suppressed before command parsing. Manual messages sent from the linked bot account are not registered as generated echoes and remain eligible for processing.
- Added regression coverage for `=>` quoted-message context, `$ ls`, and `.menu` in a recipient private chat while `app.isOwner()` deliberately returns false.

### Changed files
- `src/events/message-handler.js`
- `src/socket/socket-manager.js`
- `test/message-handler-owner-identity.test.js`
- `PROJECT_STATE.md`

### Verification
- GitHub Actions CI run #1032 on commit `7d04ecfcf03029d6103caf06162bb830ae67db9c` completed successfully.
- CI passed `npm ci`, `npm run check`, `npm test`, Python source compilation, and OCARLIZ Engine Python foundation tests.
- The regression test exercises `$ ls`, `=> m.quoted`, and `.menu` from the connected bot account to a private recipient and verifies that responses return to that same recipient chat.
- Termux runtime verification remains pending; confirm the three commands against the live WhatsApp session.
- Group-originated `fromMe` messages remain excluded from this private-chat owner-control path.

## Quest Journal native list navigation — 29 December 2026

### Implemented
- Replaced the former quick-reply-only navigation in `.quest` responses with a WhatsApp native-flow `single_select` list button.
- Added 11 dotted command choices: `.quest`, `.quest daily`, `.quest weekly`, `.quest achievements`, `.quest chain`, `.quest rewards`, `.quest stats`, `.quest group`, `.quest catalog daily`, `.quest catalog weekly`, and `.quest help`.
- Organized choices into Quest & Missions, Progression, and Community & Catalog sections.
- Added the list button to overview, help, daily, weekly, achievements, work-chain, group leaderboard, private-chat group restriction, rewards, statistics, and catalog responses.
- Reused the existing `sendCommandMessage` native-button path and text fallback; no new WhatsApp transport implementation was introduced.

### Tests
- Updated `test/quest-command.test.js` to validate the native `single_select` payload, all 11 dotted labels/IDs, and menu availability across quest response views.
- GitHub Actions CI run #1035 on commit `534da13cc394db32566b6153995735485d818b2b` passed `npm ci`, `npm run check`, `npm test`, Python source compilation, and OCARLIZ Engine Python foundation tests.
- Termux runtime rendering still needs confirmation against the linked WhatsApp client.



## Owner CLI Git fetch and remote-history inspection — 29 December 2026

### Root cause
- The Owner CLI sandbox allowed only `git pull --ff-only origin <branch>`, `git status --short`, and `git log -1 --oneline`.
- The requested update flow stopped before Git could run because `git fetch origin` and `git log --oneline -5 origin/<branch>` were not allowlisted.

### Implemented
- Added the exact operation `git fetch origin`, with a bounded 120-second timeout. Other remotes, extra arguments, `--all`, prune, and arbitrary fetch options remain blocked.
- Added remote history inspection: `git log --oneline -N origin/<branch>`, where N is 1–20 and the branch/ref is validated.
- Reused validated branch names for `git pull --ff-only origin <branch>`, preserving fast-forward-only updates.
- Commands still execute sequentially with `shell: false`; a non-zero exit, timeout, or spawn error stops the batch before later steps.
- Added tests for the exact fetch/log/pull/check/test workflow, sequential execution and working-directory confinement, plus rejection of unsafe remotes, refs, limits, and unapproved Git options.

### Changed files
- `src/services/owner-cli.js`
- `test/owner-cli.test.js`
- `PROJECT_STATE.md`

### Verification
- GitHub Actions run #52510930031 on implementation commit `10e2cf4eec1ff5364778537e0abb77290035647c` completed **success**. The run passed `npm ci`, `npm run check` (118/118 JavaScript files), `npm test` (257 root tests and 150 NEXORA Engine tests), Python source compilation, and Python foundation tests (8 passed, 1 skipped because optional PyTorch is not installed).
- Termux WhatsApp CLI execution remains pending; CI does not prove the linked WhatsApp command parser or installed Git/Node environment works on the user's device.

### Owner CLI validation follow-up
- CI run for the first implementation commit `a948f5ee9a4e343b33121a137598e48a41e939fe` failed at `npm run check` because the newly added branch regex contained an over-escaped slash and was syntactically invalid. The job log confirmed the failure at `src/services/owner-cli.js:95`; later jobs were skipped.
- Corrected branch validation to validate each path component separately, avoiding escaped-slash regex syntax.
- Corrected the bounded log-count matcher to accept decimal digits from 1 through 20.
- GitHub Actions run #52510930031 for implementation commit `10e2cf4eec1ff5364778537e0abb77290035647c` completed **success**. `npm ci` passed; `npm run check` reported 118/118 JavaScript files; `npm test` passed 257 root tests and 150 embedded NEXORA Engine tests (407 total); Python source compilation passed; Python foundation tests ran 9 tests with 8 passed and 1 skipped because the optional PyTorch extra is not installed.
- The first CI attempt (#52510670798) failed at `npm run check` due to an over-escaped branch-regex delimiter. The branch validation was rewritten to validate components independently and the log limit was simplified to a decimal digit class before the successful run.
- Termux WhatsApp runtime verification remains pending.


## Quest Journal image dashboard and bookmark list correction — 29 December 2026

### Root cause
- The .quest native single_select list contained 11 rows. The list ceiling is 10, allowing the interactive message body/footer to appear while the list control itself was not rendered by the client.
- The Quest overview did not call CanvasService and did not pass an image to ctx.reply; no dashboard PNG was generated or sent.
- The shared native-flow text fallback omitted section labels, row descriptions, and the branded footer.

### Implemented
- Reduced the navigation to exactly 10 dotted choices in three bookmark-labelled sections. The redundant .quest overview row is omitted because the user is already viewing the overview; help, catalogs, rewards, statistics, achievement, work chain, and group leaderboard remain included.
- The visible control is titled 🔖 QUEST MENU. Each row includes a detailed description and retains its dotted command ID.
- Added a text-free fantasy RPG SVG shell and an eight-element SVG sprite sheet. CanvasService.questJournal composes them with live player data and progress bars into a 1600 × 900 PNG.
- The overview now sends the generated PNG as a standard image message, followed by a separate native-flow list message. This keeps image delivery independent of native-flow image support.
- Improved shared list fallback text to retain the bookmark title, section headings, row descriptions, dotted IDs, and footer.
- Existing text summaries remain available when Canvas rendering is unavailable. QuestEngine data, storage, and progression calculations are unchanged.

### Changed files
- assets/quest/quest-journal-shell.svg
- assets/quest/elements.svg
- assets/quest/README.md
- src/services/canvas-service.js
- src/plugins/user/quest.js
- src/core/command-context.js
- test/quest-command.test.js
- test/quest-journal-canvas.test.js
- test/quest-menu-fallback.test.js
- PROJECT_STATE.md

### Verification
- Added regression tests for exact list size, bookmark title/sections, row descriptions, image/menu delivery sequence, Canvas PNG dimensions, SVG dimensions, and readable fallback text.
- GitHub Actions run #52520890605 on implementation commit `9b37cdde6ae0a23eb9b61e025682c412cec4b3f4` completed **success**. The run passed `npm ci`, `npm run check` (118/118 JavaScript files), `npm test` (261/261 root tests and 150/150 NEXORA Engine tests), Python source compilation, and Python foundation tests (8 passed, 1 skipped because optional PyTorch is not installed).
- Earlier CI attempts #52520116027 and #52520369175 exposed only test-authoring errors in the new fallback test (regex syntax, then an over-escaped expected ID); both were corrected before the successful run. The latest test also confirms the fallback prints one bookmark marker rather than duplicating it.
- Android WhatsApp image delivery, native list rendering, and live Termux runtime remain unverified until the user pulls and tests the branch.


### Quest Journal CI correction
- The first dashboard CI run #52520116027 passed `npm ci` and `npm run check`, but `npm test` stopped on a syntax error in the new fallback test's footer regex. The other 260 root tests passed.
- Replaced the brittle slash regex with a direct string-inclusion assertion. No runtime implementation was changed for this test-only correction.
- A fresh CI run is required before marking this change verified.

- Follow-up CI #52520369175 passed syntax checking but one new fallback test assertion expected a literal backslash before the dotted command ID. Actual fallback correctly emitted "ID: .quest daily". Replaced the regex with a direct literal string assertion; no application source change was required.


## Quest Journal unified interactive image + highlight labels — 29 December 2026

### Requested behavior
- Combine the Quest Journal dashboard image, complete live text summary, footer, and native-flow menu into one WhatsApp message.
- Use the actual section-level `highlight_label` field inside the `single_select` payload. Do not represent the label as a decorative bookmark prefix in titles or footers.

### Implemented
- The overview now calls `ctx.reply` exactly once with both `image` and `nativeButtons`. The established `sendCommandMessage` helper uploads the PNG and places `imageMessage` in the same InteractiveMessage header while preserving the full Quest Journal body and native-flow list.
- Added section labels: `Aktif`, `Progress`, and `Komunitas` using the `highlight_label` property, matching the supplied Baileys example.
- Added per-row `header` labels while retaining the dotted command as both visible title and ID.
- Changed the list title to `Buka Quest Journal` and restored a neutral footer `OCARLIZ BOT · QUEST JOURNAL`; removed the misleading bookmark decoration.
- Updated text fallback to show each section's `highlight_label` alongside its title.
- No QuestEngine state, rewards, database schema, command routing, or access rules were changed.

### Changed files
- `src/plugins/user/quest.js`
- `src/core/command-context.js`
- `test/quest-command.test.js`
- `test/quest-menu-fallback.test.js`
- `assets/quest/README.md`
- `PROJECT_STATE.md`

### Verification
- Regression coverage checks one overview reply containing image + summary + footer + the 10-row single_select menu, all three `highlight_label` values, row headers, dotted IDs, and fallback retention of the section labels.
- GitHub Actions run #52525197608 on implementation commit `8b34d7fa00dff7402683efe46708f643479bf23d` completed **success**. `npm run check` passed 118/118 JavaScript files; `npm test` passed 261/261 root tests and 150/150 NEXORA Engine tests; OCARLIZ Engine Python source compilation passed; Python foundation tests completed with 8 passed and 1 skipped because optional PyTorch is not installed.
- The CI test validates one Quest overview reply carrying the image, full text summary, footer, and the 10-row single-select menu with all three `highlight_label` values. Live Android WhatsApp rendering and Termux execution remain pending user-device verification.



## Feature Provider Engine and team module intake — 29 December 2026

### Objective
- Store feature modules from different teams in separate monitored folders.
- Keep one public command per feature while allowing default priority selection and explicit version/provider selectors.
- Automatically fall back when an upstream provider expires, rate-limits, runs out of quota, times out, or otherwise fails.

### Implemented
- Added FeatureProviderEngine with recursive provider.json discovery under src/providers, hot folder monitoring through existing chokidar, ESM provider loading, unique IDs, feature keys, team metadata, versions, version tags, priorities, and SHA-256 integrity.
- Only approved+enabled providers are imported. Pending-review manifests are catalogued without importing or executing their code.
- Execution supports bounded timeouts and AbortSignal. Rate limits use Retry-After when available; expired credentials, not-found, transient network/timeout, and upstream errors trigger cooldown and automatic fallback. Invalid user input does not fan out to other providers.
- Provider health/cooldown is stored in a new feature-provider-state JSON database. Owner-only .providers lists active providers, intake queue, cooldown/health, reloads the registry, and resets health for a repaired provider.
- Registered the existing yt-dlp adapter as YouTube v1. Added .ytdl while routing existing .ytmp3 and .ytmp4 through the same provider engine.
- .ytdl --v2 <url> explicitly selects only versionTag v2; it does not silently fall back to v1. --provider <id> pins a provider.
- Fizzo Novel / Rin imup intake metadata is recorded with watermarkPolicy preserve. The code endpoint could not be retrieved and README was not available for review, so Fizzo remains pending-review and has no executable entry file. Watermark preservation is recorded but not verified.

### Security boundary
- Provider code executes in the OCARLIZ BOT Node.js process. Approval and SHA-256 integrity detect unreviewed file changes but are not an OS-level sandbox. Only reviewed code should be approved; credentials stay in environment variables and must never be committed or logged.

### Files changed
- src/services/feature-provider-engine.js
- src/core/application.js
- src/database/database-manager.js
- src/plugins/user/youtube.js
- src/plugins/owner/providers.js
- src/providers/README.md
- src/providers/youtube/yt-dlp/provider.json and index.js
- src/providers/fizzo-novel/rin-imup/provider.json and INTAKE.md
- test/feature-provider-engine.test.js
- test/youtube-command-routing.test.js
- PROJECT_STATE.md

### Verification
- Regression tests cover approved-only loading, Fizzo quarantine, rate-limit fallback/cooldown, version isolation, invalid-input stop behavior, hash mismatch, folder watcher discovery, and downloader parsing.
- GitHub Actions run #52534615563 on correction commit `43d37e8734f3033e16ef30a965c92a155f41a45e` completed **success**. `npm ci` passed; `npm run check` passed 121/121 JavaScript files; `npm test` passed 271/271 root tests and 150/150 NEXORA Engine tests; OCARLIZ Engine Python source compilation passed; Python foundation tests completed with 8 passed and 1 skipped because optional PyTorch is not installed.
- The preceding run #52534324917 passed `npm ci` and `npm run check` but failed one provider watcher test because the test created the fixture before Chokidar's initial `ready` event. The test now waits for `ready` before creating the folder; no production watcher behavior was changed.
- Runtime verification on Termux/WhatsApp remains pending. The built-in YouTube yt-dlp provider is v1 only; cross-team fallback will have an alternative only after another provider is reviewed, adapted, hash-pinned, and approved.
- Termux/WhatsApp runtime verification remains pending. Fizzo activation waits for the actual source and README to be reviewed.


### Feature Provider Engine CI follow-up
- The first CI run #52534324917 passed npm ci, npm run check, and 270/271 root tests. The sole failure was the watcher regression test: it wrote a new provider folder before Chokidar emitted its initial ready event.
- Updated the regression test to wait for the watcher ready event before creating the provider folder. Application watcher code was not weakened or delayed; this makes the test deterministic and verifies monitoring after initialization.
- Fresh CI verification is pending for this test correction.


## Fizzo Novel public catalog provider — 29 December 2026

### Implemented
- Promoted the previously pending Fizzo Novel / Rin imup intake to an approved ESM provider after reviewing the source pasted by the project owner.
- Added provider service src/services/fizzo-novel-service.js, provider adapter src/providers/fizzo-novel/rin-imup/index.js, and public plugin command src/plugins/user/fizzo.js.
- Added .fizzo detail <book_id/link share> for public title, author, synopsis, cover URL, language, categories, preview count, and share URL.
- Added .fizzo chapters <book_id/link share> [--limit 1-23] for public preview chapter titles and item IDs. The maximum is 23 titles; chapter body text is not retrieved or returned.
- Preserved the source attribution and creator identity. The obfuscated creator hash was decoded and verified as Rin imup.
- Converted the source from CommonJS/Axios to the repository's ESM provider contract and built-in Node.js Fetch. Removed the source's unused Cheerio import; no new dependencies or lockfile changes were made.
- Preserved cover URLs as metadata. No image processing, watermark removal, login, cookies, API key, or private session is involved.
- Added bounded fetch timeout, network retry, limited Retry-After retry, response-size limit, Fizzo URL validation, strict book-ID validation, malformed JSON handling, and typed upstream errors for Feature Provider Engine health/cooldown.
- Updated the Fizzo manifest to approved+enabled and SHA-256 pinned; documented commands, endpoint, source review, watermark policy, and runtime verification boundary.

### Files changed
- src/services/fizzo-novel-service.js
- src/providers/fizzo-novel/rin-imup/index.js
- src/providers/fizzo-novel/rin-imup/provider.json
- src/providers/fizzo-novel/rin-imup/README.md
- src/providers/fizzo-novel/rin-imup/INTAKE.md
- src/plugins/user/fizzo.js
- src/providers/README.md
- test/fizzo-novel-service.test.js
- test/fizzo-command.test.js
- PROJECT_STATE.md

### Verification
- Added mocked-API tests for exact creator/source attribution, numeric and share-URL ID parsing, public detail mapping, 23-chapter cap, Retry-After, upstream not-found, malformed JSON, bounded network retry, provider checksum, and .fizzo command formatting/routing.
- GitHub Actions run #52538477035 on implementation commit `4d698562b6018f274ee65c6d4977f2c2dc2cf8a9` completed **success**. `npm ci` passed; `npm run check` passed 124/124 JavaScript files; `npm test` passed 285/285 root tests and 150/150 NEXORA Engine tests; OCARLIZ Engine Python source compilation passed; Python foundation tests completed with 8 passed and 1 skipped because optional PyTorch is not installed.
- Fizzo regression tests use mocked Fetch responses and verify ID preservation, public metadata mapping, the 23-title limit, Retry-After retry, typed upstream failures, provider manifest integrity, and WhatsApp command routing. This is not proof of current live Fizzo API availability.
- Live upstream access from the development environment could not be established. Termux smoke test with a valid Fizzo share link remains pending.
- Live Fizzo upstream endpoint access could not be verified from the development environment. Termux smoke testing with a valid public Fizzo share link remains pending; CI will only prove the mocked/local behavior, not current availability of Fizzo's public website endpoint.


## Fizzo unified command, landscape card, and command directory reconstruction — 29 December 2026

### Implemented
- Reconstructed Fizzo into one canonical command: .fizzo <book_id/link> [--chapters] [--limit 1-23]. Default mode shows public novel detail; --chapters selects public chapter-title preview. Legacy .fizzo detail and .fizzo chapters remain accepted for compatibility but are not exposed as separate menu entries.
- Bare .fizzo now returns one combined feature overview with a landscape Canvas PNG, native-flow single_select, populated section highlight_label values, quick reply, website URL button, and footer.
- Detail, chapter-preview, and provider-error responses also receive dynamic landscape PNG cards via CanvasService.fizzoNovelCard().
- Added dedicated Fizzo vector shell and icon atlas under assets/fizzo/, with SVG motifs for book, chapter, author, category, and source. Canvas renders runtime cards as 1600 × 900 PNG.
- Added a responsive Fizzo Studio page at /fizzo, with public share-link validation, one-command builder, copy action, chapter preview controls, and official source links. The website does not call the Fizzo upstream endpoint from the visitor browser.
- Reconstructed .menu directory behavior: one plugin equals one canonical menu entry. menuCommands and usage/query arguments are not expanded into separate entries. All native list sections now have non-empty highlight_label values; rows use dotted canonical command IDs and descriptions.
- Updated Fizzo README, intake record, provider README, regression tests, and project state.

### Files changed
- src/plugins/system/menu.js
- src/plugins/user/fizzo.js
- src/services/canvas-service.js
- src/web/web-server.js
- src/web/public/fizzo.html
- src/web/public/fizzo.css
- src/web/public/fizzo.js
- assets/fizzo/fizzo-card-shell.svg
- assets/fizzo/fizzo-elements.svg
- src/providers/README.md
- src/providers/fizzo-novel/rin-imup/README.md
- src/providers/fizzo-novel/rin-imup/INTAKE.md
- test/menu-plugin.test.js
- test/fizzo-command.test.js
- test/fizzo-canvas.test.js
- test/fizzo-web.test.js
- PROJECT_STATE.md

### Verification
- Regression tests cover canonical-only menu entries, row IDs and descriptions, non-empty section highlight labels, combined image/menu delivery, quick reply and website CTA, one-command Fizzo parsing, Canvas PNG dimensions, SVG materials, and static Fizzo Studio wiring.
- npm ci, npm run check, npm test, and GitHub Actions for the implementation commit are pending.
- Live Fizzo upstream access and Android WhatsApp native-flow/image rendering remain pending Termux smoke tests.


### Fizzo command/menu CI test correction
- Initial CI run #52544449274 passed npm ci and npm run check but found two test expectation mismatches in the full Node suite.
- Updated the older Fizzo service test to assert the new canonical one-command parser contract, and updated the web test to check that the SVG background is referenced by the feature CSS rather than the HTML.
- Production behavior was not changed in this correction. Fresh CI verification is pending.



### Fizzo single-command / visual presentation CI result
- Initial Actions run #52544449274 on feature commit 7ed9f02c11b7d3a00559365e1ba07d1ec4b340a0 passed npm ci and npm run check but reported two test expectation mismatches: the pre-existing Fizzo parser test still asserted the old return shape, and the new web-page test looked for a background SVG URL in HTML although the CSS owns that reference.
- Corrected only the affected tests in commit 5cf5ab85825ed95c91e41044676a57c118624fe5. No production-code behavior changed in the test-only correction.
- GitHub Actions run #52545009167 on correction commit 5cf5ab85825ed95c91e41044676a57c118624fe5 completed SUCCESS: npm ci passed; npm run check passed 125/125 JavaScript files; npm test passed 289/289 root tests and 150/150 NEXORA Engine tests; OCARLIZ Engine Python source compilation passed; Python foundation tests completed with 8 passed and 1 skipped because optional PyTorch is not installed.
- The CI run reported no failed tests. The Canvas regression test verified PNG signature and 1600 × 900 dimensions. Menu/Fizzo tests verify canonical command presentation and non-empty highlight_label on all list sections.
- Android WhatsApp image/native-flow rendering and live /fizzo website access on the actual Termux host remain pending. Fizzo upstream API tests use mocked Fetch responses; live Fizzo availability has not been claimed.


### Fizzo Studio URL-context integration
- Aligned the Fizzo Studio URL resolver with CommandContext.publicUrl, matching the established YouTube Search website URL pattern. This ensures the feature CTA uses the active public base URL supplied by the web/runtime context, even when no separate app-level publicBaseUrl config exists.
- Updated the Fizzo command regression fixture to exercise ctx.publicUrl specifically.
- Fresh CI verification is pending for this narrow integration correction.



### Final Fizzo public URL context verification
- GitHub Actions run #52545707698 on commit baf020877a546814b6ba5d36f4ff292db89b9507 completed SUCCESS after aligning Fizzo Studio URL resolution with CommandContext.publicUrl.
- npm ci passed; npm run check passed 125/125 JavaScript files; npm test passed 289/289 root tests and 150/150 NEXORA Engine tests; OCARLIZ Engine Python source compilation passed; Python foundation tests completed with 8 passed and 1 skipped because optional PyTorch is not installed.
- No failed tests were reported. The Fizzo web-button regression fixture now validates the URL from ctx.publicUrl.
- Live Termux/WhatsApp image/list rendering and actual Fizzo upstream compatibility remain deployment-side checks.

 
## Fizzo List chapter-ID directory and CTA Copy — 29 December 2026

### Design and implementation
- Added the canonical `.fizzo <book_id/link> --list [--limit 1-23] [--page n]` mode. It uses the existing approved Fizzo provider's public chapter preview metadata; no new upstream endpoint or credential is introduced.
- Fizzo List shows chapter titles and their exact public `itemId` values. The list is paginated at six chapter rows per page, with previous/next navigation rows and a populated `highlight_label` on every single_select section.
- Selecting a chapter row dispatches `.fizzo <book_id> --copy <chapter_id>`. This local action does not call the Fizzo upstream provider; it returns a native `cta_copy` button with `copy_code` equal to the selected chapter item ID.
- Added validation for copy IDs and page arguments. The existing `.fizzo --chapters` text-preview mode and legacy `detail` / `chapters` syntax remain compatible.
- Added dedicated six-row SVG shell `assets/fizzo/fizzo-list-shell.svg` and Canvas renderer `CanvasService.fizzoNovelListCard()` to generate a dynamic 1600 × 900 PNG containing the novel title, book ID, chapter titles, and chapter IDs.
- Updated Fizzo Studio command builder to generate `--list` rather than the less interactive `--chapters` mode and documented the CTA Copy interaction.
- Extended the native-flow text fallback so CTA Copy buttons expose their display label and copy value when the interactive payload cannot be delivered.

### Files changed
- `src/plugins/user/fizzo.js`
- `src/services/canvas-service.js`
- `src/core/command-context.js`
- `assets/fizzo/fizzo-list-shell.svg`
- `test/fizzo-command.test.js`
- `test/fizzo-novel-service.test.js`
- `test/fizzo-cta-copy-fallback.test.js`
- `test/fizzo-canvas.test.js`
- `test/fizzo-web.test.js`
- `src/web/public/fizzo.html`
- `src/web/public/fizzo.js`
- `src/providers/fizzo-novel/rin-imup/README.md`
- `src/providers/README.md`
- `PROJECT_STATE.md`

### Verification
- Added tests for list parsing, six-row pagination, chapter ID display, row action command IDs, exact CTA Copy payload, no-upstream copy behavior, Canvas PNG signature/dimensions, SVG row/copy artwork, and Fizzo Studio `--list` generation.
- GitHub Actions run #52550404806 on test-complete implementation commit `7eadd794523e2a3e70b5977d19c8a48e0c8909a1` completed **success**: `npm ci` passed; `npm run check` passed 125/125 JavaScript files; `npm test` passed 295/295 root tests and 150/150 NEXORA tests; OCARLIZ Engine Python source compilation passed; Python foundation tests completed with 8 passed and 1 skipped because optional PyTorch is not installed.
- Focused Fizzo tests passed for list pagination, chapter ID row rendering, complete `highlight_label`, exact CTA Copy payload, no-upstream copy action, SVG shell, 1600 × 900 PNG output, and text fallback when native-flow delivery fails.
- The first Fizzo List CI run #52549625372 exposed only a stale menu-row-count assertion; the corrected count passed in #52550008711. A follow-up review then added the missing Fizzo List command-path tests, and the final #52550404806 run passed with all 295 root tests.
- Actual Android WhatsApp rendering and clipboard behavior still require Termux runtime verification.
- Actual Android WhatsApp rendering of the Fizzo List and CTA Copy clipboard behavior remain pending Termux runtime verification.


### Fizzo List initial CI finding
- GitHub Actions run #52549625372 on implementation commit `4a805f0d778f93309773539214b93c59319e80c3` passed `npm ci` and `npm run check`, then reported two test assertion failures because the pre-existing Fizzo overview test still expected four menu rows after the Fizzo List help row increased the menu to five. The implementation's new Fizzo List/CTA Copy tests and CTA Copy text-fallback test passed. Updated the stale menu row-count assertion; fresh CI verification is pending.

- Follow-up CI run #52550008711 on correction commit `38f603046e293c5f33a25026a8445fa7f8cb358a` passed npm ci, npm run check (125/125), npm test (292/292 root tests and 150/150 NEXORA tests), Python source validation, and foundation tests (8 passed, 1 skipped). A subsequent test review found the new Fizzo List command-path tests had not been included in the first test blob; they are now added explicitly before final verification.


### Final Fizzo List verification handoff
- Implementation and tests are recorded on branch `fix/nexora-local-engine-bootstrap`; the test-complete implementation commit is `7eadd794523e2a3e70b5977d19c8a48e0c8909a1`.
- The Fizzo Studio builder now generates `--list`. The public feature route remains `/fizzo`; it does not expose a new command-directory entry.
- The protocol document supplied to ChatGPT Project Sources was updated to v2.1 with explicit CTA Copy and text-fallback requirements. The repository source is still the canonical runtime implementation; the Project Sources document is a separate working protocol artifact.

## Fizzo Chapter ID context resolver, reading actions, and Lumora catalog CTA — 29 December 2026

### Root cause and behavior
- Root cause: the previous Fizzo List selection used the Book ID in `.fizzo <book_id> --copy <chapter_id>`. When the copied Chapter ID was later sent alone as `.fizzo <chapter_id>`, it was treated as a Book ID and sent to the public novel-detail endpoint. Numeric Book IDs and Chapter IDs cannot be distinguished by shape alone.
- Added the `fizzo-chapter-index` JSON database namespace. Fizzo List saves each public Chapter ID with its Book ID, novel title, chapter title/number, official share URL, update time, and 30-day expiry.
- Fizzo List rows now dispatch the canonical `.fizzo <chapter_id>` action. The command resolves the mapping locally, so it does not issue a wrong upstream book-detail request.
- The selected-chapter screen shows both Book ID and Chapter ID and offers CTA Copy for each. Its single-select action list contains `Baca di aplikasi Fizzo` and `Kembali ke Fizzo List`; all section `highlight_label` values are populated.
- `--open <chapter_id>` validates the stored Book/Chapter pair and opens the official Fizzo novel share URL through a URL CTA, with a Fizzo List quick reply.
- Reading-content boundary: the supplied Fizzo team API returns public novel metadata, chapter preview titles, and item IDs, not chapter body text. The open action therefore opens the official novel share page; the reader chooses the chapter inside the Fizzo app. Bot-side chapter text is not claimed or fabricated.
- Updated the Fizzo List Canvas presentation for selected chapter/action and open-reading states.
- Added the LUMORA WhatsApp catalog URL CTA to `.menu` using the exact catalog URL supplied by the owner. It is a URL CTA, not a fabricated `.lumora` quick-reply command; `.store` remains the separate OCARLIZ cosmetics store.

### Files changed
- `src/database/database-manager.js`
- `src/plugins/user/fizzo.js`
- `src/plugins/system/menu.js`
- `src/services/canvas-service.js`
- `test/fizzo-command.test.js`
- `test/fizzo-novel-service.test.js`
- `test/fizzo-canvas.test.js`
- `test/menu-plugin.test.js`
- `src/providers/fizzo-novel/rin-imup/README.md`
- `src/providers/README.md`
- `src/web/public/fizzo.html`
- `PROJECT_STATE.md`

### Verification
- GitHub Actions run #52557302260 on corrected implementation commit `88b9af14ccbb26cbb2d4f407d3db73f3287ef8da` completed **success**. `npm ci` passed; `npm run check` passed 125/125 JavaScript files; `npm test` passed 297/297 root tests and 150/150 NEXORA tests; OCARLIZ Engine Python source validation passed; Python foundation tests completed with 8 passed and 1 skipped because optional PyTorch is not installed.
- Regression coverage includes bare Chapter ID lookup, persistence of Book ID and chapter title, selected-chapter action list and complete highlight label, both CTA Copy values, official Fizzo share URL, quick reply to Fizzo List, Canvas PNG dimensions, and the `.menu` LUMORA URL CTA.
- Android WhatsApp rendering, clipboard operation, live Fizzo share-page handoff, and Termux runtime behavior remain pending device verification; CI uses mocked provider data.


## Fizzo public Book ID discovery and Group Operations suite — 29 December 2026

### Fizzo discovery: root cause and behavior
- Previous behavior: bare .fizzo returned a help/catalog guide, and .fizzo list was parsed as an invalid Book ID. The approved Rin imup provider exposes a single-book metadata endpoint; it does not expose a global book-search endpoint.
- Added public web-index discovery through the existing Google/DDG/Bing search service. Bare .fizzo searches for indexed Fizzo share pages; .fizzo <keyword> scopes discovery. Results are accepted only when the URL is HTTPS, host is fizzo.org or www.fizzo.org, path is /page/share/, and bid/book_id is a 10–30 digit numeric ID.
- The catalogue shows up to six title + Book ID rows per page. Its single_select section has a populated highlight_label, and next/previous rows preserve the search query and page number.
- Selecting a Book ID runs .fizzo <book_id> detail. The detail card exposes CTA Copy for the exact Book ID, a Daftar Bab quick reply, and the official share URL. Existing .fizzo <book_id> --list / .fizzo <chapter_id> behavior remains connected to the persistent chapter index.
- The discovery result set is limited to Fizzo share pages indexed by public web search. It is not a complete Fizzo internal catalogue and does not claim access to private or unindexed Fizzo books. Chapter body text still is not returned by the approved team endpoint; reading is handed off to the official Fizzo share/app page.
- Fizzo landscape Canvas now labels catalogue pages as PAGE n · MORE RESULTS / LAST PAGE rather than guessing a total page count.

### Group command suite
- Added canonical group-only/admin-only plugins: .add, .kick, .promote, .demote, .revoke, .tagallv2, and .tagallv3. Updated existing .tagall to render a landscape command card and send participant mentions in bounded batches.
- Added src/services/group-command-service.js for shared mention/reply target resolution, PN/LID alias matching via the existing jid-mappings database, group membership validation, Bot-admin verification, participant update status handling, cached group participant updates, invite rotation, mention batches, and private DM fan-out.
- Membership changes require the caller to pass the existing adminOnly permission gate and OCARLIZ BOT itself to be a group admin. Target identities are validated with the existing safe JID helpers; role/removal commands require the targets to be active group members. Membership mutations are limited to 10 targets per operation.
- .revoke calls the Baileys group invite revoke operation and supplies a CTA Copy for the returned replacement invite link when available.
- .tagallv2 shows a single visible @semua marker while passing the explicit participant JID list as mention metadata. Large groups are divided into mention batches of at most 100. This is not a platform-level special @everyone feature; actual notification display still requires Android/WhatsApp runtime validation.
- .tagallv3 uses the explicit syntax .tagallv3 @tag1|pesan pribadi 1; @tag2|pesan pribadi 2. It sends one separate DM per selected group member, caps one operation at 10 recipients, enforces a short delay between sends, and posts only aggregate delivery counts back to the group. No private DM body or recipient list is echoed into the group message or logs.
- Important privacy boundary: WhatsApp group messages cannot be selectively hidden from individual members. Per-recipient private content is therefore delivered as separate one-to-one messages, not as a purported hidden group message.
- Added landscape SVG shell and icon atlas under assets/group-tools/, CanvasService.groupCommandCard() for 1600 × 900 PNG output, and the /group-tools public guide route/page.

### Changed files
- src/plugins/user/fizzo.js
- src/services/canvas-service.js
- test/fizzo-command.test.js
- test/fizzo-web.test.js
- src/providers/README.md
- src/providers/fizzo-novel/rin-imup/README.md
- src/services/group-command-service.js
- src/plugins/group/add.js
- src/plugins/group/kick.js
- src/plugins/group/promote.js
- src/plugins/group/demote.js
- src/plugins/group/revoke.js
- src/plugins/group/tagall.js
- src/plugins/group/tagallv2.js
- src/plugins/group/tagallv3.js
- assets/group-tools/group-tools-shell.svg
- assets/group-tools/group-tools-elements.svg
- src/web/web-server.js
- src/web/public/group-tools.html
- src/web/public/group-tools.css
- src/web/public/group-tools.js
- test/group-command.test.js
- test/group-tools-canvas.test.js
- test/group-tools-web.test.js
- PROJECT_STATE.md

### Verification
- GitHub Actions run #52566232471 on commit 4f5a063841d5f693bef11b0e8e63e02ee4f2c348 completed SUCCESS: npm ci passed; npm run check passed 134/134 JavaScript files; npm test passed 311/311 root tests; NEXORA tests passed 150/150; OCARLIZ Engine Python source validation passed; Python foundation tests passed 8 with 1 optional PyTorch-dependent test skipped.
- That passing CI covers the feature suite before the final Fizzo HTTPS/pagination-label regression additions. A fresh full CI run for the latest final HEAD is pending.
- Live Google/DDG/Bing discovery of Fizzo share pages, Android WhatsApp native buttons/PNG, member changes, @semua rendering, clipboard CTA, private DM delivery, and group web route on Termux remain runtime/device verification tasks.


## tagallv3 staged private delivery hardening — 30 December 2026

### Root cause
- The first staged-delivery revision introduced a dedicated `group-private-delivery` store but did not register that database in `DATABASE_NAMES`.
- The plugin still declared `groupOnly: true` and `adminOnly: true`, so the message dispatcher rejected the private-chat stage before the service could validate the session owner.
- The previous tests still expected private message bodies to be submitted from the group, which conflicts with the required privacy boundary.

### Implementation
- `src/database/database-manager.js`: registered the dedicated `group-private-delivery` JSON database. It stores short-lived delivery sessions independently from JID mappings and other group data.
- `src/plugins/group/tagallv3.js`: kept one canonical `.tagallv3` command and allowed dispatch in group and private chats. The plugin metadata does not provide authorization; the service performs stage-specific checks.
- `src/services/group-command-service.js`: implemented two stages:
  1. Group stage accepts only validated member mentions from an admin and creates a 10-minute session. A private message body is rejected in group chat.
  2. DM stage accepts one slot and one message body in the initiator's private chat with the bot. It validates session ownership through PN/LID aliases, re-checks that the initiator is still a group admin, re-checks that the target remains a group member, rejects expired/reused slots, and sends the body only to the indexed target.
- DM confirmation is sent only to the initiating admin's private chat and does not repeat the body or recipient identity. The group-stage message contains the session ID and slot syntax, but no recipient list or private message content.
- Each session supports at most 10 targets and each message body is limited to 1,200 characters. Sessions expire after 10 minutes.
- This is separate direct messaging, not a hidden group message. WhatsApp itself and the recipient still receive/know the delivered message.

### Changed files
- `src/database/database-manager.js`
- `src/plugins/group/tagallv3.js`
- `src/services/group-command-service.js`
- `test/group-command.test.js`

### Verification
- GitHub Actions run #52642361977 for commit `230cb79a9b5e4efc153444c649eb1000dc4d6a39` completed SUCCESS.
- `npm ci`: passed.
- `npm run check`: 134/134 JavaScript files passed.
- `npm test`: 311/311 root tests passed; 0 failed.
- Isolated NEXORA suite: 150/150 passed.
- OCARLIZ Engine Python source validation passed.
- Python foundation suite: 9 tests run; 1 optional dependency test skipped.
- Live Termux/WhatsApp verification is still pending: group recipient selection, DM session handoff, real PN/LID mapping, actual target delivery, session expiry, and behavior after bot restart.


### Follow-up hardening and final verification — 30 December 2026
- Updated `src/web/public/group-tools.html` and `test/group-tools-web.test.js` so the public guide describes the actual two-stage `.tagallv3` workflow. It no longer documents the unsafe legacy syntax that placed private bodies in a group command.
- Added stale-session pruning on new session creation using the database's supported `entries()` API. Expired sessions are also rejected and deleted when a private-stage request encounters them.
- Removed the obsolete automatic DM delay setting: each private body is now a separate, user-triggered DM command, not an automated multi-message fan-out.
- Updated the regression fixture to cover database session enumeration and verify stale-session cleanup.
- Final code/test commit: `300ec955eee9da1b6ab442bd89a409ce07e100f0`.
- GitHub Actions run #52642862154 for that exact commit completed SUCCESS: `npm run check` 134/134; `npm test` 311/311; isolated NEXORA suite 150/150; Python source validation passed; Python foundation suite 9 tests with 1 optional dependency test skipped.
- Remaining runtime verification is unchanged: Termux/WhatsApp must confirm group-stage list/card rendering, DM-stage command dispatch, real PN/LID resolution, actual private delivery, session expiry, and restart persistence.


## Player Center, Menfess, RPG World, serializer, and reply-style improvements — 30 December 2026

### Player Center navigation
- `src/plugins/system/menu.js`: the Player Center native-flow list now contains exactly three core destinations in one section with a populated `highlight_label`:
  - Store Game → `.store`
  - Premium & Membership → `.premium`
  - RPG World → `.rpg`
- The existing LUMÓRA catalog CTA in the menu remains unchanged.
- `src/plugins/user/store.js`: Store home now adds direct Player Center rows for `.profile`, `.loadout`, and `.leaderboard`, alongside the five existing cosmetic collection categories. Catalog list sections now include a non-empty `highlight_label` and descriptive row metadata.
- The existing premium command was reused; its status view, membership benefits/pricing, duration options, invoice flow, and payment verification were not replaced.

### RPG World foundation and roadmap
- Added one canonical `.rpg` command in `src/plugins/game/rpg.js`.
- The RPG hub connects existing `.profile`, `.quest`, `.loadout`, `.leaderboard`, and `.store` foundations.
- Added explicit placeholder destinations under the same command for `world`, `dungeon`, `guild`, `battle`, `crafting`, and `companion`. The response and web page clearly label these modules as pending the game team's implementation; they are not represented as playable features.
- Added 1600 × 900 Canvas PNG rendering through `src/services/player-feature-canvas.js`, using separate SVG shell and icon materials under `assets/rpg/`.
- Added the web guide at `/rpg` with current connected systems and roadmap placeholder cards.

### Menfess / Confess
- Added the canonical DM-only `.menfess` command with `.confess` as an alias in `src/plugins/user/menfess.js`.
- Supported actions: `send`, `reply`, `inbox`, `show`, `close`, `optout`, and `optin`. These remain actions of one command and are not individual command-directory entries.
- Added `src/services/menfess-service.js` with persistent session metadata in `menfess-sessions` and recipient preferences in `menfess-preferences`.
- Session IDs use `MF-XXXXXXXX`; sessions expire after seven days; a sender can create at most five new sessions in 24 hours; a recipient is capped at ten new sessions in 24 hours and ten active sessions; one session allows at most 30 messages; message bodies are capped at 1,500 characters.
- Only the sender and recipient may reply to or close a session. Messages are sent as one-to-one WhatsApp DMs; the session database does not store message bodies, and application logs record session identifiers/event codes rather than message text.
- Recipients can disable future Menfess messages using `.menfess optout` and re-enable using `.menfess optin`.
- Delivery errors with an ambiguous transport outcome do not trigger an automatic resend and do not delete the session. The bot warns the sender not to resend immediately because the recipient may already have received the message.
- The Menfess help card uses the landscape Canvas renderer and native-flow action list with a populated `highlight_label`. Added the `/menfess` web guide and SVG materials under `assets/menfess/`.
- Privacy boundary: anonymity here means the sender's number/name is not inserted into the forwarded message body. The bot must still know sender/recipient routing identifiers to deliver and route replies; this feature does not add end-to-end encryption or guarantee anonymity against context/style recognition.

### Serializer improvements
- `src/utils/serializer.js` now unwraps additional Baileys message wrappers including device-sent, bot-forwarded, associated-child, group-status, view-once V2 extension, edited/protocol-edited, and hydrated template forms.
- Native-flow selected identifiers are parsed defensively from supported parameter fields, exposed as `selectedButtonId`, and treated as command text for the existing dispatcher.
- Quoted message context now keeps PN/LID aliases explicitly available while preserving canonical sender identity and existing chat PN/LID routing. The current serializer was incrementally extended rather than replaced by the uploaded CommonJS serializer.
- Existing echo/owner/PN/LID handling remains in the existing message pipeline; CI covers serializer regressions but real linked-device message envelopes still need WhatsApp runtime validation.

### Owner-controlled reply and custom freply
- Added `src/utils/reply-style.js` with supported owner reply modes: `quoted`, `false` (no quoted message), and `freply` (OCARLIZ-generated custom quoted envelope).
- `src/plugins/owner/controls.js` adds:
  - `.controls reply` / `.controls reply status`
  - `.controls reply quoted`
  - `.controls reply false`
  - `.controls reply freply`
  - `.controls reply-template <teks>`
- Template placeholders supported: `{bot}`, `{owner}`, `{command}`, `{date}`, `{time}`; maximum 180 characters. Setting a template enables default `freply` mode.
- `src/core/command-context.js` applies the selected owner default to the standard command `ctx.reply` delivery path, including image and native-flow messages. The freply envelope uses the bot's own account identity and `fromMe: true`; it does not impersonate WhatsApp, Meta, or another person/brand.
- Explicit sends made directly through `ctx.sock.sendMessage` outside the command-context reply helper remain controlled by their own feature/service logic. The owner setting is not claimed to rewrite every outbound service notification, DM, or media-forwarding operation.

### Changed files
- `src/plugins/system/menu.js`
- `src/plugins/user/store.js`
- `src/plugins/user/menfess.js`
- `src/plugins/game/rpg.js`
- `src/services/menfess-service.js`
- `src/services/player-feature-canvas.js`
- `src/database/database-manager.js`
- `src/core/application.js`
- `src/core/command-context.js`
- `src/plugins/owner/controls.js`
- `src/utils/reply-style.js`
- `src/utils/serializer.js`
- `src/web/web-server.js`
- `src/web/public/rpg.html`, `rpg.css`, `rpg.js`
- `src/web/public/menfess.html`, `menfess.css`, `menfess.js`
- `assets/rpg/rpg-command-shell.svg`, `rpg-elements.svg`
- `assets/menfess/menfess-command-shell.svg`, `menfess-elements.svg`
- `test/menu-plugin.test.js`
- `test/player-store-navigation.test.js`
- `test/rpg-plugin.test.js`
- `test/player-feature-canvas.test.js`
- `test/player-feature-web.test.js`
- `test/menfess-service.test.js`
- `test/menfess-plugin.test.js`
- `test/serializer-quoted.test.js`
- `test/reply-style.test.js`
- `test/command-context-reply-style.test.js`

### Verification
- GitHub Actions run #52667147082 for exact commit `1c9b73879b14735fb4727d9d0903336bb743eb33` completed SUCCESS.
- `npm ci`: passed.
- `npm run check`: 141/141 JavaScript files passed.
- `npm test`: 340 tests passed; 0 failed.
- Isolated NEXORA suite: 150/150 passed.
- OCARLIZ Engine Python source validation: passed.
- Python foundation suite: 9 tests run; 1 optional dependency test skipped.
- Remaining runtime verification: Android Termux/WhatsApp must verify native-flow rendering, real recipient DM delivery and replies, opt-out from another WhatsApp account, actual PNG uploads from Canvas assets, and each reply mode in real chats. CI does not verify these device/network behaviors.


## Player Center list labels and Fizzo public Book ID discovery — 30 December 2026

### Native-flow highlight labels
- Root cause: list sections authored by individual commands did not consistently include the WhatsApp native-flow `highlight_label` field. The Loadout skin and font lists visible after Store navigation were among the missing cases.
- `src/core/command-context.js`: added a shared `single_select` normalizer in `sendCommandMessage()`. Before sending, it parses each list button and supplies a sanitized, bounded fallback label based on the section title when the feature did not provide one. Explicit feature-specific labels are preserved. The text fallback now prints section title and highlight label together, followed by row labels, descriptions, and command IDs.
- Added feature-specific labels:
  - `src/plugins/user/loadout.js`: `OWNED SKINS · EQUIP` and `PROFILE TYPOGRAPHY · TYPE 1–5`.
  - `src/plugins/user/premium.js`: `PAYMENT METHODS · INVOICE`.
  - `src/plugins/owner/setpayment.js`: labels for owner payment control, add method, remove saved account, and payment-setting actions.
  - `src/plugins/game/tictactoe.js`: `AVAILABLE BOARD POSITIONS`.
- Confirmed existing menu, Store, Quest, RPG, Menfess, and Fizzo lists already supplied contextual labels. The shared normalizer is a fallback for other `single_select` messages that use the common command context. Legacy Baileys `listMessage` sections are a different message format and are not native-flow `single_select` sections.

### Fizzo implementation audit
- The team-provided provider already supports:
  - public book metadata from a numeric Book ID or official share link (title, author, synopsis, cover metadata, language/category, preview count);
  - preview chapter titles and chapter `item_id` values;
  - persistent local mapping from Chapter ID to Book ID, title, chapter number, and official share URL;
  - a Chapter ID action screen with Copy Chapter ID, Copy Book ID, Fizzo List, and official-app handoff.
- It does **not** provide chapter body text or a documented chapter-content endpoint. The current supported reading flow opens the official Fizzo share page and asks the user to select/read that chapter in the Fizzo app. OCARLIZ does not scrape, mirror, or reproduce full chapter bodies. Do not describe the feature as an in-bot full-text chapter reader.
- The provider README documents the endpoint it actually uses, `/i18n_novel/book/land_page_info/v:version/`, with `book_id` and `aid=4171`, and explains that its response carries public metadata and preview item IDs but not chapter text.
- Audit of public GitHub search did not identify a verified Fizzo-specific scraper/API repository suitable to replace the team provider. Search results surfaced Fanqie/Tomato projects such as FQWeb and Fanqie downloaders; these use another platform's endpoints and were not adapted as Fizzo sources.
- Existing Fizzo discovery had a false-empty path: a broad `provider: 'auto'` search stops after the first provider that returns any web results, even if those results contain no valid Fizzo share URL. A narrow query then filtered the response to HTTPS `/page/share/` URLs with numeric `bid` or `book_id`, yielding zero books.
- `src/plugins/user/fizzo.js` now performs explicit public-index searches against Google, DuckDuckGo, and Bing. It tries the domain/path query first, then a secondary `inurl:/page/share/` query if fewer than six valid Book IDs were found. Results are deduplicated by Book ID and still require an HTTPS Fizzo share URL on `fizzo.org` or `www.fizzo.org`.
- Default `.fizzo` no longer assumes one exact phrase such as “novel populer Indonesia”; it starts a broad Fizzo share-page discovery. Keyword/title search applies the user's query to both query patterns. Six results are presented per page with the search result title, Book ID, and a dotted `.fizzo <book_id>` action. Selecting a book opens provider-validated detail and its canonical title; its detail view includes Copy Book ID and Daftar Bab.
- Existing `.fizzo <book_id> --list [--limit 1-23] [--page n]` remains the Chapter ID list flow (up to six rows per page). Selecting a chapter opens the saved chapter action screen, with Copy Chapter ID / Copy Book ID and the official Fizzo app handoff.
- `src/web/public/fizzo.js`: corrected the numeric Book ID regex in Fizzo Studio so numeric IDs are recognized by the web command builder.
- Discovery remains based on public search indexing, not Fizzo's complete private catalogue. It can miss books that are not indexed, hidden, region-restricted, or absent from public share pages. Provider search results are not proof that all books are available.

### Changed files
- `src/core/command-context.js`
- `src/plugins/user/loadout.js`
- `src/plugins/user/premium.js`
- `src/plugins/owner/setpayment.js`
- `src/plugins/game/tictactoe.js`
- `src/plugins/user/fizzo.js`
- `src/providers/fizzo-novel/rin-imup/README.md`
- `src/web/public/fizzo.js`
- `test/command-context-highlight-labels.test.js`
- `test/loadout-pagination.test.js`
- `test/loadout-font-settings.test.js`
- `test/premium-plugin-list.test.js`
- `test/setpayment-wizard.test.js`
- `test/fizzo-command.test.js`
- `test/fizzo-web.test.js`

### Verification
- GitHub Actions run #52673379379 for exact commit `caedf3e00cb0c7ebb2797cfe7679bad1ae8e2a4f` completed SUCCESS.
- `npm ci`: passed.
- `npm run check`: 141/141 JavaScript files passed.
- `npm test`: 346 tests passed; 0 failed.
- Isolated NEXORA suite: 150/150 passed.
- OCARLIZ Engine Python source validation: passed.
- Python foundation suite: 9 tests run; 1 optional dependency test skipped.
- Remaining runtime verification: native-flow `highlight_label` rendering on WhatsApp Android, real public Fizzo title-search yield across providers, Fizzo upstream compatibility, actual Book ID/Chapter ID copy behavior, and official-app handoff must still be smoke-tested in Termux/WhatsApp. Mocked CI does not verify live provider availability or WhatsApp device rendering.


## Loadout single-message equipped selection, asset-driven Store, and Fizzo discovery — 30 December 2026

### Loadout / single-message response
- Root cause of duplicate messages: `src/plugins/user/loadout.js` set `hdImage: true` on equip, reset, font update, and inventory responses. The shared command sender intentionally sends a standard image, a separate associated HD image, then an interactive list. This is useful for HD preview flows but violates the Loadout requirement for a single combined response.
- Removed the HD-copy request from all Loadout response branches. Loadout now uses the common interactive image header and one native-flow relay for each equip/reset/font/inventory response. The image, result text, and list are attached to the same message; the common helper retains its existing HD-copy behavior for other features.
- Reworked the Loadout selection list into two explicitly labeled sections:
  - `CURRENTLY EQUIPPED` / `CURRENTLY EQUIPPED · ACTIVE`: shows the equipped SKU and marks it with a check. The action opens `.profile`.
  - `OWNED SKINS · EQUIPMENT` / `OWNED SKINS · SELECT TO EQUIP`: lists the other owned skins on the current five-item page, with dotted `.loadout equip <SKU>` actions.
- The same list is included after `.loadout equip` and `.loadout reset`, not only the inventory view. Pagination Quick Replies remain focused on previous/next pages when multiple pages exist.
- Restored the row builder after an initial CI failure showed that the helper had been accidentally removed during the section split.

### Store catalogue and asset manifests
- Store home category descriptions now derive asset counts and formats from `ctx.app.store.catalog()`, which is backed by the installed physical asset scan. The summary reports the actual total instead of hard-coded category counts.
- Current verified repository asset inventory:
  - Type 1: 23 PNG.
  - Type 2: 23 PNG.
  - Type 3: 26 GIF with 26 poster PNG files.
  - Type 4: 1 GIF prototype.
  - Type 5: 1 GIF prototype.
  - Total Store entries: 74 physical profile skins.
- Type 4 and Type 5 remain explicitly labeled as prototypes with one installed item each. Their counts are not inflated.
- Fixed both `assets/profile/type2/catalog_type2.json` and `catalog_type2_qhd.json`: removed the stale `_QHD` filename suffix so manifest entries match the 23 PNG files physically stored in `assets/profile/type2/`.
- Added `assets/profile/type4/catalog_type4.json` and `assets/profile/type5/catalog_type5.json` to describe the single actual prototype GIF in each directory.
- Added `test/profile-skin-catalog.test.js` to verify the physical counts, manifest/file correspondence, and Type 4/5 prototype cardinality.

### Fizzo public Book ID directory
- The team provider remains the source for book detail and preview chapter titles / `item_id` values. It does not expose chapter body text or a documented full-text reading endpoint; the supported read action continues to hand off to the official Fizzo share page/app. No unverified chapter endpoint or alternate app-platform API was introduced.
- `src/plugins/user/fizzo.js` discovery is now broader:
  - Keyword search tries domain-scoped, quoted share-page, and `inurl:page/share/` query patterns.
  - Default discovery uses three general public share-page patterns instead of a single generic phrase.
  - Google, DuckDuckGo, and Bing are queried explicitly for each pattern. Results are merged, deduplicated by numeric Book ID, and then restricted to HTTPS `fizzo.org` / `www.fizzo.org` URLs with exact `/page/share/` path and a numeric `bid` or `book_id`.
  - Candidate extraction checks URL/link/display URL and snippet/content fields; HTML-escaped ampersands, JSON-escaped slashes, and common Google/DDG redirect parameters are normalized before validation.
  - Search attempts are retained as structured diagnostics without logging message contents or arbitrary scraped page payloads.
- Search result selection continues to show title and Book ID. A selected Book ID opens the provider-validated detail card, Copy Book ID action, and chapter list. Chapter entries continue to show their title and Chapter ID, with copy action and official Fizzo app handoff.
- Empty result pages no longer discard pagination: if a public search provider indicates more index results, the list provides a Next Page row even when the current page contains no validated Fizzo Book ID. A later empty page still provides Previous Page navigation.
- Fizzo page card copy now distinguishes page index from a known total; it says whether more results are available or the current index reports the last page.
- Public index search is not a Fizzo catalogue API. Results remain limited to share pages indexed by search providers and can be incomplete, delayed, regional, or absent. The feature is designed to surface discoverable Book IDs, not to guarantee all books in Fizzo's library.

### Changed files
- `src/plugins/user/loadout.js`
- `src/plugins/user/store.js`
- `src/plugins/user/fizzo.js`
- `assets/profile/type2/catalog_type2.json`
- `assets/profile/type2/catalog_type2_qhd.json`
- `assets/profile/type4/catalog_type4.json`
- `assets/profile/type5/catalog_type5.json`
- `test/loadout-pagination.test.js`
- `test/player-store-navigation.test.js`
- `test/profile-skin-catalog.test.js`
- `test/fizzo-command.test.js`

### Verification
- GitHub Actions run #52691409880 for exact code commit `cbad0247639a0ed975f3bc5df9596fb48c2f542e` completed SUCCESS.
- `npm ci`: passed.
- `npm run check`: 141/141 JavaScript files passed.
- `npm test`: 355 tests passed; 0 failed.
- Isolated NEXORA suite: 150/150 passed.
- OCARLIZ Engine Python source validation: passed.
- Python foundation suite: 9 tests run; 1 optional dependency test skipped.
- Remaining runtime verification: Termux/WhatsApp must confirm actual single-bubble image+native-flow rendering, active-skin section rendering, Store counts after the local asset installer, and live indexed Fizzo title-search yield / Book ID copy / Chapter ID copy / official-app handoff. CI uses fixture results for web discovery and does not prove current external search-provider availability.
- Profile Canvas text-coordinate correction remains pending the annotated profile screenshot; no coordinates were changed speculatively.


### Final asset-manifest alignment and verification — 30 December 2026
- Type 4 and Type 5 prototype manifest IDs now match the exact IDs returned by `listProfileSkins()` after the physical filename prefix is removed (`01_arcanum_sovereign`). Added a test assertion to prevent the manifest and Loadout resolver from diverging again.
- Final verified code/test commit: `3f1f4278bfbae84d75febf69edb9cefadee6c40e`.
- GitHub Actions run #52692048819 for that exact commit completed SUCCESS:
  - `npm run check`: 141/141 JavaScript files passed.
  - `npm test`: 355/355 passed, 0 failed.
  - Isolated NEXORA suite: 150/150 passed.
  - OCARLIZ Engine Python source validation: passed.
  - Python foundation suite: 9 tests run; 1 optional dependency test skipped.
- The profile Canvas coordinate/layout correction remains intentionally unmodified until the annotated reference image is attached; existing coordinates are not guessed or overwritten.

### Type 2 profile card — Player Identity text layout correction — 30 December 2026
- Reviewed the user-provided 2560×1440 Type 2 profile screenshot against `assets/profile/type2/coordinates_type2.json` and `src/services/profile-card-renderer.js`.
- Root cause: the wide `PLAYER IDENTITY` panel was passed through the generic stacked `card()` renderer. Skin tier, premium remaining time, and premium expiry were all drawn in one left-aligned text column, causing the strings to collide visually with the baked decorative icons/dividers.
- Added `getPlayerIdentityTextLayout()` and a dedicated Type 2 Player Identity renderer. The title is centered; SKIN TIER, PREMIUM TIME, and PREMIUM UNTIL are drawn in three bounded horizontal lanes with separate label/value baselines. Other secondary cards retain their existing renderer.
- Added a geometry regression test validating all three lanes remain inside the supplied panel and do not overlap.
- Changed files: `src/services/profile-card-renderer.js`, `test/profile-card-renderer.test.js`.
- Verification pending: run `npm run check`, `npm test`, inspect CI for the exact final commit, then confirm visual rendering on Termux/WhatsApp. The screenshot is a reference, but pixel-level verification still requires a generated runtime card from the deployed assets.


## Fizzo Novel curated library, public index scraper, and internal remake metadata — 30 December 2026

### User-facing attribution policy
- Fizzo remake/source attribution is represented only by `FIZZO_REMAKE_METADATA` in `src/providers/fizzo-novel/public-index/index.js`, with `visibility: 'internal-only'`.
- Do not render the internal source/remake attribution in WhatsApp messages, native-flow labels/descriptions, quick replies, command menus, Canvas/PNG cards, website HTML/CSS/JS, captions, or command output.
- Regression tests scan the visible Fizzo command renderer, Canvas renderer section, web page, and web client for internal attribution strings. Separate metadata test confirms the internal metadata values and visibility policy.

### Curated Fizzo library
- `assets/fizzo/fizzo-curated-catalog.json` remains the source of truth for 21 manually supplied Book IDs and titles in seven categories. Every entry has a validated HTTPS share URL whose `bid` matches the numeric Book ID.
- `src/services/fizzo-curated-catalog.js` validates category IDs, titles, unique Book IDs, share host/path, and pagination. The first/last page uses a six-book page size.
- `src/plugins/user/fizzo.js` now exposes the stable local search action `.fizzo catalog search <keyword> [--page n]`, matching title, Book ID, and category names without requiring an external search provider.
- The default `.fizzo` opens the curated Library home. Its interactive button list includes:
  - Browse the seven categories.
  - View all 21 curated titles and Book IDs.
  - Search the saved curated library.
  - Search public Fizzo share pages.
  - Open Chapter ID guidance and the command guide.
- Each native `single_select` section has a populated `highlight_label`. Book rows show title plus Book ID and open the canonical `.fizzo <book_id>` detail flow. Category/all/search result rows preserve filters during Previous/Next pagination.
- Fizzo home Canvas is an overview card (one visual page); it no longer implies a second page when the card itself is not paginated. The SVG icon shell and 1600 × 900 landscape Canvas renderer remain used for home, categories, curated results, public search, detail, and chapter lists.

### Public-index scraping provider
- Added the provider intake record at `src/providers/fizzo-novel/public-index/INTAKE.md`. The ESM DDG HTML/Lite provider is deliberately separate from the existing Rin imup metadata/chapter-preview provider.
- The user-supplied CommonJS/HTML-scraping sample was adapted into the project's ESM and built-in Node Fetch conventions. No new Axios or Cheerio dependency was added.
- `src/providers/fizzo-novel/public-index/index.js` parses DDG HTML and Lite result pages and extracts title, description/snippet, canonical Fizzo share URL, and numeric Book ID. It normalizes DDG redirect URLs and HTML-escaped values before domain validation.
- Safety/limits: maximum five index pages, bounded delay (minimum 1,200 ms), bounded timeout, maximum 1.5 MB response body, and maximum 60 deduplicated results. Share-page verification follows only a bounded redirect chain while staying on official HTTPS Fizzo hosts.
- Auto fallback to DDG Lite now covers ordinary DDG HTML failures and empty result pages. HTTP 202/403/429 and anti-bot/CAPTCHA challenges stop the DDG flow without attempting to bypass the challenge or switching endpoints.
- The public-index search is an index of discoverable public share pages, not Fizzo's private/internal catalogue; its results can be incomplete, delayed, region-dependent, or absent. The 21 curated books remain available independently of public index availability.
- Chapter detail and Chapter ID previews still use the existing Rin imup provider. The provider exposes public book metadata, chapter titles, and `item_id`; it does not expose a verified chapter-body endpoint. Full reading remains on the official Fizzo share page/app; OCARLIZ does not download or reproduce chapter text.

### Fizzo Studio website
- `/fizzo` now includes an explicit mode toggle to build either `.fizzo search <keyword>` for public web discovery or `.fizzo catalog search <keyword>` for the saved 21-book library.
- A keyword in curated mode cannot be combined with Chapter ID mode or a Book ID/share URL. Book ID/share input still opens detail or Chapter ID list mode.
- The web page reads the same validated curated catalog JSON, displays title and Book ID, supports category/title/ID filters and Copy Book ID, and opens only official Fizzo share links.
- Website copy describes public metadata and official-app reading; it does not claim the integration is a full chapter reader.

### Changed files
- `src/plugins/user/fizzo.js`
- `src/providers/fizzo-novel/public-index/index.js`
- `src/providers/fizzo-novel/public-index/INTAKE.md`
- `src/providers/fizzo-novel/rin-imup/README.md`
- `src/web/public/fizzo.html`
- `src/web/public/fizzo.js`
- `test/fizzo-command.test.js`
- `test/fizzo-curated-catalog.test.js`
- `test/fizzo-public-index.test.js`
- `test/fizzo-web.test.js`

### Verification
- GitHub Actions run #52720460918 for code/docs commit `50e205b0a9ee3f4dc0b642d88f9d5c370a12e9c7` completed SUCCESS.
- `npm run check`: 143/143 JavaScript files passed.
- `npm test`: 378 tests passed; 0 failed.
- Isolated NEXORA suite: 150/150 passed.
- OCARLIZ Engine Python source validation: passed.
- Python foundation suite: 9 tests run; 1 optional dependency test skipped.
- Remaining runtime checks: Android Termux/WhatsApp rendering of the landscape Canvas and native `highlight_label`, live DDG HTML/Lite availability/rate-limits, Fizzo metadata endpoint compatibility, Copy Book ID/Chapter ID, and official-app handoff. CI uses mocked search responses and does not prove live third-party availability or WhatsApp device rendering.


## Type 2 profile text alignment — 30 December 2026

- Reference: user-provided current Type 2 profile render compared with the target layout image.
- Root cause: the identity bar rendered the name and full WhatsApp JID as two left-aligned lines; rank metrics omitted their LEVEL/XP labels; secondary cards used a generic stacked layout even though the reference uses centered single-line summaries.
- Updated the Type 2 renderer to show the identity as one centered line (name, premium status, and contact without the PN `@s.whatsapp.net` suffix; LID identifiers retain their `@lid` marker), add LEVEL and XP labels above their values, and center the AI Relationship, Premium, and Account Safety summaries.
- Player Identity keeps its three separate fields but uses a more balanced 40/30/30 lane split, a clearer heading, and larger label/value text.
- Changed files: `src/services/profile-card-renderer.js`, `test/profile-card-renderer.test.js`, `PROJECT_STATE.md`.
- Added regression checks for the identity line, JID normalization, metric label/value positioning, and centered secondary card coordinates.
- CI run [#52768239735](https://github.com/razzaqinspires/ocarliz-bot/actions/runs/52768239735) completed SUCCESS on the final alignment implementation and PN/LID normalization.
- `npm run check`: 143/143 JavaScript files passed.
- `npm test`: 381 passed, 0 failed.
- Isolated NEXORA suite: 150 passed, 0 failed.
- OCARLIZ Engine Python source validation passed. Python foundation suite: 9 tests run, 8 passed and 1 skipped because the optional PyTorch training extra is not installed.
- Two earlier intermediate CI attempts failed only on the new PN JID display assertion; the suffix-normalization implementation was corrected, PN/LID distinction was added, and the final CI run above passed.
- Termux image generation and WhatsApp visual inspection remain pending; CI does not verify the final visual appearance on a connected device.


## Owner CLI safe shell syntax expansion — 30 December 2026

- Root cause: src/services/owner-cli.js rejected shell metacharacters before parsing commands. This blocked quoted echo labels and grep -E patterns containing | in owner diagnostics.
- Expanded the Owner CLI into a constrained shell-like parser while retaining spawn with shell:false and executable allowlists.
- Supported syntax: single/double quotes, escaped characters, &&, ; sequential chaining, pipelines (|), safe input/output redirection (<, >, >>), 2>&1, $HOME/$PWD, backtick command substitution, and $(...) substitution. Substitution is limited to one read-only allowlisted command per expression and at most two nesting levels.
- Added bounded read-only Git commands for current branch, HEAD, and short status, plus safe echo, cat, grep, head, tail, and wc. Git fetch/pull remain restricted to origin and fast-forward-only pulls.
- Paths remain rooted inside the repository. Dotfiles, .env, config.local.js, node_modules, Git internals, database/runtime directories, sessions, auth material, backups, secrets, and symlink targets are not accessible through file operations. > refuses to overwrite an existing file; >> appends without truncation.
- Background execution (&), ||, arbitrary executable names, shell evaluation, and unrestricted environment-variable expansion remain blocked. Commands continue to use direct process spawning without a shell.
- Increased batch capacity from 8 to 12 steps for a complete labelled diagnostic report in one WhatsApp message.
- Changed files: src/services/owner-cli.js, src/plugins/owner/safeconsole.js, test/owner-cli.test.js, PROJECT_STATE.md.
- Added regression coverage for the exact requested diagnostic block, quoted pipe characters, pipelines, redirects, substitutions, and Git diagnostic allowlisting.
- Verification: GitHub Actions run [#52781265481](https://github.com/razzaqinspires/ocarliz-bot/actions/runs/52781265481) passed on branch HEAD `923432e3578a08c6ceb333259f7b8272964ef38d`; `npm run check` 143/143, `npm test` 390/390, isolated NEXORA 150/150, Python source validation passed, Python foundation 8 passed with 1 optional skip.
- Runtime follow-up on 30 December: the user still received the exact legacy rejection text. Inspection confirmed that remote `main` at `5bbddee78ddc7429619db1bd14deffb009dd35ed` still contains the old parser which rejects shell operators, while `fix/nexora-local-engine-bootstrap` contains the expanded parser. This points to the Termux runtime still using the old main checkout or a bot process that has not loaded the updated branch; it is not evidence that the new parser failed.
- Do not merge or update remote `main` without explicit instruction. Termux branch/status inspection, switching to the intended development branch when the worktree is clean, and restarting the bot remain pending. No user data, session, database, or secret file was changed.



### Owner CLI CI correction — 30 December 2026
- Exact CI run #52780428709 passed `npm run check` but failed one stale test assertion that still expected every pipe to be rejected. Safe pipes are now a supported feature, so the negative test now targets a pipeline containing the non-allowlisted `rm` executable.
- Updated Owner Diagnostics help to show the new 12-step batch limit.
- Re-run CI on the updated test/help commit before marking Owner CLI shell expansion verified.


### Owner CLI parser edge-case hardening — 30 December 2026
- Restricted npm start to the standalone coordinated-restart step; it can no longer bypass restart orchestration through redirection, stderr merging, or a pipeline.
- Command substitution now resolves only substitution expressions referenced by the current sequential segment. A different substitution in a later && segment is no longer executed early or redundantly.
- Added regression tests for segment-local substitution execution and the standalone restart guard.
- GitHub Actions run [#52781060583](https://github.com/razzaqinspires/ocarliz-bot/actions/runs/52781060583) for exact HEAD `663a3065aa48d2596de485d61457481d7200d053` completed SUCCESS.
- `npm run check`: 143/143 JavaScript files passed.
- `npm test`: 390 passed, 0 failed.
- Isolated NEXORA suite: 150 passed, 0 failed.
- OCARLIZ Engine Python source validation passed. Python foundation suite: 9 tests run, 8 passed and 1 optional PyTorch test skipped.
- Termux/WhatsApp private-chat smoke testing remains pending; CI does not exercise the connected bot runtime.


## Owner CLI approved branch switch — 30 December 2026

- Root cause: the Owner CLI already allowlisted `git fetch origin` and fast-forward-only `git pull`, but did not allow the intermediate `git switch fix/nexora-local-engine-bootstrap` command. The user therefore could not move the local checkout from the legacy branch to the intended development branch through the sandbox.
- Added one exact Git switch allowlist entry for `fix/nexora-local-engine-bootstrap`. Other branch names, `-c`, force options, and `git checkout` remain blocked. Git still performs its native working-tree safety checks; the owner must inspect `git status -sb` and preserve local changes before switching.
- Updated Owner Diagnostics help to include the approved branch switch and warn against switching with unreviewed local changes.
- Changed files: `src/services/owner-cli.js`, `src/plugins/owner/safeconsole.js`, `test/owner-cli.test.js`, `PROJECT_STATE.md`.
- Added parser rejection/acceptance coverage and updated the sequential fetch → switch → remote history → fast-forward pull workflow test.
- Verification is pending for `npm run check`, `npm test`, and GitHub Actions on the exact implementation commit. Termux/WhatsApp runtime verification remains pending.


## Owner Flow Orchestrator A–Z and managed Ollama recovery prototype — 31 December 2026

### Objective and architecture
- Added an Owner-only A–Z graph orchestrator for designing and navigating an architecture as persistent nodes A through Z.
- The default graph links adjacent nodes in both directions. Owner can add one-way or bidirectional edges to create branches, shortcuts, and cycles. Route planning uses breadth-first search over enabled nodes.
- This is a graph/navigation prototype: nodes currently represent architecture stages and metadata; they do not execute arbitrary code or scripts.
- Added persistent graph state in the dedicated `owner-flow-state` JSON database namespace. The state stores node labels/descriptions, enable state, visit counters, directed edges, cursor, route, history, redo and named checkpoints.
- Back/redo use the execution history, so a one-way graph edge can still be reversed as an undo operation. A disabled node cannot become active through history, checkpoint restore or reset. A checkpoint route is discarded if later graph edits make it invalid.
- Reset changes only the cursor/history position back to A; it preserves graph topology, labels, visit counters and checkpoints.
- Added a per-engine mutation queue so concurrent Owner graph operations serialize before persistence.

### Owner command surface
- Added hidden Owner-only `.flow` command with a native `single_select` menu and plain-text command instructions.
- Navigation: `.flow status`, `.flow graph`, `.flow nodes`, `.flow next`, `.flow back`, `.flow redo`, `.flow route <A-Z>`, `.flow goto <A-Z>`.
- Topology: `.flow link <A> <B> [both|oneway]`, `.flow unlink <A> <B> [both|oneway]`.
- Node metadata: `.flow node <A> label <text>`, `.flow node <A> description <text>`, `.flow node <A> enable|disable`.
- Recovery: `.flow checkpoint <name>`, `.flow return <name>`, `.flow reset`.
- A cycle can be represented by adding a return edge, for example `.flow link Z A both`. Route search avoids revisiting nodes; history remains available for backtracking.

### Remote AI and local Ollama runtime
- Existing remote OCARLIZ AI remains the first provider path. Its health route is checked separately by `.flow ai status`; inference requests continue to use the existing remote chat endpoint.
- Added `OllamaRuntimeManager` to inspect the configured Ollama API, executable/version, installed model names, platform/architecture and persistent recovery settings.
- The existing AI fallback chain remains intact: remote OCARLIZ AI → local Ollama → tgpt → Gemini. When the remote chat request fails, AIService now asks the runtime manager to ensure the local Ollama runtime is available before attempting local inference.
- Added detached background launch of `ollama serve` with `spawn(..., shell:false)`. Child-process exit/error events clear the manager's tracked process handle so a later recovery attempt can relaunch it.
- Owner command `.flow ai bootstrap` performs the first setup. On Termux, it installs the TUR repository package and the `ollama` package through `pkg`, then starts the daemon. Automatic start/install-on-fallback settings are persisted only after bootstrap succeeds.
- After successful bootstrap, future fallback attempts can automatically start Ollama and install it if it is later missing. Before bootstrap, ordinary AI fallback does not silently install system packages.
- Ollama is not an official supported Termux target. The Termux path uses the community TUR repository; this is distinct from the official Ollama Linux installer. Non-Termux platforms return a manual-install status instead of running an incompatible installer.
- Model download is explicit, not automatic: `.flow ai model pull <model>`. This avoids silently using mobile data/storage for a potentially large model. Default configured model remains the existing `llama3.2:3b`.
- `.flow ai auto on|off` controls persisted fallback recovery/install behavior after bootstrap. `.flow ai status` reports remote gateway/inference readiness, local API/binary/model status, and existing tgpt/Gemini readiness.

### Changed files
- `src/services/owner-flow-engine.js`
- `src/services/ollama-runtime-manager.js`
- `src/plugins/owner/flow.js`
- `src/core/application.js`
- `src/database/database-manager.js`
- `src/services/ai-service.js`
- `test/owner-flow-engine.test.js`
- `test/ollama-runtime-manager.test.js`
- `test/owner-flow-plugin.test.js`
- `test/ai-service.test.js`

### Verification
- GitHub Actions run [#52950818757](https://github.com/razzaqinspires/ocarliz-bot/actions/runs/52950818757) completed SUCCESS on implementation/test HEAD `be6321495a802e30202c557b6e68cee86e71c513`.
- `npm ci`: passed.
- `npm run check`: 146/146 JavaScript files passed.
- `npm test`: 417 passed, 0 failed.
- Isolated NEXORA suite: 150 passed, 0 failed.
- OCARLIZ Engine Python source validation: passed.
- Python foundation suite: 9 tests run, 8 passed and 1 optional PyTorch-related test skipped.
- Regression coverage includes A–Z initialization, bidirectional/one-way edges, route traversal, back/redo, checkpoint restore, invalidated routes, disabled nodes, concurrent mutations, plugin single-select controls, remote/Ollama status presentation, Termux TUR bootstrap, detached daemon startup, recovery settings, unsupported-platform status, and AI fallback integration.
- CI uses mocked process/network calls. It does not install Ollama on the user's device, download a model, confirm the remote AI endpoint's live availability, or exercise WhatsApp/Termux runtime.
- Pending device verification: deploy the branch to the user's clean Termux checkout, run `npm run check` and `npm test` locally, restart OCARLIZ, check `.flow ai status`, then explicitly run `.flow ai bootstrap` if Ollama setup is approved. Model download remains a separate Owner action. No live Termux install/model pull has been performed by this implementation.
- Branch remains `fix/nexora-local-engine-bootstrap`; `main` was not changed. No `.env`, credential, WhatsApp session, existing database file or backup was modified.


## Owner CLI and JavaScript eval group access — 1 January 2027

### Root cause
- The first group-access change allowed the constrained `$ ...` Owner CLI but deliberately retained a private-chat-only guard for `=>` JavaScript evaluation.
- The owner requested that both Owner operator modes work in groups.

### Implemented on `fix/nexora-local-engine-bootstrap`
- Allow a configured/verified owner to use both `$ ...` sandboxed Owner CLI and `=>` JavaScript eval in group chats.
- Both operators still pass the existing owner identity validation before execution.
- Preserve the hard group-mute gate; no Owner CLI or JavaScript eval executes while the group bot is muted.
- Preserve the inbound/outbound distinction: outgoing `fromMe` group messages remain ignored and cannot invoke either operator.
- Eval results and errors are sent to the same group where the command was received. Other group participants can therefore see the code's returned output.
- Preserve existing PN/LID routing, echo suppression, eval size limit, result-delivery behavior, and the separate shell-disabled allowlisted Owner CLI implementation.

### Changed files
- `src/events/message-handler.js`
- `test/message-handler-echo.test.js`
- `PROJECT_STATE.md`

### Verification
- GitHub Actions for this implementation commit is pending.
- Added regression coverage for owner eval success/routing in a group, non-owner denial, group-mute denial, and ignored outgoing `fromMe` group messages.
- Termux and live WhatsApp group verification remain pending. CI cannot establish the state of the linked runtime.
- `main`, WhatsApp sessions, databases, backups, local configuration, and secrets were not modified.


## Murid Bot Referral and Independent Affiliate Marketing port — 1 January 2027

### Target branch
- Ported into the existing `fix/nexora-local-engine-bootstrap` branch. No replacement feature branch was created.
- This is a targeted feature port from the already integrated Murid Bot/Affiliate implementation in `main`; the divergent `main` history was not merged into this NEXORA branch.
- Existing NEXORA Instagram service, Permission Gate, local engine bootstrap, Owner CLI, player features, menfess, and other branch-specific code were retained.

### Murid Bot registration and student referral
- Added `MuridBotReferralService`, `.muridbot`, `.daftarmuridbot`, and `.referral`.
- Student referral is distinct from Affiliate Marketing. A paid and owner-approved Rp40,000 registration can award Rp10,000 student-referral commission; Rp30,000 is allocated to the mentor/program.
- Registration uses configured payment methods but separate registration invoice databases; it does not grant or extend Premium.

### Independent Affiliate Marketing
- Added `AffiliateMarketingService` and `.affiliate`. Affiliate enrollment does not require Murid Bot student registration.
- Adds campaign catalog, CPC/CPA/CPL/CPS models, public `/go/:token` tracking links, click/conversion review, a separate wallet and ledger, and manual withdrawals.
- Advertiser funding references are normalized and unique across campaigns to prevent duplicate funding entries.
- CPS sale values and rewards are bounded to safe integer rupiah amounts; new conversions are rejected when the campaign has no remaining funded balance.
- Owner operations include `.affiliate campaign inspect ID` and private-chat-only `.affiliate withdrawal-detail REQUEST_ID`. Group chats cannot display payout account details.
- Campaign funding and bank/e-wallet payout remain manual records. No automatic advertiser deposit verification, ad-network postback, or actual bank transfer is implemented.

### Access, web, persistence, and tests
- SELF mode keeps ordinary commands restricted but explicitly allows onboarding commands and approved aliases.
- Menu shows the Murid Bot / Referral / Affiliate hub in restricted SELF mode; normal mode retains the existing Player Center.
- Public Cloudflare tracking bypass is limited to a correctly formatted `/go/<24-hex-token>` path. The private dashboard access gate remains intact.
- Added separate JSON database namespaces and regression tests for referral, independent affiliate enrollment, campaign funding, conversion settlement, wallet withdrawal, tracking-route isolation, and SELF-mode menu/access.
- Full target-host verification remains required. This port does not alter NEXORA Instagram session, queue, media, or publication workflows.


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


## Main integration — development branch consolidation — 1 January 2027

### Integration source and method
- Integrated the stabilized `fix/nexora-local-engine-bootstrap` feature line into `main` using a two-parent merge commit. Source branch HEAD: `e1f7d02d50718d86ec0f963d10234099b9200a56`; pre-merge `main` HEAD: `39377f9ad883b63a52e8ec57fade70b7bdf8dcda`.
- Preserved `main`-only Search V2 source, Python bridge files, `.gitignore`, local config example, and the latest NEXORA engine installer / CLI / search implementation.
- Integrated the development-line additions: Owner Flow and Ollama recovery, Fizzo Novel, Group Tools, Menfess, RPG World, extended profile/loadout/store/quest systems, Feature Provider Engine, recovery notifications, and associated tests/assets. Murid Bot and Affiliate code was reconciled with the existing main hardening implementation.
- Historical, backup, superseded remote-API and already-integrated branches were not replayed as separate commits. Their unique required functionality was either already present in main or superseded by the selected development line.

### Conflict-sensitive reconciliation
- Retained the latest `main` NEXORA pinned snapshot `695e1898d9204712e8351bd6087b90300719f54d`, current installer manifest, typed Instagram search command, and hardened child-process logging/redaction.
- Retained target's constrained Owner CLI shell parser, group support, Owner Flow, and other feature-specific application registrations.
- Combined target's WhatsApp event pipeline with `isOwnerActor` from the main Ebot owner-identity design. Private outbound owner commands use only the connected socket identity; verified private Ebot self-chat is narrowly recognized; normal outbound group messages remain ignored except the exact Ebot mute control. Both Owner CLI and Owner eval remain available to verified owners in groups after the hard group-mute gate.
- Retained target's PN/LID normalization and alias-aware private Ebot self-chat matching, plus owner-group CLI/eval regression coverage.
- Preserved all main-only Search V2, Python integration, local configuration example, and ignore rules.

### Verification boundary
- Source development line CI run #1377 passed on `e1f7d02d50718d86ec0f963d10234099b9200a56` before integration. This is not a substitute for CI on the new merge commit.
- CI for the exact merge commit must pass `npm ci`, `npm run check`, NEXORA setup, `npm test`, Python source validation, and OCARLIZ Engine foundation tests before declaring the integration validated.
- Termux, WhatsApp Android native-flow rendering, live Ebot group identity, Owner eval group routing, Fizzo live indexing, Cloudflare route availability, Ollama TUR bootstrap/model presence, and Instagram authentication/publication remain device/runtime checks.
- No `.env`, credential, WhatsApp auth state, runtime database, local session, backup, or media was added or modified by the merge.


## Owner CLI primary-main branch update access — 1 January 2027

### Root cause
- The sandboxed Owner CLI allowlist retained a single exact `git switch fix/nexora-local-engine-bootstrap` rule from the previous development-branch workflow. After consolidation, the repository's intended working branch became `main`, so the user's `git switch main` command was rejected.

### Implementation
- Replaced the single exact switch rule with `git switch main` only.
- Updated Owner CLI help examples to use `main` for both switch and fast-forward-only pull.
- Updated regression tests to allow `git switch main`, reject switching to the old feature branch and other unsafe switch variants, and exercise the main update workflow.
- Preserved shell-disabled process execution, origin-only fetch/pull, `--ff-only` enforcement, safe branch-name validation for pull, working-tree safety checks by Git, and protected-path restrictions.

### Changed files
- `src/services/owner-cli.js`
- `src/plugins/owner/safeconsole.js`
- `test/owner-cli.test.js`
- `PROJECT_STATE.md`

### Verification boundary
- Source change prepared against `main` HEAD `0c6e71fb24e0704064700dcff13cb7d862d5a37d`.
- GitHub Actions for the exact implementation commit must pass `npm run check` and `npm test` before this change is considered CI-verified.
- Termux sandbox command acceptance and actual fast-forward pull require user-side runtime verification.
- No branch was created or deleted. No local files, database, backup, session, `.env`, or credentials were accessed or modified.


## Termux regression remediation after main update — 1 January 2027

### Reported verification and root causes
- The owner reported a Termux `npm test` run on the locally fast-forwarded `main` snapshot `caac1d306efe4d80e8b635eae99228fa7b38f4e3`: 83 test files, 471 tests, 467 passed and 4 failed.
- Ebot PUBLIC-mode failure: the combined owner-operator identity (`isOwnerActor`, which includes a verified private Ebot self-chat) was passed into the access-mode bypass. That made an Ebot self-chat bypass PUBLIC and continue into user persistence. The access-mode gate must receive only `isConfiguredOwner`; the combined identity remains available for the owner operator context after access is granted.
- Premium list failure: `.premium buy` did not set the explicit `PAYMENT METHODS · INVOICE` section highlight label expected by the shared native-list contract.
- Carousel failure: carousel URL buttons used `open_webview`/`link` instead of the repository's `cta_url`/`display_text`/`url`/`merchant_url` contract used by the shared native-flow sender.
- Search V2 fallback failure: the generic `single_select` text fallback printed every row ID, exposing internal `.gsearchv2 --open <token>` selection tokens.

### Fix applied
- Split configured-owner authorization from the combined owner-operator identity. Only a configured owner can bypass PUBLIC/SELF access mode. A trusted Ebot self-chat still follows `ebotEnabled` in SELF and remains blocked in PUBLIC except the exact recovery trigger.
- Add the explicit Premium checkout highlight label.
- Serialize carousel web links using the existing native-flow `cta_url` structure.
- Suppress only opaque `--open` selection IDs in text fallbacks, retain ordinary visible command IDs, and explain how to retry an interactive selection. Extend the regression test to check both token privacy and ordinary command fallback.

### Changed files
- `src/events/message-handler.js`
- `src/plugins/user/premium.js`
- `src/core/command-context.js`
- `test/search-list-v2.test.js`
- `PROJECT_STATE.md`

### Verification
- User-reported baseline: `npm run check` passed 156/156 JavaScript files; `npm test` failed 4 of 471 tests on the Termux checkout. This is a user-provided runtime log, not GitHub Actions.
- GitHub Actions run #1380 for exact implementation commit `1180a4c3dea3a734c5e74da5a6e6afd439437474` completed SUCCESS: `npm ci`, `npm run check`, pinned NEXORA setup, setup-shell validation, `npm test`, Python source compilation, and OCARLIZ Engine foundation tests all passed.
- The success is repository CI evidence; the user's Termux test run still needs to be repeated after pulling and restarting the updated bot.
- Termux working tree contains untracked supplied assets and backups. These were not staged, deleted, reset, or otherwise modified. The user's local branch name remains `fix/nexora-local-engine-bootstrap` even though its commit was fast-forwarded to the `main` content; do not assume it is a clean `main` checkout.
- No `.env`, credential, WhatsApp session/auth state, database, backup, or user media was committed or modified.


## Fizzo Library renderer and public discovery reliability — 1 January 2027

### Visual root cause and implementation
- Fizzo library list text was drawn at fixed baselines with the mode heading at y=157, nearly coincident with the SVG shell's top frame at y=144. Heading, page label, row text, and footer did not share a documented content grid.
- Rebuilt `assets/fizzo/fizzo-library-shell.svg` as a blank 1600×900 shell aligned to separate header, six-row, empty-state, and footer regions.
- Added `assets/fizzo/fizzo-library-coordinates.json` and made `CanvasService.fizzoNovelListCard` consume that map. The header now sits within the panel; row icons, title, Book ID/meta, optional subtitle, and footer use fixed offsets with bounded text fitting.
- Empty public search no longer renders six unexplained empty slots. The canvas displays a centered status card identifying provider-unavailable, rate-limited, or genuine no-match states. The regular chapter/list shell is retained for non-library modes.
- Generated a matching blank visual concept at 1600×900 and reconstructed the committed shell as editable SVG vectors; the coordinate map is the renderer's source of truth.

### Public search fetch diagnosis and fix
- The user's Termux output reported `fetch failed | fetch failed` from the DDG HTML/Lite sources.
- Existing public discovery already queried Google, DuckDuckGo, and Bing, but `normalizeFizzoShareUrl` did not decode Bing's `bing.com/ck/a?u=a1...` result redirect. Valid Fizzo share results from Bing could therefore be discarded.
- Added safe Bing redirect decoding in both candidate normalization paths.
- Added a dedicated Bing RSS fallback using Node's native HTTPS client after ordinary DDG network/empty failures. It enforces an allowlisted `www.bing.com/search` target, response-size bounds, HTTPS, numeric Book ID extraction, and canonical Fizzo share domain validation.
- Auto mode still stops on explicit provider rate-limit/CAPTCHA responses; it does not attempt to bypass anti-bot challenges. `--provider bing-rss` is available for an explicit retry.
- Fizzo search replies now distinguish unavailable providers from a genuine no-match result and show the provider failure summary. The empty-state Canvas receives the matching status and hint.

### Changed files
- `src/providers/fizzo-novel/public-index/index.js`
- `src/plugins/user/fizzo.js`
- `src/services/canvas-service.js`
- `assets/fizzo/fizzo-library-shell.svg`
- `assets/fizzo/fizzo-library-coordinates.json`
- `test/fizzo-public-index.test.js`
- `test/fizzo-command.test.js`
- `test/fizzo-canvas.test.js`
- `PROJECT_STATE.md`

### Verification boundary
- Regression tests added for Bing redirect decoding, Bing RSS parsing, auto fallback after ordinary network errors, refusal to switch provider after DDG rate-limit/CAPTCHA, explicit `--provider bing-rss`, unavailable-provider reporting, coordinate-map geometry, and empty-search Canvas rendering.
- CI run #1381 stopped at `npm run check` because the four new RSS XML/URL regular expressions were escaped one level too far; `npm test` was skipped. The regex literals were corrected before rerunning CI.
- GitHub Actions run #1381 failed at `npm run check` due to over-escaped regular expressions in the new Bing RSS parser; no test phase was run on that attempt. The parser regex literals were corrected in commit `37d8bf1705152203cbb560d161357522aab6f487`.
- GitHub Actions run #1382 for exact final fix commit `37d8bf1705152203cbb560d161357522aab6f487` completed SUCCESS: `npm ci`, `npm run check`, pinned NEXORA setup, shell validation, `npm test`, Python compilation, and OCARLIZ Engine foundation tests all passed.
- Bing RSS is a separate provider and still requires live Termux verification. If Bing also cannot be reached from the device network, the UI now reports provider unavailability rather than asserting that no Fizzo title exists.
- No `.env`, credentials, WhatsApp session/auth state, runtime databases, backups, or user media were modified.


## Premium, Affiliate, and Referral interface integration on main — 1 January 2027

### Root cause
- The local development checkout's fast-forward pull failed because its development branch had diverged from the remote branch.
- GitHub history inspection found that `main` had 82 commits not present on `fix/nexora-local-engine-bootstrap`, while the development branch had four unique commits after common base `e1f7d02`.
- A direct PR merge was not safe: GitHub marked PR #14 as `dirty` because the relevant plugin and menu files had evolved independently on `main`.
- The current `main` services already contained the newer Affiliate and Murid Bot Referral implementation, so replacing files from the stale branch would discard newer code.

### Integrated into main
- Ported only the still-relevant interface improvements while retaining the current main-branch service implementations.
- Normal `.menu` now separates Player Center destinations from independent Affiliate and Murid Bot Referral programs. SELF-mode onboarding access remains unchanged.
- `.premium` now explains implemented benefits, displays 7/30/90/365-day package details, provides native-flow package/program selection, and includes typed-command fallback instructions.
- `.affiliate` now explains CPC/CPA/CPL/CPS, identifies campaigns as funded/active listings, clarifies approval/funding requirements, and links to the independent Referral program.
- `.referral` now derives registration and commission splits from the service's exported constants and shows the scheme in unregistered/registered status views.
- Added regression coverage for the menu sections, Premium landing controls/text fallback, Affiliate program directory, and Referral economics.

### Changed files
- `src/plugins/system/menu.js`
- `src/plugins/user/premium.js`
- `src/plugins/user/affiliate.js`
- `src/plugins/user/referral.js`
- `test/menu-plugin.test.js`
- `test/premium-plugin-list.test.js`
- `test/affiliate-command.test.js`
- `test/referral-command.test.js`
- `PROJECT_STATE.md`

### Verification
- The predecessor implementation commit `a0e6901e3a2167968d2847604ca0c6003eff6b6a` passed GitHub Actions CI run #1385; this is evidence for the original implementation, not this new main-branch port.
- CI for the resulting main-branch integration commit is pending and must be checked before calling the integration verified.
- Termux `npm run check`, `npm test`, startup, and live WhatsApp single-select/text fallback rendering remain pending on the user's device.
- The old development branch is retained unchanged; no force-push, branch deletion, rebase, reset, local data changes, session changes, `.env`, or credential changes were performed.


### CI correction — 1 January 2027
- GitHub Actions run #1386 passed `npm ci`, `npm run check`, pinned NEXORA setup, and shell validation, then found one failure among 484 tests.
- The registered Referral status view exposed the commission-per-registration and earned/pending values but omitted the already tracked `summary.paid` amount. The regression test correctly required this value to be displayed.
- Added `Telah dibayarkan` using `summary.paid`; no assertion was weakened. Full CI is rerun for the corrective commit.


### Final CI verification — 1 January 2027
- GitHub Actions run #1387 for corrective commit `5ca2a56626942d62e072f5bfbfe3e6eff77be729` completed SUCCESS: [run #1387](https://github.com/razzaqinspires/ocarliz-bot/actions/runs/53106227914).
- `npm ci`: passed.
- `npm run check`: 156/156 JavaScript files passed.
- Pinned NEXORA Instagram engine setup and shell syntax validation: passed.
- `npm test`: 484 passed, 0 failed.
- Isolated NEXORA suite: 155 passed, 0 failed.
- OCARLIZ Engine Python source compilation: passed. Python foundation tests: 9 run, 8 passed, 1 optional PyTorch smoke test skipped because the PyTorch training extra is not installed.
- This is GitHub Actions evidence only. Termux `npm run check`, `npm test`, actual bot startup, WhatsApp rendering, and the device-local branch switch remain pending user-side verification.
- The old branch `fix/nexora-local-engine-bootstrap` remains at `43b5c5647501177d5a56b6e4066d136ca19f2f9f`; it was not deleted or rewritten.


## Item Drop 200-item catalog, PNG icon generation, and landscape notification — 1 January 2027

### Root cause
- `ItemDropScheduler` used a hardcoded array of five objects and selected all with equal probability.
- `CanvasService.itemDrop()` showed only text on the shared banner; it had no item art, dedicated landscape shell, or structured buff/stat panels.
- `.claim` awarded progression points by rarity but did not apply catalog-specific claim buffs.

### Implemented
- Added a validated 200-item JSON catalog across ten categories and six rarity tiers: 80 Common, 50 Uncommon, 30 Rare, 20 Epic, 15 Legendary, 5 Mythic.
- Added weighted rarity selection with 50/25/13/7/4/1 percent tier probabilities and uniform item selection within each tier.
- Item records include IDs/slugs, category/type, description/lore, PNG icon paths/index, rarity/colors, drop probability, points, claim buff, descriptive attributes, stack limits, and tags.
- `.claim` passes `buff.pointBonus` and `buff.qualityBonus` into the existing ProgressionRewardService. The 30-point daily cap and worker-calculated XP/coins remain intact.
- Added a Full-HD landscape template with a reserved central portal, three empty statistic panels, and footer timer.
- Rebuilt item-drop notifications to show the selected icon, name, rarity, buff, points, group, and .claim deadline. Renderer uses generated PNGs when present and vector fallback otherwise.
- Added `npm run assets:item-drop:generate` to render 200 transparent 512×512 PNGs, the 10×20 atlas, and a 1920×1080 background PNG from committed source files.

### Changed files
- `assets/item-drop/data/item_drop.json`
- `assets/item-drop/data/rarity-tiers.json`
- `assets/item-drop/templates/item-drop-notification-background.svg`
- `assets/item-drop/README.md`
- `src/services/item-drop-catalog.js`
- `src/services/item-drop-visuals.js`
- `src/services/item-drop-scheduler.js`
- `src/services/canvas-service.js`
- `src/plugins/user/claim.js`
- `scripts/generate-item-drop-assets.mjs`
- `package.json`
- `test/item-drop-catalog.test.js`
- `test/item-drop-claim.test.js`
- `test/item-drop-canvas.test.js`
- `README.md`
- `PROJECT_STATE.md`

### Verification
- Regression tests cover 200 catalog IDs and rarity counts, weighted selection, claim-buff application, and a 1920×1080 PNG renderer output.
- GitHub Actions for the implementation commit is pending.
- Termux PNG generation, bot startup, notification rendering, and live WhatsApp delivery remain pending device-side verification.
- No user/group databases, WhatsApp sessions, backups, .env files, or credentials were modified.


### Final CI verification — 1 January 2027
- GitHub Actions run #1388 for implementation commit `b7d700de0742b936f4eafb8a44805fb789a8902f` completed SUCCESS: [run #1388](https://github.com/razzaqinspires/ocarliz-bot/actions/runs/53115240141).
- `npm ci`: passed.
- `npm run check`: 158/158 JavaScript files passed.
- Pinned NEXORA engine setup and setup-shell validation: passed.
- `npm test`: 490 passed, 0 failed.
- Isolated NEXORA suite: 155 passed, 0 failed.
- OCARLIZ Engine Python source compilation: passed. Python foundation tests: 9 run, 8 passed, 1 optional PyTorch smoke test skipped because the PyTorch training extra is not installed.
- Generated local asset package was independently validated: 200 separate 512×512 RGBA PNG icons, 10×20 atlas, 1920×1080 background, 200 icon files in the ZIP, and ZIP integrity check passed.
- The repository contains the JSON catalog, SVG source template, renderer, and deterministic PNG generator. Run `npm run assets:item-drop:generate` on Termux to materialize the 200 PNGs under `assets/item-drop/icons/`; the supplied ZIP also contains the generated PNGs for direct extraction.
- This CI result does not verify Termux runtime, WhatsApp media rendering, or the user's local asset extraction. Those remain device-side checks.
- No existing user databases, group metadata, WhatsApp sessions, backups, .env files, or credentials were changed.


### CI asset-generation verification — 1 January 2027
- GitHub Actions run #1389 for workflow/artifact commit `6d35e58817b6f80f9089786ff6e76f5646f3ccd8` completed SUCCESS: [run #1389](https://github.com/razzaqinspires/ocarliz-bot/actions/runs/53115535399).
- `npm ci`: passed. `npm run check`: 158/158 JavaScript files passed.
- NEXORA setup and shell validation: passed.
- `npm run assets:item-drop:generate`: passed and reported 200 generated icons, a 10×20 atlas, and a 1920×1080 background PNG.
- `npm test`: 490 passed, 0 failed. Isolated NEXORA suite: 155 passed, 0 failed.
- OCARLIZ Engine Python source compilation: passed. Foundation tests: 9 run, 8 passed, 1 optional PyTorch smoke test skipped because the training extra is not installed.
- GitHub Actions uploaded artifact `ocarliz-item-drop-assets-200`, artifact ID `18390674649`, 26,329,386 bytes, 14-day retention. The ZIP contains 200 per-item PNGs plus the atlas and background PNG.
- The artifact was downloaded and its ZIP integrity, 200 icon count, and PNG contents were checked. A normalized project-root ZIP and a detailed ImageGen landscape background/preview are supplied with this conversation.
- Device-side Termux extraction/startup and WhatsApp image/quick-reply verification remain pending; no live WhatsApp runtime is claimed.


### Renderer icon-ID correction — 1 January 2027
- A catalog item ID and the per-drop event ID have different purposes. The scheduler originally overwrote the catalog ID with a unique claim event ID before CanvasService resolved the PNG file path.
- Preserved the catalog reference as `activeDrop.itemId` and kept the unique `activeDrop.id` for claim idempotency/event IDs.
- CanvasService now resolves the icon using `itemId` first. Added a scheduler regression test to keep these identities separate.
- CI for this correction is pending; no change to reward caps, user/group databases, or WhatsApp auth state.


### Final CI verification after catalog/icon identity correction — 1 January 2027
- GitHub Actions run #1390 for commit `4f242c3ce765d7dc79222466ac113f768bbbe17e` completed SUCCESS: [run #1390](https://github.com/razzaqinspires/ocarliz-bot/actions/runs/53116054421).
- `npm ci`: passed. `npm run check`: 158/158 JavaScript files passed.
- NEXORA setup, shell validation, and `npm run assets:item-drop:generate`: passed. Generator output confirmed 200 icons and a 1920×1080 background.
- `npm test`: 491 passed, 0 failed. Isolated NEXORA suite: 155 passed, 0 failed.
- OCARLIZ Engine source compilation: passed. Python foundation tests: 9 run, 8 passed, 1 optional PyTorch smoke test skipped because the training extra is not installed.
- Uploaded artifact `ocarliz-item-drop-assets-200`, ID `18392387462`, 26,329,386 bytes. Artifact retention is 14 days.
- Correctness fix: the scheduler now stores the catalog identity as `activeDrop.itemId` while retaining `activeDrop.id` as the unique claim/reward event ID. CanvasService resolves PNG assets with the catalog ID. Regression test confirms the IDs remain distinct.
- Final runtime boundary remains unchanged: Termux extraction/startup and live WhatsApp media/quick-reply display still require device-side verification.

## Owner CLI read-only Git status allowlist on main — 2 January 2027

### Root cause
- The main-branch OWNER CLI accepted only `git status --short` and `git status -sb`; plain `git status` and `git status --short --branch` were rejected even though they are read-only diagnostics.
- The development branch had diverged from the more recent main line (95 commits unique to main and 5 unique to the source branch). GitHub marked the whole-branch PR #15 as conflicting, so the stale branch was not merged wholesale.
- The Premium/Affiliate/Referral interface work already has a separate main integration record. This port is limited to the remaining OWNER CLI correction.

### Implemented on main
- Added a shared strict validator for exactly four read-only forms: `git status`, `git status --short`, `git status -sb`, and `git status --short --branch`.
- Reused that validator in normal command validation and bounded read-only command substitution.
- Kept paths and unapproved options blocked, including `git status .`, `--ignored`, and `--porcelain=v1`.
- Updated OWNER CLI help, README allowlist documentation, and regression tests.
- Ported the remaining non-obsolete registered Referral status improvement: an explicit code-sharing instruction and an `Affiliate Marketing` quick reply. The newer main-branch Premium owner-approval wording was retained.

### Changed files
- `src/services/owner-cli.js`
- `src/plugins/owner/safeconsole.js`
- `src/plugins/user/referral.js`
- `test/owner-cli.test.js`
- `test/referral-command.test.js`
- `README.md`
- `PROJECT_STATE.md`

### Verification
- Regression tests now cover the four accepted forms, rejected path/option variants, and allowed read-only command substitution.
- Source branch commit `847cf6f3679f6d353433eab2fdc38bd48db49742` had CI run #1395 SUCCESS, but that does not replace verification on the target main commit.
- The parent main HEAD `f891490c0c3599ff83b25c8118ce8a0232d3c9a8` had CI run #1394 fail during `npm run assets:item-drop:generate`: `ReferenceError: ctx is not defined` in `scripts/generate-item-drop-assets.mjs:25`. `npm run check` passed; the workflow skipped `npm test` and Python steps after that failure. GitHub Actions run #1400 for exact implementation HEAD `7d45a715d30a67f104a8157cceed9774a5694677` completed FAILURE at `Generate 200 Item Drop PNG assets`. `npm ci`, `npm run check`, pinned NEXORA setup, and setup-shell validation passed; asset generation then failed with `ReferenceError: ctx is not defined` in `scripts/generate-item-drop-assets.mjs:25`. `npm test` and Python steps were skipped. This pre-existing Item Drop generator blocker is separate from the OWNER CLI patch and remains unresolved in this task.
- Follow-up GitHub Actions run #1404 for final implementation HEAD `4871f05abd6dbe2c2a470ea58020070ae8d445e3` also completed FAILURE at the same Item Drop asset-generation step. `npm ci`, `npm run check`, pinned NEXORA setup, and shell validation passed; `npm test` and Python steps were skipped. The OWNER CLI and Referral changes therefore have successful syntax validation, but the full test suite remains unverified until the separate generator failure is fixed.
- Termux execution and live WhatsApp OWNER CLI verification remain pending.
- No NEXORA auth/session state, WhatsApp session, database, backup, local config, secret, or user data was changed.
