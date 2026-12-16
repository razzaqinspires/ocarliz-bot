# OCARLIZ BOT

JavaScript ESM WhatsApp automation client for the OCARLIZ ecosystem, built for Node.js 22+ and Baileys 7.2.3. The complete v1.0.1 source package is currently available as a separate ZIP artifact from the project build. This repository bootstrap commit contains the project manifest and deployment configuration; the full `src/` tree still needs to be committed in the next source-sync pass.

## Install
```bash
npm install
cp .env.example .env
npm start
```
Pairing is completed manually in the terminal. Keep `.env`, `sessions/`, and `data/` private. The bot consumes OCARLIZ AI over its authenticated private API.
