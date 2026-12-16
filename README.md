# OCARLIZ BOT

WhatsApp automation client for the OCARLIZ ecosystem. The bot owns Baileys sessions, commands, plugins, moderation, worker policies, games, dashboard and bot-domain databases. It delegates all AI inference and conversation memory to the separate OCARLIZ AI server.

## AI service connection
Configure `AI_BASE_URL` to the private OCARLIZ AI service URL and set `AI_API_TOKEN` to the same secret as `OCARLIZ_API_TOKEN` in the AI repository. The bot uses Node's native Fetch API with a bounded retry, timeout, duplicate-request guard, and circuit breaker. Provider fallback happens only inside OCARLIZ AI. The bot does not run Ollama or keep AI conversation history.

## Install
Node.js 22+:
```bash
npm install
cp .env.example .env
npm start
```
Pair WhatsApp manually from the terminal. Never commit `.env`, `sessions/`, or `data/`.

## Repository synchronization status
This repository currently contains the bootstrap files and the remote AI client/configuration modules. The complete 93-entry source archive `ocarliz-bot-v1.0.1.zip` has been inspected, but its remaining source files have **not yet been committed to this repository**. Do not deploy this repository as a complete bot until the remaining source tree (socket manager, plugin registry and plugins, workers, database library, web dashboard, events, tests and assets) is synchronized.

The complete source archive remains the authoritative full project package for this version. This status is stated explicitly to avoid implying that the GitHub repository is already complete.
