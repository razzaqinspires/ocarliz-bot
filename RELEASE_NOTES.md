# Ocarliz BOT 1.0.1

- Fixed archive recovery so the newest valid Brotli/RAR generation is restored before snapshot/WAL replay.
- Restored archive entries are also seeded into the active checkpoint map, preventing data loss on the next checkpoint.
- Added a regression test for restoring an archived generation when the post-archive snapshot is intentionally empty.

## Validation

- `npm run check`: 61 JavaScript files pass syntax validation.
- `npm test`: 3 tests pass.
- Local relative-import scan: pass.

Live Baileys pairing, WhatsApp button rendering, group admin operations, Ollama inference, and external network services still require testing in the target environment.
