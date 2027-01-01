# Fizzo Novel — Team Rin imup

## Intake review completed

- Creator: Rin imup
- Base URL: https://www.fizzo.org
- Source attribution: https://whatsapp.com/channel/0029Vb8SClgHQbRwhvyMDo0m
- Supplied module: CommonJS sample pasted by the project owner.
- Watermark requirement: preserve. The module does not modify covers or remove watermarks.
- Review result: adapted into the OCARLIZ ESM Feature Provider contract.

## Source review findings

- The supplied code uses the public Fizzo share metadata endpoint /i18n_novel/book/land_page_info/v:version/, with book_id and aid=4171.
- The source uses Axios and imports Cheerio without using it. The OCARLIZ adapter uses native Fetch and no new dependency.
- The obfuscated creator check was decoded and its checksum verified. Creator value: Rin imup.
- Only public book metadata and chapter preview titles are returned. Chapter body content is not retrieved.
- Share URL input is restricted to HTTPS fizzo.org / www.fizzo.org hosts; book IDs remain strings to preserve all digits.
- Retry, timeout, response-size, HTTP status, malformed JSON, and cancellation handling were added.

## Public command and presentation

- One canonical command: .fizzo <book_id/link> [--chapters] [--limit 1-23].
- A bare .fizzo sends the landscape catalog card and a single_select guide; every section has a non-empty highlight_label.
- Detail and chapter-preview results also include a Canvas PNG card, footer, command guide, and the /fizzo website entry point.
- .menu lists only the canonical .fizzo command and does not expand actions or query examples into separate menu entries.

## Activation

Approved as provider fizzo-novel-rin-imup, feature fizzo.novel.catalog, version 1.0.0, tag v1. The manifest pins its entry with SHA-256 integrity. Only approved+enabled modules load in FeatureProviderEngine.

## Remaining verification

Local regression tests use mocked Fetch responses and cover public data mapping, the 23-title cap, Retry-After, provider failures, Canvas image dimensions, button payload, and web command-builder behavior. Actual upstream response compatibility and Android WhatsApp rendering must still be tested using a live Fizzo share link on Termux.
