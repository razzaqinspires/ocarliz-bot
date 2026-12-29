# Fizzo Novel — Rin imup provider

**Provider ID:** fizzo-novel-rin-imup  
**Feature:** fizzo.novel.catalog  
**Version:** 1.0.0 (v1)  
**Creator:** Rin imup  
**Base:** https://www.fizzo.org  
**Source:** https://whatsapp.com/channel/0029Vb8SClgHQbRwhvyMDo0m

## WhatsApp commands

~~~text
.fizzo detail <book_id>
.fizzo detail <Fizzo share URL>
.fizzo chapters <book_id>
.fizzo chapters <Fizzo share URL> --limit 23
~~~

The command accepts a numeric book ID or an HTTPS share URL from fizzo.org / www.fizzo.org. It rejects unrelated hosts and malformed IDs.

## What it returns

- detail: public title, author, synopsis, cover URL, language, categories, chapter-preview count, and Fizzo share URL.
- chapters: chapter preview titles and item IDs returned by the public share endpoint. At most the first 23 titles are exposed.

This provider does not download or reproduce chapter body text. The original module's note says full reading remains in the Fizzo app through the share link.

## Compatibility adaptation

The supplied team sample used CommonJS require / module.exports, imported Axios, and contained an unused Cheerio import. The repository is ESM and does not declare either Axios or Cheerio as a direct dependency, so the implementation uses the built-in Node.js Fetch API and the existing provider contract. No package or lockfile dependency was added.

The obfuscated creator check in the source was evaluated: its decoded identity is Rin imup and its supplied FNV checksum matches. The provider exports this validated creator attribution as a stable string rather than retaining opaque runtime obfuscation.

The module's cover URL is passed through as metadata. No image is edited or regenerated; any existing watermark remains untouched. This provider does not add a watermark-removal operation.

## Network and resilience

- Calls the public Fizzo share metadata endpoint with the supplied aid=4171 parameter.
- Uses a bounded request timeout, up to three attempts for retryable HTTP/network failures, and honors a short Retry-After before retrying.
- HTTP 429 and upstream/network failures are surfaced to Feature Provider Engine so its health/cooldown policy can apply.
- Rejects non-Fizzo hosts, malformed IDs, mismatched string book IDs, malformed JSON, and oversized responses.
- Does not require Fizzo credentials, cookies, API keys, or an authenticated app session.

## Verification boundary

Unit tests use mocked Fetch responses. The development environment could not reach the actual Fizzo API endpoint, so current API availability and live response shape still require testing with a real Fizzo share URL on the Termux host. A passing CI run must not be interpreted as proof the upstream website currently accepts the request.
