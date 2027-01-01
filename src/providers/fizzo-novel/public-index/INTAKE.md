# Fizzo Public Index Provider — Intake Record

- **Provider ID:** `fizzo-novel-public-index`
- **Feature:** `fizzo.novel.public-index`
- **Version:** `1.0.0`
- **Status:** reviewed / approved for public share-page discovery
- **Entry:** `index.js`
- **Transport:** Node.js Fetch API (ESM; no Axios/Cheerio dependency)
- **Sources:** DuckDuckGo HTML and DuckDuckGo Lite public search result pages
- **Target data:** Public Fizzo share links on `https://www.fizzo.org/page/share/` with numeric `bid` or `book_id`
- **No credentials required:** no Fizzo cookies, account session, API key, or embedded secret.

## Scope

This provider discovers public Fizzo share pages indexed by DuckDuckGo. It extracts a candidate title, snippet, canonical share URL, and numeric Book ID. It does not query Fizzo's private/internal catalogue and cannot promise complete title coverage. The existing `rin-imup` provider remains a separate approved metadata/chapter-preview provider.

## Safety and resilience review

- Requests use Node's built-in Fetch API with a bounded timeout.
- Search pages are limited to at most five per query and a minimum request delay of 1,200 ms.
- HTML responses are capped at 1.5 MB.
- Extracted links must resolve to HTTPS `fizzo.org` / `www.fizzo.org` share pages and contain a valid numeric Book ID.
- DDG redirect parameters are unwrapped and validated before use.
- HTTP 202/403/429 and explicit anti-bot/CAPTCHA challenges stop the provider. It does not solve, bypass, rotate around, or retry through a challenge.
- Automatic fallback from DDG HTML to DDG Lite is allowed for ordinary network/upstream errors or an empty result page; it is prohibited after a rate-limit or anti-bot block.
- Candidate output is deduplicated by Book ID and capped at 60 entries.
- Optional share verification follows only explicitly validated Fizzo-domain redirects and has a bounded redirect count.
- No chapter body is fetched or reproduced. Full reading remains in the official Fizzo application.

## Integration and approval boundary

The provider is a small ESM search helper directly consumed by the canonical `.fizzo` plugin. It is not loaded through the Feature Provider Engine registry and does not run in an OS sandbox; its approval covers only the reviewed public-index scope described above. Do not expand it to private endpoints, account sessions, CAPTCHA circumvention, or unrelated scraping sources without a new review.

Internal remake attribution is stored in the source metadata object in `index.js` only. It must not be rendered in WhatsApp messages, button labels, command menus, Canvas cards, website content, or command output.
