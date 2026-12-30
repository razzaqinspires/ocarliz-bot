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
.fizzo catalog search <keyword> [--page n]
.fizzo search <keyword> [--pages 1-5] [--provider auto|ddg-html|ddg-lite]
.fizzo <book_id/link>
.fizzo <book_id/link> --chapters [--limit 1-23]
.fizzo <book_id/link> --list [--limit 1-23] [--page n]
.fizzo <chapter_id>
.fizzo <book_id> --open <chapter_id>
.fizzo <book_id/link> --copy <chapter_id>
~~~

Bare .fizzo opens the 21-title, seven-category curated library. `.fizzo catalog all` lists every curated title with its Book ID; `.fizzo catalog search <keyword>` filters only the saved curated collection by title, Book ID, or category. `.fizzo search <keyword>` searches public web-indexed Fizzo share pages for novel titles and Book IDs across Google, DuckDuckGo, and Bing, and merges the reviewed DDG HTML/Lite scraper. Each web engine is queried explicitly; if an ordinary DDG HTML error or empty result set occurs, the DDG Lite provider may be used. Rate limits and anti-bot/CAPTCHA challenges stop the DDG fallback rather than attempting to bypass the challenge. Results are deduplicated by Book ID and shown in a highlighted single_select list with next/previous navigation. `.fizzo <book_id/link>` opens the selected book detail. Search results are only Fizzo share URLs indexed by public web search; this does not query Fizzo's private/internal catalogue and does not guarantee a complete list. An individual search provider may still return no matching indexed share pages. The command directory displays only .fizzo; arguments remain part of that command.

## What it returns

- Default `.fizzo` mode: open the curated library home with 21 manually supplied books in seven categories. The interactive list offers category browsing, all curated titles, curated keyword search, public web discovery, chapter ID guidance, and command guide. Selecting a curated book opens `.fizzo <book_id>`.
- Curated search mode: `.fizzo catalog search <keyword> [--page n]` filters the 21 locally supplied books by title, Book ID, or category.
- Public keyword mode: `.fizzo search <keyword> [--pages 1-5] [--exact] [--provider auto|ddg-html|ddg-lite]` searches indexed Fizzo share pages; each row is restricted to HTTPS `fizzo.org` / `www.fizzo.org` `/page/share/` URLs with a numeric `bid`/`book_id`.
- Book detail mode: public title, author, synopsis, cover URL, language, categories, preview count, and Fizzo share URL. The detail card provides CTA Copy for Book ID and a Daftar Bab quick reply.
- --chapters: plain-text chapter-title preview with public item IDs in the response metadata. At most the first 23 titles are exposed.
- --list: interactive Fizzo List with up to 6 chapter rows per page. Each row displays its Chapter ID and invokes .fizzo <chapter_id>. Use --page to navigate up to 4 pages.
- Each Chapter ID is mapped to its Book ID, novel title, chapter title/number, and official share URL in the persistent fizzo-chapter-index database for 30 days. A bare .fizzo <chapter_id> opens the selected-chapter action screen.
- The action screen has a highlighted single-select menu for Baca di aplikasi Fizzo and Kembali ke Fizzo List, plus CTA Copy buttons for both Chapter ID and Book ID.
- --open <chapter_id> opens the official Fizzo novel share URL and provides a Fizzo List quick reply. The reader then selects the chapter inside the official Fizzo app.
- --copy is retained as a compatibility action for a Chapter ID already in the index.
- --limit 10: caps the title preview when --chapters is set.

This provider does not download or reproduce chapter body text. The supplied public endpoint returns book metadata, chapter titles, and item IDs only. Baca di aplikasi Fizzo opens the official novel share page; the reader selects the chapter in the Fizzo app. No unsupported chapter-content endpoint is assumed.

## Visual assets and web studio

- assets/fizzo/fizzo-card-shell.svg is the 1600 × 900 landscape card background.
- assets/fizzo/fizzo-elements.svg contains five vector icon motifs: book, chapter, author, category, and verified source.
- CanvasService.fizzoNovelCard() renders a live 1600 × 900 PNG buffer for overview, detail, chapter preview, and provider-error states.
- assets/fizzo/fizzo-list-shell.svg is the dedicated six-row list background; CanvasService.fizzoNovelListCard() overlays the current novel title, book ID, chapter titles, and item IDs into a 1600 × 900 PNG.
- /fizzo is the responsive Fizzo Studio page. It builds the same one-command format, validates the public link, copies the command, and opens the original Fizzo share page. It does not call the upstream endpoint from the visitor browser.

## Compatibility adaptation

The supplied team sample used CommonJS require / module.exports and Cheerio. The repository uses ESM, so the public-index extractor is implemented as a separate ESM provider using bounded Node.js Fetch plus a reviewed structural HTML parser; no Axios or Cheerio dependency was added. The DDG parser extracts share links, title, snippet, and Book ID, supports HTML/Lite endpoints, bounded pages/delay/timeouts, Retry-After, response-size limits, and stops on explicit CAPTCHA/rate-limit challenges. The original Rin imup API provider remains separate and continues to provide book metadata and chapter-title/item-ID previews.

The obfuscated creator check was decoded and verified as Rin imup. The provider preserves that creator attribution. Cover URLs are passed through as metadata; no cover is edited and no watermark is removed or replaced.

## Network and resilience

- Calls the public Fizzo share metadata endpoint with aid=4171.
- Uses a bounded request timeout, up to three attempts for retryable HTTP/network failures, and honors a short Retry-After.
- HTTP 429 and upstream/network failures are surfaced to Feature Provider Engine health/cooldown.
- Rejects non-Fizzo hosts, malformed IDs, mismatched response IDs, malformed JSON, and oversized responses.
- Does not require Fizzo credentials, cookies, API keys, or an authenticated app session.

## Verification boundary

Unit tests use mocked Fetch responses and inspect the generated PNG dimensions, native-flow highlight_label values, command fallback text, and static Fizzo Studio wiring. Live Fizzo API compatibility and Android WhatsApp rendering still require a Termux smoke test with a real public share link.
