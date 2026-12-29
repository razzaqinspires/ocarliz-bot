# Fizzo Novel — Team Rin imup

## Intake review completed

- Creator: Rin imup
- Base URL: https://www.fizzo.org
- Source attribution: https://whatsapp.com/channel/0029Vb8SClgHQbRwhvyMDo0m
- Supplied module: CommonJS sample pasted by the project owner in the OCARLIZ development conversation.
- Watermark requirement: preserve. This module does not modify covers or remove watermarks.
- Review result: adapted into the OCARLIZ ESM Feature Provider contract.

## Source review findings

- The supplied code uses the public Fizzo share metadata endpoint /i18n_novel/book/land_page_info/v:version/, with book_id and aid=4171.
- The source uses Axios, imports Cheerio without using it, and exposes detail and chapters actions. The OCARLIZ adapter uses native Fetch and no new dependency.
- The obfuscated creator check was decoded and its checksum verified. The creator value is Rin imup.
- Only public book metadata and preview chapter titles are returned. Chapter body content is not retrieved.
- Share URL input is restricted to HTTPS fizzo.org / www.fizzo.org hosts, and book IDs remain strings to preserve all digits.
- Retry, timeout, response-size, HTTP status, malformed JSON, and cancellation handling were added.

## Activation

Approved as provider fizzo-novel-rin-imup, feature fizzo.novel.catalog, version 1.0.0, tag v1. The manifest pins the entry file with SHA-256 integrity. Only approved+enabled modules are loaded by FeatureProviderEngine.

## Remaining verification

The development environment could not reach the Fizzo upstream endpoint. Local regression tests use mocked responses and cover parsing, data mapping, 23-title cap, retry-after handling, network failure, malformed JSON, and command routing. Actual upstream response compatibility must still be checked through Termux using a valid public share link.
