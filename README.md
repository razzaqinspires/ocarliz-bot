# OCARLIZ BOT

**Ocarliz BOT** is a JavaScript ES Modules WhatsApp automation project built on `@whiskeysockets/baileys` v7.2.3. It includes a plugin command registry, hot reload, worker-thread policy engine, independent JSON databases, a web control centre, moderation, economy/XP, and Tic-Tac-Toe.

 > This is a source package, not a connected WhatsApp account. Normal settings live in `config.js`; private device overrides live in gitignored `config.local.js`; `.env` is reserved for API keys and passwords. The first live login and real WhatsApp delivery must be validated on the target device.

## 1. Runtime and install

Required: Node.js 22 or later, npm, and a persistent Linux/VPS/Termux environment. A serverless function is not suitable for the always-on Baileys socket.

```bash
unzip ocarliz-bot.zip
cd ocarliz-bot
npm install
cp config.local.example.js config.local.js
# Edit config.local.js and add your owner number before starting.
npm start
```

When a session is not registered, OCARLIZ asks for the pairing number in an interactive Termux terminal. To avoid the prompt, set `pairingNumber` in the private, gitignored `config.local.js`. Keep phone numbers and account identifiers out of public files.

The socket browser identity is configured as `Ubuntu / Chrome`. Session credentials are stored separately under `sessions/<session-id>/` and are excluded from Git by `.gitignore`.

### Multiple sessions

Set the session list in `config.js` or override it in private `config.local.js`:

```js
sessionIds: ['primary', 'secondary']
```

Each session gets its own auth directory and terminal pairing prompt. Pair them sequentially. Do not copy or publish session folders.

## 2. Connect to the separate OCARLIZ AI server

The bot can send standard AI conversations to the independent `ocarliz-ai` repository over HTTPS. Configure these private variables in the bot host's `.env`:

```env
OCARLIZ_AI_URL=https://ocarliz-ai.vercel.app
OCARLIZ_AI_TOKEN=<same long random bearer token configured on the AI gateway/runtime>
```

When both values are present, the remote OCARLIZ AI API is tried first. If it is unreachable or inference fails, the bot continues to its configured local Ollama, tgpt, and Gemini fallback chain. Conversation context and the current system prompt are forwarded to the AI server; the bot keeps its own local history and memory records as a recovery copy.

Do not put the token in `config.js`, `config.local.js`, source code, or a public repository. Keep it in `.env` or the host's secret store. The Vercel gateway must be configured with the same token and a persistent upstream AI runtime before the remote path becomes available.

## 3. AI without an API key

The package does **not** embed the ChatGPT mobile/web application or use an unofficial ChatGPT endpoint. A ChatGPT subscription is not a free, embeddable API credential.

The default adapter is local **Ollama**, which requires no API key:

```bash
# Install Ollama separately using its official instructions.
ollama pull llama3.2:3b
ollama serve
```

These operational values are maintained in `config.js` under `ai`. Edit that object to change the provider, Ollama URL, or model. No `.env` file is needed for local Ollama.

Choose a smaller model if the host has limited RAM. If Ollama is unavailable, OCARLIZ attempts its Gemini fallback when `GEMINI_API_KEY` is present in `.env` or the host's secret store; without that key, ordinary commands remain available and AI messages return a clear offline notice. AI replies in private chats. In groups, invoke AI by replying to a bot message, mentioning the bot, or starting the message with `#ai`. The owner can pause all automatic AI replies with `.aichat off` and restore them with `.aichat on`. Per-group and all-private-chat overrides are available through `.aichat group on|off|status|reset` (run in the target group) and `.aichat private on|off|status|reset`; check `.aichat status` for the effective state.

## 4. Free data sources and device telemetry

- **Weather:** Open-Meteo current weather endpoint; no API key. Configure latitude, longitude and location in `config.js` under `weather`.
- **Time:** Node.js `Intl.DateTimeFormat` using `TIMEZONE=Asia/Jakarta`.
- **CPU/RAM/runtime:** Node `os`, `process`, CPU delta sampling and optional `systeminformation`.
- **Speed test:** optional `speedtest-net`/Ookla test. It transfers network data and can be unavailable or restricted by the host. It is only started using `.dashboard speedtest`.
- **Dashboard:** Express website, `/api/dashboard`, `/api/commands`, `/api/leaderboard` and `/play`. Command replies use a WhatsApp CTA URL to open their matching dashboard page; workflows that need a choice also include native-flow quick replies.

Speed tests are not run automatically on every dashboard request.

## 5. Command basics

Default prefix: `.`

```text
.menu
.ping
.dashboard
.dashboard speedtest
.weather
.leaderboard users
.leaderboard commands
.status
.profile
.energy
.help ping
.ping -- help
.contact optin
.contact optout
.findfriend
.tictactoe ai
.tictactoe @mention 10
.ttt accept
.ttt decline
.ttt 5
.ttt resign
.ttt leaderboard
.claim
.quest
.quest daily
.quest weekly
.quest achievements
.quest chain
.quest group
.quest group all
.quest rewards
.quest stats
.quest catalog daily
.quest catalog weekly
.quest help
```

### Quest & Achievement Engine

The Quest Journal assigns three deterministic daily objectives and three weekly objectives from expanded catalogs. Objectives cover activity, AI, game matches and wins, item claims, command variety, and group participation. Use `.quest daily` or `.quest weekly` to inspect progress; `.quest achievements` shows unlocked milestones and the next targets; `.quest chain` tracks the ordered command → AI → game → claim sequence; and `.quest group` shows the current group's weekly contributor board. Add `all` to inspect lifetime group contributions. `.quest rewards` shows the reward ledger and pending deliveries, while `.quest stats` shows lifetime activity.

Quest rewards are automatic and use the shared progression reward service, including its daily caps and event idempotency. Failed deliveries remain in a persisted pending-reward queue and are retried on the next Quest Journal read or quest event. Group contributions require a non-command group message of at least 12 characters and are limited by a 60-second per-user/per-group cooldown. The state store upgrades legacy quest records in place; no player progression or quest history reset is required.

Group setup and moderation commands:

```text
.mute on|off                 # owner only; new groups are muted by default
.welcome on|off              # group admin or owner
.antilink on|off             # group admin or owner
.antispam on|off             # owner only
.badword on|off               # group admin or owner
.groupname <new name>        # group admin or owner
.groupdesc <new description> # group admin or owner
.setgrouppic                 # reply to an image; group admin or owner
.tagall [message]            # group admin or owner
```

Owner-only hidden controls:

```text
.autoreaction on|off
.antistypo on|off
.aichat status|on|off
.aichat group status|on|off|reset
.aichat private status|on|off|reset
.controls status
.groupfeatures
$ help
$ health
$ memory
$ uptime
$ workers
$ db
$ cd ~/ocarliz-bot
$ git pull --ff-only origin main
$ npm run check
$ npm test
$ npm start
=> help
=> 1 + 1
```

`.aichat off` is the global AI kill switch. It suppresses automatic AI conversation in all private chats and groups; regular bot commands remain available. Use `.aichat on` to restore the global master. In a group, `.aichat group off` blocks AI only in that group, while `.aichat group on` enables it there; `.aichat group reset` removes that group's override. `.aichat private off|on` controls automatic AI in all private chats without changing group settings, and `.aichat private reset` restores inheritance. The global OFF always has precedence over local ON overrides. The same policy is enforced by automatic chat AI and `.premiumai`. Settings persist in `owner-config`; missing values preserve the legacy enabled-by-default behavior.

`# OCARLIZ BOT

**Ocarliz BOT** is a JavaScript ES Modules WhatsApp automation project built on `@whiskeysockets/baileys` v7.2.3. It includes a plugin command registry, hot reload, worker-thread policy engine, independent JSON databases, a web control centre, moderation, economy/XP, and Tic-Tac-Toe.

 > This is a source package, not a connected WhatsApp account. Normal settings live in `config.js`; private device overrides live in gitignored `config.local.js`; `.env` is reserved for API keys and passwords. The first live login and real WhatsApp delivery must be validated on the target device.

## 1. Runtime and install

Required: Node.js 22 or later, npm, and a persistent Linux/VPS/Termux environment. A serverless function is not suitable for the always-on Baileys socket.

```bash
unzip ocarliz-bot.zip
cd ocarliz-bot
npm install
cp config.local.example.js config.local.js
# Edit config.local.js and add your owner number before starting.
npm start
```

When a session is not registered, OCARLIZ asks for the pairing number in an interactive Termux terminal. To avoid the prompt, set `pairingNumber` in the private, gitignored `config.local.js`. Keep phone numbers and account identifiers out of public files.

The socket browser identity is configured as `Ubuntu / Chrome`. Session credentials are stored separately under `sessions/<session-id>/` and are excluded from Git by `.gitignore`.

### Multiple sessions

Set the session list in `config.js` or override it in private `config.local.js`:

```js
sessionIds: ['primary', 'secondary']
```

Each session gets its own auth directory and terminal pairing prompt. Pair them sequentially. Do not copy or publish session folders.

## 2. Connect to the separate OCARLIZ AI server

The bot can send standard AI conversations to the independent `ocarliz-ai` repository over HTTPS. Configure these private variables in the bot host's `.env`:

```env
OCARLIZ_AI_URL=https://ocarliz-ai.vercel.app
OCARLIZ_AI_TOKEN=<same long random bearer token configured on the AI gateway/runtime>
```

When both values are present, the remote OCARLIZ AI API is tried first. If it is unreachable or inference fails, the bot continues to its configured local Ollama, tgpt, and Gemini fallback chain. Conversation context and the current system prompt are forwarded to the AI server; the bot keeps its own local history and memory records as a recovery copy.

Do not put the token in `config.js`, `config.local.js`, source code, or a public repository. Keep it in `.env` or the host's secret store. The Vercel gateway must be configured with the same token and a persistent upstream AI runtime before the remote path becomes available.

## 3. AI without an API key

The package does **not** embed the ChatGPT mobile/web application or use an unofficial ChatGPT endpoint. A ChatGPT subscription is not a free, embeddable API credential.

The default adapter is local **Ollama**, which requires no API key:

```bash
# Install Ollama separately using its official instructions.
ollama pull llama3.2:3b
ollama serve
```

These operational values are maintained in `config.js` under `ai`. Edit that object to change the provider, Ollama URL, or model. No `.env` file is needed for local Ollama.

Choose a smaller model if the host has limited RAM. If Ollama is unavailable, OCARLIZ attempts its Gemini fallback when `GEMINI_API_KEY` is present in `.env` or the host's secret store; without that key, ordinary commands remain available and AI messages return a clear offline notice. AI replies in private chats. In groups, invoke AI by replying to a bot message, mentioning the bot, or starting the message with `#ai`.

## 4. Free data sources and device telemetry

- **Weather:** Open-Meteo current weather endpoint; no API key. Configure latitude, longitude and location in `config.js` under `weather`.
- **Time:** Node.js `Intl.DateTimeFormat` using `TIMEZONE=Asia/Jakarta`.
- **CPU/RAM/runtime:** Node `os`, `process`, CPU delta sampling and optional `systeminformation`.
- **Speed test:** optional `speedtest-net`/Ookla test. It transfers network data and can be unavailable or restricted by the host. It is only started using `.dashboard speedtest`.
- **Dashboard:** Express website, `/api/dashboard`, `/api/commands`, `/api/leaderboard` and `/play`. Command replies use a WhatsApp CTA URL to open their matching dashboard page; workflows that need a choice also include native-flow quick replies.

Speed tests are not run automatically on every dashboard request.

## 5. Command basics

Default prefix: `.`

```text
.menu
.ping
.dashboard
.dashboard speedtest
.weather
.leaderboard users
.leaderboard commands
.status
.profile
.energy
.help ping
.ping -- help
.contact optin
.contact optout
.findfriend
.tictactoe ai
.tictactoe @mention 10
.ttt accept
.ttt decline
.ttt 5
.ttt resign
.ttt leaderboard
.claim
```

Group setup and moderation commands:

```text
.mute on|off                 # owner only; new groups are muted by default
.welcome on|off              # group admin or owner
.antilink on|off             # owner only
.antispam on|off             # owner only
.badword on|off               # owner only
.groupname <new name>        # group admin or owner
.groupdesc <new description> # group admin or owner
.setgrouppic                 # reply to an image; group admin or owner
.tagall [message]            # group admin or owner
```

Owner-only hidden controls:

```text
.autoreaction on|off
.antistypo on|off
.groupfeatures
 opens the restricted project CLI for the configured owner in a private chat. It accepts only the documented allowlist: `cd ~/ocarliz-bot`, `git pull --ff-only origin main`, read-only `git status`, `git status --short`, `git status -sb`, and `git status --short --branch`, `git log -1 --oneline`, `npm run check`, `npm test`, `npm start`, `node --version`, and `npm --version`. Commands may be submitted as separate lines or joined with `&&`; a sequence stops at the first failed step, and `npm start` must be the final step because it requests a coordinated restart. It is not a general shell: arbitrary commands, pipes, redirects, chaining operators, and paths outside the project are rejected.

`=>` is the owner JavaScript evaluation interface. It has access to the running Node.js process and application context; it is not an isolated JavaScript sandbox. It is accepted only from the configured owner in a private chat. Treat it as unrestricted process-level access, keep the owner number protected, and never expose it in groups or public mode.

## 6. Cooldown, energy and XP policy

A worker thread classifies new command plugins once. The chosen cooldown and its reason are stored in `data/cooldown-policies.json`'s database namespace (`cooldown-policies.json`). Existing policies survive process restarts; a newly loaded plugin gets one new worker decision. The lightweight `ping` policy is 3 seconds. Network, rendering and group-mutation commands receive a longer policy based on declared plugin capabilities.

A per-user/per-command in-memory timer suppresses repeat cooldown notices: one notification is sent for a cooldown window, and subsequent attempts in that same window are silently ignored.

A separate worker job estimates dynamic energy cost, XP award, AI closeness, mood and occasional point drop. Light commands can cost zero energy; AI and heavier operations usually cost more. Energy regenerates at up to 4.5% per hour, capped at 100%. AI interaction is the main source of closeness and XP. Level progression uses an increasing XP threshold. Rank is derived from level, not closeness.

The worker policy engine is a deterministic/heuristic decision agent running in worker threads. It is not a second LLM. Its job is to keep policy decisions off the main WhatsApp event loop and return bounded values.

## 7. Persistence and recovery

Each domain has a separate JSON database namespace:

- `users.json`
- `command-stats.json`
- `cooldown-policies.json`
- `group-metadata.json`
- `contacts.json`
- `contact-index.json`
- `moderation.json`
- `economy.json`
- `games.json`
- `owner-config.json`
- `checkpoints.json`
- `ai-history.json`
- `jid-mappings.json`

The library writes a checksummed append-only journal (`.jsonl`), syncs the journal before updating memory, checkpoints with a temporary file + atomic rename, replays valid WAL entries on startup, and skips a damaged journal record without discarding later valid records.

The archive threshold defaults to **1 GiB per active namespace**. If the `rar` executable is installed, the archiver attempts RAR level 5. If it is not installed, the database is archived with Brotli quality 11 as `.json.br`. Brotli fallback is deliberate: creating a genuine RAR archive requires an external RAR-compatible binary. Archives are retained under `data/archives/<namespace>/` and loaded during recovery.

For reliable persistence, use a filesystem with atomic rename semantics and enough free disk space for a temporary snapshot plus the archive. Keep `data/` and `sessions/` backed up securely.

## 8. LID / PN handling

Baileys 7.x uses LID JIDs as valid primary identities. This project keeps the primary `remoteJid` / `participant` for addressing, and reads `remoteJidAlt`, `participantAlt`, or `participantPn` as alternate metadata when WhatsApp supplies them. Observed LID–PN pairs are recorded in `jid-mappings.json`.

It is **not possible to turn off WhatsApp's LID system** or reliably convert every `@lid` into a phone-number JID. A PN mapping is not guaranteed for every historical or inbound identity. The bot never invents a phone number from a LID.

## 9. Contact directory and Find Friend

The contact directory is an internal JSON index populated from verified identities observed in group metadata snapshots, group/private messages, Baileys address-book events, and LID↔PN mapping events.

- `contacts.json` stores one canonical record per known person, preferring a verified PN key and retaining LID/JID aliases, group memberships, display name, source flags, and consent state.
- `contact-index.json` maps normalized JIDs and phone numbers to the canonical record so lookup does not need to scan every contact.
- `jid-mappings.json` stores LID→PN mappings and a reverse PN→LID alias index for permission checks.
- `group-metadata.json` stores each group's member list, `participantCount`, and `contactSyncVersion`.

Each existing group receives one initial participant snapshot to seed/migrate the contact directory. Once `contactSyncVersion` is stored, the bot does not repeatedly fetch the full roster; participant add/remove/modify/promote/demote events update the group roster and contact membership incrementally. A person present in multiple groups remains one global contact; removing them from one group does not remove their other group memberships.

Private/group message and address-book events also enrich the same record when WhatsApp supplies a valid identity. A LID is never converted into a guessed phone number. If no verified PN is available, the identity remains LID-only until Baileys supplies a mapping.

Internal indexing is separate from public discovery permission. `.findfriend` only displays a name/phone profile after that person explicitly sends `.contact optin` in a private chat. `.contact optout` immediately hides the profile from Find Friend while keeping the internal record needed for future group membership synchronization. Use `.contact status` to inspect directory counts and your consent state.

## 10. Group metadata and moderation

A group's full participant metadata is fetched once for its initial local snapshot or legacy migration. Afterwards, participant add/remove/modify/promote/demote events maintain the member list, the global contact directory, admin roles, and `participantCount` incrementally. Group subject/description updates are persisted separately. Baileys receives the cached metadata via `cachedGroupMetadata` to avoid unnecessary repeat fetches.

New groups start muted. The owner must use `.mute off` to enable normal bot use in that group. Welcome and departure cards use separate visual renderers and assets: `assets/welcome-template.svg` for the blue/cyan arrival card and `assets/leave-template.svg` for the warm burgundy/copper farewell card. Both use profile pictures when available and fall back to a monogram avatar; the leave card records final level, rank, total XP, messages, and points.

Only `.antilink on|off` and `.badword on|off` allow either a group admin or the bot owner to change their group settings. Other owner-only controls remain owner-only; other `adminOnly` commands keep their existing group-admin restriction. The menu uses the shield symbol `🛡️` to mark commands that require a group admin or owner. Anti-link only targets WhatsApp group invite links. Anti-link and anti-badword each track five warnings per participant; on the fifth, the bot attempts removal and needs the bot itself to have group-admin permissions. The default bad-word set can be changed in `src/services/moderation-service.js` or by adding a group-specific `badWords` array in its metadata record.

Private anti-spam observes all text traffic. A burst is five messages in five seconds; five warning incidents trigger a 24-hour bot-response ban. While banned, only `.status` is allowed. Group anti-spam checks commands only.

## 11. Website

Configure `publicBaseUrl`, `cloudflareTunnelMode`, and `cloudflaredPath` in the root `config.js`. With a localhost URL and `cloudflareTunnelMode: 'auto'`, OCARLIZ starts its own Cloudflare Quick Tunnel after the local dashboard begins listening. On Termux, it attempts to install `cloudflared` from the Termux package repository if the binary is missing. Set `cloudflaredPath` only when the executable is installed outside PATH. Use `cloudflareTunnelMode: 'false'` to disable tunnelling or `'true'` to force it.\n\nThe generated dashboard link includes a random access path and sets an HttpOnly cookie before redirecting to the requested page. Treat the authorized link as private. Quick Tunnels have temporary hostnames and end when the tunnel process stops; they are intended for previews and development, not stable production hosting. Website cards show the same public command names, categories and usage format as the WhatsApp menu; owner-only commands are omitted.

The web Tic-Tac-Toe runs locally in the browser against an AI opponent. Coin wagers and confirmed user-vs-user matches are handled in the WhatsApp game session. The public website does not pretend that an anonymous browser player is a verified WhatsApp account.

## 12. Development checks

```bash
npm run check
npm test
```

The included automated tests cover database checkpoint/WAL recovery and worker-thread policy decisions. They do not simulate WhatsApp's servers, real pairing, button rendering across all clients, group admin permissions, or external weather/speed-test availability. Validate those in a test WhatsApp group before production use.

## 13. Important deployment notes

1. Run the bot on an always-on process host (VPS, container, or local device); keep Node alive.
2. Use a stable HTTPS reverse proxy/domain for production. The automatic Cloudflare Quick Tunnel is temporary and may change its hostname after a restart.
3. Keep `.env`, `config.local.js`, `sessions/`, `data/`, and backups private.
4. Give the bot admin rights only in groups where welcome cards, message deletion, or participant removal are intended.
5. Use a WhatsApp test account and a test group before enabling moderation globally.

## Configuration layout

- `config.js`: regular application settings, including identity labels, prefixes, sessions, dashboard port, Cloudflare mode, AI provider/model, weather, storage, workers, feature defaults, and logging.
- `config.local.js`: private device overrides such as `ownerNumbers` and `pairingNumber`. Copy `config.local.example.js`; this file is ignored by Git.
- `.env`: API keys and passwords only, for example `GEMINI_API_KEY`. Do not put ports, models, hosts, timezones, session IDs, or feature preferences here.
- Runtime-provided variables such as `VERCEL` and Termux's `PREFIX` are platform metadata, not application settings.

The dashboard is independent of WhatsApp session availability. A WhatsApp startup failure no longer shuts down the dashboard; the socket manager schedules bounded reconnect attempts. A data-directory lock prevents multiple OCARLIZ processes from using the same session and database files.


## Vercel deployment and WhatsApp pairing

For a Vercel dashboard deployment, place only required API keys/passwords under Project Settings → Environment Variables (for example `GEMINI_API_KEY`). Vercel provides the `VERCEL` runtime marker automatically; do not copy it into `.env` or treat it as an application setting.

Do not put phone numbers or pairing values in public configuration. A non-interactive host must provide the private `config.local.js` file through its private file/mount mechanism. Pairing codes are credentials and must not be committed or exposed in public logs. Persisted Baileys auth state is required for reconnects. Vercel Functions are ephemeral and are not suitable for an always-on Baileys WebSocket bot or durable local session files. Use a persistent Node host for production bot uptime; Vercel can host a dashboard/API when separated from the socket worker.

## Access modes

OCARLIZ starts in `self` mode by default. In this mode, only the configured owner and the bot account's own self-chat (ebot) can use commands. The owner can disable ebot independently so that only the owner remains authorized.

- `.mode status` — show the current access mode.
- `.mode self` — allow the owner and ebot (when enabled).
- `.mode public` — allow the owner and other users, while disabling ebot.
- `.mode ebot on` / `.mode ebot off` — control ebot access while in self mode.

Mode changes are owner-only and persist in the `owner-config` database. Public mode does not bypass individual command permissions such as owner-only, admin-only, or group-only restrictions. Ebot is identified only from a `fromMe` private self-chat message whose JID matches the connected WhatsApp account; messages sent by the bot to groups or other contacts are not treated as ebot commands.



## AI provider, fallback, and conversation memory

OCARLIZ uses the configured local Ollama model as its primary provider. If Ollama is unavailable or `config.js` sets `ai.provider: 'disabled'`, the service automatically uses the official Gemini Generative Language API when `GEMINI_API_KEY` is configured. This fallback uses Node.js HTTPS directly and adds no third-party npm dependency. The npm package `algochat-ai@1.0.0` is blocked from installation because public security advisories identify it as malicious.

Conversation history is persisted per sender in the `ai-history` database. A separate `ai-memory` database stores a compact long-term context, refreshed periodically from recent user statements. Memory is scoped to the sender ID, survives restarts, and is not shared between users. It is intended to retain stable preferences, project context, and explicit corrections; it must not be used to store passwords, tokens, or account secrets.


## Independent AI research foundation

The from-scratch model-development workspace is isolated under `ocarliz-engine/`. It contains a custom decoder-only Transformer initialized from random weights, a UTF-8 byte tokenizer, basic training/inference/evaluation commands, dataset provenance rules, and a research roadmap. It does not import pretrained LLaMA/Qwen weights and is not yet the active chatbot provider. Only connect a trained checkpoint after dataset review, reproducibility checks, evaluation, and a stable inference release gate. The directory is designed for later extraction into a dedicated Git repository.


## Web Search & Instagram Discovery

Ocarliz includes a modular zero-dependency ESM search toolkit. General web search tries Google, DuckDuckGo HTML, Bing, then Google News RSS when earlier providers are unavailable or return no parseable results. The toolkit includes a fluent query builder, normalized/deduplicated result parsing, relevance scoring, memory+disk TTL cache, serialized rate limiting with jitter, retry backoff, and a per-provider circuit breaker. Google News can also be selected explicitly. Search cache is stored under `data/cache/google-search/`.

Commands:
- `.gsearch kata kunci` — general web search.
- `.gsearch AI Indonesia --news` — Google News RSS.
- `.gsearch kata kunci --provider auto|google|ddg|bing|news --limit 5 --page 2` — choose provider, result count, and page.
- `.igsearch kata kunci posts` — public Instagram posts indexed by search engines.
- `.igsearch kata kunci reels` — indexed public Reels.
- `.igsearch kata kunci profiles` — indexed public profiles.

Instagram discovery is search-engine indexing, not direct Instagram account access. Private posts and content not indexed by search engines cannot be found. Search cache is stored under `data/cache/google-search/`; no API key or external npm dependency is required.

Google Search, Instagram Discovery, and YouTube Search results use the shared WhatsApp native-flow carousel sender. Cards use extracted source thumbnails where available. WhatsApp fallback previews are rendered locally in the Ocarliz brand style; Search Studio uses the public `assets/search-fallback.svg` artwork when a remote thumbnail is missing. Website/source CTAs use WhatsApp `open_webview` actions; the final carousel card provides a next-page action when more results exist.

### Ocarliz Search Studio

Open `/search` from the Ocarliz website or use the `Buka Ocarliz` action in a search carousel. Search Studio provides Google/web search, public Instagram discovery (posts/reels/profiles), and YouTube search in a responsive interface. It calls the same search services as the WhatsApp bot through `POST /api/search`, keeping search behavior and pagination consistent. The website route and API are protected by the same Cloudflare access-cookie gate as the dashboard.

Website search is rate-limited to 25 requests per client address per five minutes. Owner-only bot controls and private user data are not exposed by Search Studio.

## YouTube Toolkit

WhatsApp commands:
- `.ytsearch <query> [--limit 1-10] [--page 1-20]` — search YouTube with flat-playlist extraction and pagination.
- `.ytinfo <YouTube URL>` — view public metadata and available video heights.
- `.ytmp3 <YouTube URL> [--bitrate 128k|192k|256k|320k]` — download audio as MP3.
- `.ytmp4 <YouTube URL> [--quality 360p|480p|720p|1080p|1440p|2160p|best]` — download MP4.
- `.ytstatus` — check yt-dlp, FFmpeg, and JavaScript runtime availability.

YouTube commands use the modular ESM toolkit under `src/services/youtube-toolkit/`. Search uses `yt-dlp --flat-playlist` so it does not resolve every video into full metadata during the result-list stage; it supports pagination and a short TTL cache. All executable calls use `spawn(binary, args)` with an argv array and no shell interpolation. `YT_DLP_BIN` and `FFMPEG_BIN` can override binary paths; `YOUTUBE_COOKIES` and `YOUTUBE_PROXY` are optional environment settings. YouTube extraction also uses `--js-runtimes node` and the `ejs:github` remote component by default, configurable through `YT_DLP_JS_RUNTIME` and `YT_DLP_REMOTE_COMPONENTS`. Node.js 22 or newer is required for this runtime. `.ytstatus` checks the configured binaries and JavaScript runtime. The downloader accepts YouTube hosts only, queues work with bounded concurrency, caps WhatsApp media delivery at 50 MB, and removes the temporary file after sending. Downloads are not persisted as a public library. Use only content you own, are licensed to use, or have permission to download; comply with YouTube terms and copyright law.

Install system binaries separately on Termux:
```bash
pkg update
pkg install python ffmpeg
python -m pip install -U "yt-dlp[default]"
node --version
hash -r
yt-dlp --version
ffmpeg -version
```
`yt-dlp[default]` installs the recommended EJS component package alongside yt-dlp. The bot also enables yt-dlp's EJS GitHub remote component by default to retrieve current challenge scripts. Node.js must be version 22 or newer; `YT_DLP_JS_RUNTIME=deno` can be used when a compatible Deno installation is preferred. To disable the remote component explicitly, set `YT_DLP_REMOTE_COMPONENTS=off`. No npm dependency is added for this feature.

## NEXORA Instagram CLI Integration

Ocarliz runs the NEXORA engine locally on the same internal server. No second NEXORA server, Remote Control API, or tunnel is used. To avoid storing Git history, the setup command fetches a pinned source archive with Node.js built-in `fetch`:

```bash
npm run nexora:setup
```

The default source is NEXORA v1.23.0 commit `695e1898d9204712e8351bd6087b90300719f54d`. Override it only with a reviewed full 40-character SHA in `NEXORA_ENGINE_REF`. The installer installs source at `data/nexora/engine`, then installs locked Node.js dependencies and Python 3.11+ dependencies in the engine-local `.venv`. It validates the Python provider entry point, watermark source, XARVIONEX lock-up PNG, Space Grotesk font and OFL license before marking the engine ready.

Setup is manual and does not run at bot startup. If an existing engine is incomplete, setup downloads a pinned archive and adds only missing required source files; existing files are never overwritten. It does not copy, rewrite, delete, or display Instagram session data. GitHub source archives exclude `auth_ig/`. A complete adjacent checkout is reused rather than duplicated. When detecting embedded and adjacent engines, the resolver prefers the one that already contains `auth_ig/instagrapi-settings.json`. Keep the transferred Python session inside that engine and never print or commit its contents.

Owner-only WhatsApp commands:
- `.nexoraig status` — integration, authentication, Permission Gate, queue and Autopilot status.
- `.nexoraig login` — prints the terminal-only NEXORA login command. Credentials and security challenges must never be sent through WhatsApp.
- `.nexoraig doctor` — checks NEXORA installation and dependencies.
- `.nexoraig search <kata kunci> [--type all|reel|post|profile]` — discover indexed public Instagram posts, reels, or profiles.
- `.nexoraig permission status|enable|disable` — inspect and toggle the per-Reel Permission Gate.
- `.nexoraig queue` — inspect queue state.
- `.nexoraig once` — one non-publishing dry-run preparation cycle.
- `.nexoraig autopilot once` — one live Autopilot cycle. This can publish; never use it as a connectivity test.
- `.nexoraig autopilot dry-run` — prepare media and queue jobs without publishing.
- `.nexoraig autopilot status|start|stop` — inspect or control the recurring dry-run loop (15-minute default).

The local adapter uses `spawn` with no shell interpolation, a strict command allowlist, root/file validation, bounded output, timeouts and one concurrent operation. Root resolution checks a private configured root, `NEXORA_INSTAGRAM_ROOT`, the embedded engine and an adjacent `../nexora-instagram-cli` checkout. The untouched `{ enabled: false, root: '' }` example is a placeholder; to disable explicitly, keep a root configured and set `enabled: false`.

Permission Gate defaults to ENABLED and requires valid per-Reel permission records. DISABLED is an audited owner override for Autopilot LIVE that bypasses those records and queue confirmation; relevance, metadata, media, path, watermark, scheduling, and upload checks remain active. Use it only for media you own or already have permission to publish. Automated tests and setup never publish to Instagram.

## NEXORA Instagram CLI controls

The owner command directory lists the NEXORA integration and its supported subcommands under **KONTROL OWNER**:

```text
.nexoraig status
.nexoraig login
.nexoraig doctor
.nexoraig search <kata kunci> [--type all|reel|post|profile]
.nexoraig permission status
.nexoraig permission enable
.nexoraig permission disable
.nexoraig queue
.nexoraig once
.nexoraig autopilot status
.nexoraig autopilot once
.nexoraig autopilot dry-run
.nexoraig autopilot start
.nexoraig autopilot stop
```

The integration is owner-only. Login is performed in the NEXORA host terminal. `.nexoraig autopilot dry-run|start` prepares without publishing; `.nexoraig autopilot once` is an explicit LIVE one-shot and may publish queued media.


## Murid Bot Registration and Referral Program

The `.muridbot` command provides Murid Bot Research & Development information, curriculum, methodology, advanced engineering topics, and official Baileys references.

```text
.muridbot
.muridbot query overview|kurikulum|metode|advanced|tools|referral|ethics|faq
.muridbot docs
```

Murid Bot registration is a separate paid program:
```text
.daftarmuridbot
.daftarmuridbot REFERRAL_CODE
.daftarmuridbot pay <invoice> <method>
.daftarmuridbot paid <invoice> <transfer-reference>
.daftarmuridbot referral <code>
.daftarmuridbot status
.daftarmuridbot pending
.daftarmuridbot approve <invoice>
.daftarmuridbot reject <invoice>
```

Registration costs Rp40,000 and invoices expire after 24 hours. Checkout reuses payment destinations configured through `.setpayment`, but uses its own invoice records and owner approval flow. It does not create or extend a Premium subscription. Referral partners are registered separately through `.referral daftar`; an approved paid registration earns Rp10,000 for its referral partner and allocates Rp30,000 to the mentor/program. Referral payouts are recorded manually by the owner.

```text
.referral daftar
.referral status
.referral income
.referral help
.referral payout <code> <amount>  # owner: record an already completed manual payout
```

## Affiliate Marketing Program

Affiliate Marketing is independent from Murid Bot membership and the student referral program. Any eligible user may register; no Murid Bot enrollment is required.

```text
.affiliate register
.affiliate catalog
.affiliate link <campaign-id> [placement]
.affiliate stats
.affiliate balance
.affiliate history
.affiliate withdraw <amount>|<method>|<account>|<account-name>
.affiliate help
```

An affiliate selects a funded campaign from the catalog, generates a public tracking URL, and shares it in WhatsApp groups or other promotion channels. The public redirect route is `/go/<tracking-token>`; unlike the private dashboard it does not require the Cloudflare dashboard access token. It records a privacy-minimized visitor hash and redirects to the campaign destination.

Campaigns are created by the owner:
```text
.affiliate campaign create TITLE|DESCRIPTION|URL|MODEL|REWARD|BUDGET
.affiliate campaign fund <id> <amount> <received-reference>
.affiliate campaign activate <id>
.affiliate campaign stop <id>
.affiliate campaign inspect <id>  # owner: budget, traffic and event report
.affiliate events
.affiliate review <event-id> approve|reject
.affiliate conversion <tracking-token> <external-reference> [sale-amount]
.affiliate withdrawals
.affiliate payout <withdrawal-id>
.affiliate reject-withdrawal <withdrawal-id>
.affiliate withdrawal-detail <withdrawal-id>  # owner-only, private chat
```

Supported campaign models:
- CPC: a unique click is tracked first; owner validation is required before crediting the configured fixed reward.
- CPA/CPL: an externally confirmed action/lead is recorded as a conversion and reviewed before crediting a fixed reward.
- CPS: an externally confirmed sale is recorded with its sale amount; the configured percentage determines the pending reward, which still requires review.
- CPM is not active because an impression/pixel measurement pipeline has not been implemented.

Campaigns start in `pending_funding`. The owner may record funding only after advertiser funds are actually received; each external funding reference is unique across campaigns and cannot be credited twice. Campaigns cannot activate without available funding. Rewards are credited to `affiliate-wallets` only after event approval and are bounded by the campaign's funded balance. Ordinary clicks, impressions not instrumented by the platform, and unverified conversions are not earnings.

Wallet records separate available balance, reserved withdrawal balance, lifetime approved earnings, and paid withdrawals. Every reward, reserve, refund, and payout has an immutable-style ledger record. Withdrawal requests reserve funds and are processed manually by the owner; the bot does not transfer money automatically. The owner can retrieve full payout-account details with `.affiliate withdrawal-detail <id>` only in a private chat; group chats never display those details. The owner can inspect campaign budget, remaining funds, traffic, and event-review totals with `.affiliate campaign inspect <id>`. External ad-network postbacks, automated billing, and CPM impression tracking remain future integrations.

Affiliate Marketing and Murid Bot Referral use separate services and databases. In SELF mode, `.affiliate` and `.referral` are explicitly permitted onboarding commands; unrelated bot commands remain restricted.

Baileys references: [Official guide](https://baileys.wiki/) · [WhiskeySockets/Baileys source](https://github.com/WhiskeySockets/Baileys). Native-flow `single_select` compatibility varies by WhatsApp client; the existing sender retains a readable fallback when interactive delivery fails.


## Item Drop Catalog and Notification Assets

The item-drop scheduler reads a weighted 200-item JSON catalog at `assets/item-drop/data/item_drop.json`, replacing the former hardcoded five-item list. Catalog entries include item ID/name, category, rarity, drop probability, icon path/index, base points, claim buff, attributes, lore, and stack metadata.

Run `npm run assets:item-drop:generate` after pulling to render 200 individual transparent 512×512 PNG icons, a 10×20 atlas, and a Full-HD notification background PNG. Notifications use the center portal for the item icon and display name, rarity, buff, base points, group, and the .claim deadline. CanvasService draws a vector fallback until PNG generation has been run.

Only claim-triggered point/quality buffs are active. Catalog attributes are informational metadata, not combat stats. Existing progression daily caps remain authoritative.
