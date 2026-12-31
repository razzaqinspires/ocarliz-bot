const BAILEYS_DOCS_URL = 'https://baileys.wiki/';
const BAILEYS_REPOSITORY_URL = 'https://github.com/WhiskeySockets/Baileys';

const TOPICS = {
  overview: [
    '*MURID BOT — PROGRAM OVERVIEW*',
    'Program riset dan pengembangan software yang berfokus pada WhatsApp automation, rekayasa perangkat lunak, dan integrasi sistem.',
    '',
    'Biaya pendaftaran: *Rp40.000* (satu kali untuk keikutsertaan program).',
    'Pendekatan: materi terstruktur, eksperimen terkontrol, evaluasi kode, dan proyek praktik.',
    'Target kompetensi: mampu memahami arsitektur, membangun fitur, menelusuri bug, menguji, dan mendokumentasikan sistem.',
    '',
    'Program ini merupakan pembelajaran teknis. Tidak menjanjikan pekerjaan, pendapatan, atau hasil instan.'
  ],
  kurikulum: [
    '*KURIKULUM TEKNIS*',
    '1. JavaScript modern: scope, async/await, promise, modules, error handling.',
    '2. Node.js & ESM: runtime, filesystem, process, package management, environment configuration.',
    '3. WhatsApp Bot: Baileys, socket lifecycle, pairing/session, event updates, message serialization.',
    '4. Plugin architecture: command registry, aliases, middleware, command context, hot reload.',
    '5. Interactive messages: quick reply, CTA URL, single-select list, carousel, dan fallback.',
    '6. Data engineering: JSON database, schema discipline, write-ahead log, checkpoint, recovery, dan idempotency.',
    '7. Integrasi: REST API, validasi input, timeout, retry, rate limit, dan cache.',
    '8. Reliability & security: logging, debugging, testing, permission boundary, secret management, dan deployment.'
  ],
  metode: [
    '*METODE PEMBELAJARAN*',
    '• Concept briefing — tujuan, teori inti, dan batas keamanan.',
    '• Guided lab — mentor memberi studi kasus serta kerangka eksperimen.',
    '• Experimental development — peserta membangun atau memodifikasi fitur pada lingkungan uji.',
    '• Evaluation — menguji hasil, membaca log, memperbaiki regresi, dan mengevaluasi performa.',
    '• Code review — memeriksa keterbacaan, keamanan, maintainability, dan kesesuaian arsitektur.',
    '• Capstone — menyusun fitur terpadu beserta dokumentasi dan test case.',
    '',
    'Gunakan Eval atau test environment sebagai ruang eksperimen. Jangan menguji kode berisiko pada bot atau grup produksi.'
  ],
  advanced: [
    '*ADVANCED ENGINEERING TOPICS*',
    '• Event-driven design: memisahkan event WhatsApp, command dispatch, service layer, dan transport response.',
    '• Command lifecycle: parsing multi-prefix, permission gate, cooldown, energy policy, execution, telemetry, dan reward.',
    '• Baileys native flow: menyusun single_select, quick_reply, cta_url, carousel, dan strategi fallback per klien.',
    '• Persistent state: JSONL/WAL, atomic checkpoint, recovery, domain database, idempotent transaction, dan audit log.',
    '• API integration: request validation, URL allowlist, bounded response, timeout, retry/backoff, serta circuit breaker.',
    '• Observability: structured logger, correlation ID, execution duration, error taxonomy, dan health diagnostics.',
    '• Deployment: konfigurasi Node.js, Termux/VPS, Cloudflare Quick Tunnel, access gate, restart, dan smoke test.',
    '• Quality assurance: unit test, integration test, regression test, static checks, dan CI pipeline.',
    '',
    'Topik lanjutan diberikan sesuai kesiapan dan cakupan proyek; tidak semua modul harus dipelajari sekaligus.'
  ],
  tools: [
    '*TOOLCHAIN & REFERENSI*',
    '• Node.js 22+ dan JavaScript ES Modules.',
    '• @whiskeysockets/baileys untuk konektivitas WhatsApp Web.',
    '• Git dan GitHub untuk version control serta code review.',
    '• JSON database / PostgreSQL sebagai bahan pembahasan penyimpanan data.',
    '• REST API, Fetch, Express, dan validasi input.',
    '• Eval/test environment, Node test runner, serta CI.',
    '• Cloudflare Quick Tunnel untuk demonstrasi website development sementara.',
    '',
    'Dokumentasi resmi Baileys: ' + BAILEYS_DOCS_URL,
    'Source repository: ' + BAILEYS_REPOSITORY_URL
  ],
  affiliate: [
    '*AFFILIATE & REFERRAL PROGRAM*',
    'Keikutsertaan sebagai affiliate wajib didaftarkan terlebih dahulu melalui .affiliate daftar.',
    '',
    'Pembagian dari setiap pendaftaran Murid Bot yang lunas dan disetujui:',
    '• Komisi affiliate: *Rp10.000* per pendaftar valid.',
    '• Kontribusi mentor/program: *Rp30.000* per pendaftar.',
    '• Total biaya pendaftaran: *Rp40.000*.',
    '',
    '*SIMULASI KOMISI*',
    '1 pendaftaran valid = Rp10.000',
    '5 pendaftaran valid = Rp50.000',
    '10 pendaftaran valid = Rp100.000',
    '25 pendaftaran valid = Rp250.000',
    '',
    'Komisi hanya masuk setelah pembayaran referral diverifikasi dan disetujui owner. Klik, prospek, atau invoice yang belum lunas tidak dihitung sebagai pendapatan.',
    'Kode affiliate dapat dicantumkan ketika membuat invoice: .daftarmuridbot KODE.',
    'Pencatatan komisi sudah tersedia; pencairan dilakukan melalui proses manual. Tracking URL iklan dan dashboard klik belum aktif dan direncanakan sebagai pengembangan berikutnya.',
    'Pendapatan tidak dijamin dan bergantung pada pendaftaran valid.'
  ],
  ethics: [
    '*RESEARCH ETHICS & LAB RULES*',
    '1. Eksperimen dilakukan pada akun, data, dan sistem yang dimiliki atau memiliki izin.',
    '2. Jangan menyebarkan session, token, password, nomor rekening, atau data pribadi.',
    '3. Gunakan test environment sebelum integrasi ke sistem utama.',
    '4. Pertanyaan teknis harus menyertakan konteks, potongan log yang sudah disanitasi, dan langkah reproduksi.',
    '5. Hormati lisensi library, kebijakan platform, serta hak cipta.',
    '6. Komunikasi teknis harus tertib, relevan, dan saling menghormati.'
  ],
  faq: [
    '*FAQ MURID BOT*',
    '• Biaya: Rp40.000 untuk pendaftaran program.',
    '• Pembayaran: melalui metode yang dikonfigurasi owner; invoice berlaku 24 jam.',
    '• Aktivasi: dilakukan setelah pembayaran diverifikasi owner.',
    '• Affiliate: wajib registrasi lebih dulu; komisi dihitung dari pembayaran referral yang disetujui.',
    '• Iklan: tracking URL iklan belum tersedia pada tahap ini.',
    '• Perangkat: materi praktik membutuhkan Node.js 22+ dan akses terminal/Git sesuai modul.',
    '• Hasil: peserta perlu mengerjakan latihan; kelulusan dan penguasaan materi tidak otomatis.'
  ]
};

const ROWS = [
  { title: 'Program Overview', description: 'Tujuan, biaya, dan jalur keikutsertaan', id: '.muridbot query overview' },
  { title: 'Kurikulum Teknis', description: 'Materi dari JavaScript hingga deployment', id: '.muridbot query kurikulum' },
  { title: 'Metode Pembelajaran', description: 'Lab, eksperimen, evaluasi, code review', id: '.muridbot query metode' },
  { title: 'Advanced Engineering', description: 'Arsitektur, native flow, database, API, CI', id: '.muridbot query advanced' },
  { title: 'Toolchain & Referensi', description: 'Node.js, Baileys, GitHub, testing', id: '.muridbot query tools' },
  { title: 'Affiliate & Pendapatan', description: 'Registrasi, komisi, simulasi, dan ketentuan', id: '.muridbot query affiliate' },
  { title: 'Research Ethics', description: 'Keamanan eksperimen dan protokol laboratorium', id: '.muridbot query ethics' },
  { title: 'FAQ', description: 'Biaya, invoice, affiliate, dan perangkat', id: '.muridbot query faq' },
  { title: 'Baca Docs @whiskeysockets/baileys', description: 'Dokumentasi resmi library WhatsApp', id: '.muridbot docs' },
  { title: 'Daftar Affiliate', description: 'Daftarkan akun sebelum membagikan kode referral', id: '.affiliate daftar' }
];

function resolveTopic(query) {
  const value = String(query || '').trim().toLowerCase();
  if (!value) return null;
  if (TOPICS[value]) return value;
  const aliases = [
    ['kurikulum', ['materi', 'silabus', 'belajar', 'javascript', 'node', 'baileys']],
    ['metode', ['metodologi', 'eksperimen', 'eval', 'lab', 'code review']],
    ['advanced', ['lanjutan', 'fitur', 'arsitektur', 'database', 'api', 'native flow', 'testing', 'deployment']],
    ['tools', ['tool', 'referensi', 'perangkat', 'stack']],
    ['affiliate', ['referral', 'komisi', 'penghasilan', 'pendapatan', 'iklan']],
    ['ethics', ['etika', 'aturan', 'protokol', 'keamanan']],
    ['faq', ['pertanyaan', 'biaya', 'invoice', 'perangkat']]
  ];
  return aliases.find(([, words]) => words.some(word => value.includes(word)))?.[0] || null;
}

export default {
  name: 'muridbot',
  aliases: ['murid', 'researchlab'],
  category: 'USER',
  usage: '[query <topik>|docs]',
  description: 'Pusat informasi program Murid Bot, kurikulum, metodologi riset, dokumentasi Baileys, dan affiliate.',
  capabilities: ['render'],
  complexity: 1,
  freeEnergy: true,

  async execute(ctx) {
    const prefix = ctx.prefix || '.';
    const action = String(ctx.args[0] || 'home').toLowerCase();

    if (action === 'docs') {
      return ctx.reply([
        '*OFFICIAL BAILEYS DOCUMENTATION*',
        'Dokumentasi untuk memahami koneksi WhatsApp Web, event, message types, dan interactive messages.',
        '',
        BAILEYS_DOCS_URL,
        BAILEYS_REPOSITORY_URL
      ].join('\n'), {
        urlButtons: [
          { text: 'Buka Baileys Docs', url: BAILEYS_DOCS_URL },
          { text: 'GitHub Repository', url: BAILEYS_REPOSITORY_URL }
        ],
        quickReplies: [{ text: 'Kembali ke Murid Bot', id: prefix + 'muridbot' }],
        footer: 'MURID BOT · OFFICIAL TECHNICAL REFERENCES'
      });
    }

    if (action === 'query' || action === 'info') {
      const topic = resolveTopic(ctx.args.slice(1).join(' '));
      if (!topic) {
        return ctx.reply([
          '*MURID BOT · QUERY GUIDE*',
          'Topik yang tersedia: overview, kurikulum, metode, advanced, tools, affiliate, ethics, faq.',
          'Contoh: .muridbot query advanced',
          'Contoh: .muridbot query pendapatan affiliate'
        ].join('\n'), {
          quickReplies: [
            { text: 'Kurikulum', id: prefix + 'muridbot query kurikulum' },
            { text: 'Advanced', id: prefix + 'muridbot query advanced' },
            { text: 'Affiliate', id: prefix + 'muridbot query affiliate' }
          ]
        });
      }
      return ctx.reply(TOPICS[topic].join('\n'), {
        ...(topic === 'tools' ? { urlButton: { text: 'Baca Dokumentasi Baileys', url: BAILEYS_DOCS_URL } } : {}),
        quickReplies: [{ text: 'Menu Murid Bot', id: prefix + 'muridbot' }]
      });
    }

    const base = ctx.publicUrl
      || ctx.app.publicBaseUrl
      || (ctx.app.cloudflareTunnel?.enabled ? '' : ctx.app.config.publicBaseUrl);
    const registrationUrl = base ? base.replace(/\/$/, '') + '/commands/daftarmuridbot' : null;
    const body = [
      '*MURID BOT*',
      '*PREMIUM RESEARCH & DEVELOPMENT PROGRAM*',
      '',
      'Program pembelajaran dan riset teknologi yang berfokus pada WhatsApp Bot Engineering, Node.js, automation, API integration, dan software architecture.',
      '',
      '*PENDAFTARAN PROGRAM*',
      'Biaya: *Rp40.000*',
      'Aktivasi dilakukan setelah pembayaran diverifikasi.',
      '',
      '*QUICK INFORMATION*',
      'Gunakan daftar pilihan untuk melihat kurikulum, metode, topik engineering lanjutan, dokumentasi resmi, dan program affiliate.',
      '',
      'Affiliate wajib terdaftar sebelum mereferensikan calon murid. Komisi Rp10.000 hanya dihitung untuk pendaftaran yang lunas dan disetujui.',
      '',
      'Perintah informasi: .muridbot query <topik>',
      'Perintah pendaftaran: .daftarmuridbot'
    ].join('\n');

    return ctx.reply(body, {
      ...(registrationUrl ? { urlButton: { text: 'Daftar Murid Bot', url: registrationUrl } } : {}),
      nativeButtons: [{
        name: 'single_select',
        buttonParamsJson: JSON.stringify({
          title: 'Murid Bot Information',
          sections: [{
            title: 'PROGRAM & TECHNICAL RESOURCES',
            highlightLabel: 'BACA DOCS @WHISKEYSOCKETS/BAILEYS',
            rows: ROWS
          }]
        })
      }],
      footer: 'MURID BOT · RESEARCH & DEVELOPMENT'
    });
  }
};
