# Vercel pairing configuration

Set these environment variables in Vercel → Project Settings → Environment Variables:

- PAIRING_NUMBER=6282177461231
- VERCEL=true
- DEPLOYMENT_TARGET=vercel

The application must not request a number through an interactive terminal prompt when deployed. The WhatsApp pairing number is read from the environment configuration.

Important runtime limitation: Vercel Functions are serverless and do not provide a persistent always-on WebSocket process or durable local session filesystem. Run the Baileys socket worker on a persistent Node.js host with persistent storage. Vercel can host the dashboard/API separately.

Never commit real .env files, auth/session files, pairing codes, or API tokens.
