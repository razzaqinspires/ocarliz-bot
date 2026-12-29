# Fizzo Novel — Rin imup provider

**Provider ID:** fizzo-novel-rin-imup  
**Feature:** fizzo.novel.catalog  
**Version:** 1.0.0 (v1)  
**Creator:** Rin imup  
**Base:** https://www.fizzo.org  
**Source:** https://whatsapp.com/channel/0029Vb8SClgHQbRwhvyMDo0m

## One canonical WhatsApp command

~~~text
.fizzo
.fizzo <book_id/link>
.fizzo <book_id/link> --chapters [--limit 1-23]
~~~

Bare .fizzo opens a landscape PNG feature card and a highlighted single_select guide. The command accepts a numeric book ID or an HTTPS share URL from fizzo.org / www.fizzo.org. The command directory displays only .fizzo; arguments remain part of that command.

## What it returns

- Default mode: public title, author, synopsis, cover URL, language, categories, preview count, and Fizzo share URL.
- --chapters: public chapter preview titles and item IDs returned by the public share endpoint. At most the first 23 titles are exposed.
- --limit 10: caps the title preview when --chapters is set.

This provider does not download or reproduce chapter body text. Full reading remains in the Fizzo app through the share link.

## Visual assets and web studio

- assets/fizzo/fizzo-card-shell.svg is the 1600 × 900 landscape card background.
- assets/fizzo/fizzo-elements.svg contains five vector icon motifs: book, chapter, author, category, and verified source.
- CanvasService.fizzoNovelCard() renders a live 1600 × 900 PNG buffer for overview, detail, chapter preview, and provider-error states.
- /fizzo is the responsive Fizzo Studio page. It builds the same one-command format, validates the public link, copies the command, and opens the original Fizzo share page. It does not call the upstream endpoint from the visitor browser.

## Compatibility adaptation

The supplied team sample used CommonJS require / module.exports, imported Axios, and contained an unused Cheerio import. The repository uses ESM, so the adapter uses built-in Node.js Fetch and the existing Feature Provider contract. No Axios/Cheerio dependency was added.

The obfuscated creator check was decoded and verified as Rin imup. The provider preserves that creator attribution. Cover URLs are passed through as metadata; no cover is edited and no watermark is removed or replaced.

## Network and resilience

- Calls the public Fizzo share metadata endpoint with aid=4171.
- Uses a bounded request timeout, up to three attempts for retryable HTTP/network failures, and honors a short Retry-After.
- HTTP 429 and upstream/network failures are surfaced to Feature Provider Engine health/cooldown.
- Rejects non-Fizzo hosts, malformed IDs, mismatched response IDs, malformed JSON, and oversized responses.
- Does not require Fizzo credentials, cookies, API keys, or an authenticated app session.

## Verification boundary

Unit tests use mocked Fetch responses and inspect the generated PNG dimensions, native-flow highlight_label values, command fallback text, and static Fizzo Studio wiring. Live Fizzo API compatibility and Android WhatsApp rendering still require a Termux smoke test with a real public share link.
