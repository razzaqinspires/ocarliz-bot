# OCARLIZ Feature Provider Registry

Folder ini adalah intake dan runtime registry untuk modul fitur dari berbagai tim. Letakkan provider di sini, bukan di \`src/plugins\`: provider bukan command WhatsApp dan tidak boleh ikut dimuat oleh CommandRegistry.

## Struktur folder

\`\`\`text
src/providers/
  README.md
  youtube/
    yt-dlp/
      provider.json
      index.js
  fizzo-novel/
    rin-imup/
      provider.json
      INTAKE.md
  <feature>/
    <team-or-provider-id>/
      provider.json
      index.js
\`\`\`

Setiap provider memiliki ID unik, feature key, team/creator, version, versionTag, priority, entry, dan SHA-256 integrity. Priority lebih kecil dicoba lebih dahulu.

## Siklus intake dan approval

1. Buat folder provider baru untuk setiap tim/implementasi. Jangan menimpa folder tim lain.
2. Simpan script asli, README, dan metadata. Jangan menghapus watermark bila pemilik modul mensyaratkannya.
3. Mulai dengan \`state: "pending-review"\` dan \`enabled: false\`. Registry hanya membaca manifest; script JavaScript belum diimpor atau dieksekusi.
4. Audit kode, README, imports/dependencies, endpoint, API key/token, folder output, ukuran file, error handling, watermark, dan ketentuan pemakaian.
5. Adaptasikan source yang disetujui ke kontrak provider, kemudian hitung SHA-256 dari entry file.
6. Hanya sesudah review, ubah manifest menjadi \`state: "approved"\`, \`enabled: true\`, dan integrity yang cocok.

**Keamanan:** provider approved dieksekusi di proses Node.js utama. Manifest approval dan SHA-256 adalah kontrol review/integrity, bukan sandbox OS. Jangan aktifkan kode yang belum diperiksa. Simpan rahasia di environment variable; jangan menulis API key/cookie/token pada manifest atau log.

## Contoh manifest

\`\`\`json
{
  "schemaVersion": 1,
  "id": "youtube-team-b",
  "feature": "youtube.download",
  "name": "YouTube Team B",
  "team": "Team B",
  "version": "2.0.0",
  "versionTag": "v2",
  "priority": 200,
  "state": "pending-review",
  "enabled": false,
  "entry": "index.js",
  "integrity": "sha256:<64 lowercase hex characters>",
  "timeoutMs": 120000
}
\`\`\`

Hitung integrity setelah review:

\`\`\`bash
node --input-type=module -e "import { createHash } from 'node:crypto'; import { readFileSync } from 'node:fs'; console.log('sha256:' + createHash('sha256').update(readFileSync(process.argv[1])).digest('hex'))" src/providers/youtube/team-b/index.js
\`\`\`

## Kontrak modul provider

\`\`\`js
export default {
  id: 'youtube-team-b',
  feature: 'youtube.download',
  version: '2.0.0',
  async execute(input, { signal, provider, logger }) {
    // Validasi input, hormati AbortSignal dan timeout manifest.
    // Return object hasil yang dinormalisasi.
    // Untuk rate limit: error.statusCode = 429;
    // opsional error.retryAfterMs = 60_000.
    // Untuk input tidak valid: error.noFallback = true.
    return { filePath: '/absolute/path/inside/allowed-output-folder', size: 1234 };
  }
};
\`\`\`

## Pemilihan provider dan fallback

- Default: semua provider approved untuk feature yang sama dicoba menurut priority.
- \`--v2\`, \`--v3\`, dan seterusnya: hanya mencoba provider dalam versionTag itu; tidak diam-diam kembali ke v1.
- \`--provider <id>\`: mengunci satu provider.
- Rate limit menggunakan Retry-After jika ada; credential expired dan kegagalan upstream memberi cooldown; timeout/network/server error memicu fallback.
- Input invalid tidak dicoba ulang di semua provider.
- Health/cooldown disimpan di JSON database \`feature-provider-state\`.
- \`.providers\` (owner-only) menampilkan active/intake/health, \`.providers reload\` memindai folder, dan \`.providers reset <id>\` menghapus health provider aktif yang baru diperbaiki.

## Active provider: Fizzo Novel — Rin imup

- Provider ID: fizzo-novel-rin-imup
- Feature key: fizzo.novel.catalog
- Version tag: v1
- Source/team: Rin imup; https://whatsapp.com/channel/0029Vb8SClgHQbRwhvyMDo0m
- Base: https://www.fizzo.org
- One canonical command: .fizzo [keyword|book_id/link] [--page n] [--list|--chapters] [--limit 1-23]. Bare .fizzo and .fizzo <keyword> search web-indexed public Fizzo share links and return verified Book IDs in a paginated list; this is not the complete Fizzo internal catalogue. Selecting a book opens .fizzo <book_id> detail, CTA Copy for Book ID, and a Daftar Bab quick reply. --list opens chapter IDs; selecting a row sends .fizzo <chapter_id> and resolves the persistent Book ID context. The chapter action list offers reading hand-off to official Fizzo and CTA Copy for Book ID/Chapter ID.
- The adapter converts the supplied CommonJS sample into the repository's ESM provider contract and uses Node.js Fetch; no Axios/Cheerio dependency was added.
- The original creator hash was checked and resolves to Rin imup. The adapter retains the creator/source attribution.
- Only public book metadata and up to 23 preview chapter titles are returned. It does not fetch chapter body text, sign into a Fizzo account, modify covers, or remove/alter any watermark.
- The original code endpoint/API could not be reached from the development environment, so live upstream response compatibility still requires a device-side smoke test. The provider is approved based on source review and local mock-based regression tests, not a claim of live API success.
