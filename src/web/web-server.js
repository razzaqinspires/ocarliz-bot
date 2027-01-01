import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';
import { googleSearch } from '../services/google-search.js';
import { YouTubeService } from '../services/youtube-service.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(HERE, 'public');
const ACCESS_COOKIE = 'ocarliz_dashboard_access';
const ASSETS_DIR = path.resolve(HERE, '../../assets');

export function isLoopbackRequest(req) {
  const address = String(req.socket?.remoteAddress || '').toLowerCase();
  const loopback = address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
  // cloudflared proxies public traffic over loopback but preserves Cloudflare headers.
  const arrivedThroughCloudflare = Boolean(req.headers['cf-connecting-ip'] || req.headers['cf-ray']);
  return loopback && !arrivedThroughCloudflare;
}

export function isPublicAffiliateTrackingPath(pathname) {
  return /^\\/go\\/[a-f0-9]{24}$/i.test(String(pathname || ''));
}


function cookieValue(header, name) {
  const entry = String(header || '').split(';').map(part => part.trim()).find(part => part.startsWith(name + '='));
  if (!entry) return '';
  try { return decodeURIComponent(entry.slice(name.length + 1)); } catch { return ''; }
}

export class WebServer {
  constructor(app) { this.app = app; this.server = null; this.requests = new Map(); this.lastRateLimitSweep = 0; this.searchRequests = new Map(); this.youtubeSearch = new YouTubeService(); }
  #rateLimit(req, res, next) {
    const remoteAddress = req.socket?.remoteAddress || 'unknown';
    const socketAddress = String(req.socket?.remoteAddress || '').toLowerCase();
    const socketIsLoopback = socketAddress === '127.0.0.1' || socketAddress === '::1' || socketAddress === '::ffff:127.0.0.1';
    const forwardedAddress = socketIsLoopback && this.app.cloudflareTunnel?.enabled
      ? String(req.headers['cf-connecting-ip'] || '').trim()
      : '';
    const ip = isIP(forwardedAddress) ? forwardedAddress : remoteAddress;
    const now = Date.now();
    if (now - this.lastRateLimitSweep > 60_000 || this.requests.size > 5_000) {
      for (const [key, value] of this.requests) if (now - value.start > 120_000) this.requests.delete(key);
      this.lastRateLimitSweep = now;
    }
    if (this.requests.size > 10_000 && !this.requests.has(ip)) return res.status(503).json({ error: 'Request capacity temporarily limited' });
    const entry = this.requests.get(ip) || { count: 0, start: now };
    if (now - entry.start > 60_000) { entry.count = 0; entry.start = now; }
    entry.count++;
    this.requests.set(ip, entry);
    if (entry.count > 120) return res.status(429).json({ error: 'Rate limit exceeded' });
    next();
  }
  #protectQuickTunnel(req, res, next) {
    const tunnel = this.app.cloudflareTunnel;
    if (isLoopbackRequest(req)) return next();
    if (!tunnel?.enabled) return next();
    if (!tunnel.isReady || !tunnel.accessToken || !tunnel.accessPrefix) return res.status(503).type('text/plain').send('OCARLIZ dashboard is temporarily unavailable while its secure tunnel reconnects.');

    // Affiliate tracking redirects are public but never expose or set the dashboard access cookie.
    if (isPublicAffiliateTrackingPath(req.path)) return next();

    const prefix = tunnel.accessPrefix;
    const requestPath = req.path;
    if (requestPath === prefix || requestPath.startsWith(prefix + '/')) {
      const expected = prefix.slice('/access/'.length);
      if (expected !== tunnel.accessToken) return res.status(404).end();
      res.setHeader('Set-Cookie', ACCESS_COOKIE + '=' + tunnel.accessToken + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=43200');
      const remainder = req.url.slice(prefix.length);
      const destination = remainder.startsWith('/') && !remainder.startsWith('//') ? remainder : remainder.startsWith('?') ? '/' + remainder : '/';
      return res.redirect(302, destination);
    }

    if (cookieValue(req.headers.cookie, ACCESS_COOKIE) === tunnel.accessToken) return next();
    return res.status(401).type('text/plain').send('Dashboard access is private. Open the authorized OCARLIZ link.');
  }
  async start() {
    const server = express();
    server.disable('x-powered-by');
    server.set('trust proxy', false);
    server.use(helmet({ contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'https:'], connectSrc: ["'self'"],
      fontSrc: ["'self'", 'data:'], objectSrc: ["'none'"], upgradeInsecureRequests: null
    } } }));
    server.use((req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
      next();
    });
    server.use((req, res, next) => this.#rateLimit(req, res, next));
    server.use((req, res, next) => this.#protectQuickTunnel(req, res, next));
    server.use(express.json({ limit: '32kb' }));
    server.get('/go/:token', async (req, res) => {
      const token = String(req.params.token || '').toLowerCase();
      if (!/^[a-f0-9]{24}$/.test(token)) return res.status(404).end();
      const cloudflareAddress = String(req.headers['cf-connecting-ip'] || '').trim();
      const forwardedAddress = this.app.cloudflareTunnel?.enabled && isIP(cloudflareAddress)
        ? cloudflareAddress
        : '';
      const remoteAddress = forwardedAddress || String(req.socket?.remoteAddress || 'unknown');
      try {
        const result = await this.app.affiliateMarketing.trackClick(token, {
          remoteAddress,
          userAgent: String(req.headers['user-agent'] || '')
        });
        if (!result.ok) return res.status(404).type('text/plain').send('Promotion link is unavailable.');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
        return res.redirect(302, result.destination);
      } catch (error) {
        this.app.logger.warn({ err: error, token }, 'Affiliate tracking redirect failed');
        return res.status(503).type('text/plain').send('Promotion service is temporarily unavailable.');
      }
    });

    server.get('/fizzo', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'fizzo.html')));
    server.get('/group-tools', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'group-tools.html')));
    server.get('/rpg', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'rpg.html')));
    server.get('/menfess', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'menfess.html')));
    server.use('/assets', express.static(ASSETS_DIR, { maxAge: '7d', immutable: true, fallthrough: false, dotfiles: 'deny', index: false }));
    server.use(express.static(PUBLIC_DIR, { extensions: ['html'], maxAge: '1h', dotfiles: 'deny', index: 'index.html' }));

    server.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
    server.post('/api/search', async (req, res) => {
      const socketAddress = String(req.socket?.remoteAddress || '').toLowerCase();
      const socketIsLoopback = socketAddress === '127.0.0.1' || socketAddress === '::1' || socketAddress === '::ffff:127.0.0.1';
      const forwarded = socketIsLoopback && this.app.cloudflareTunnel?.enabled
        ? String(req.headers['cf-connecting-ip'] || '').trim()
        : '';
      const address = isIP(forwarded) ? forwarded : String(req.socket?.remoteAddress || 'unknown');
      const now = Date.now();
      for (const [key, entry] of this.searchRequests) {
        if (now - entry.start > 5 * 60_000) this.searchRequests.delete(key);
      }
      const quota = this.searchRequests.get(address) || { count: 0, start: now };
      if (now - quota.start > 5 * 60_000) { quota.count = 0; quota.start = now; }
      quota.count += 1;
      this.searchRequests.set(address, quota);
      if (quota.count > 25) return res.status(429).json({ error: 'Batas pencarian tercapai. Coba lagi beberapa menit.' });

      const type = String(req.body?.type || 'google').toLowerCase();
      const query = String(req.body?.query || '').trim().slice(0, 250);
      const limit = Math.max(1, Math.min(10, Number(req.body?.limit) || 7));
      const page = Math.max(1, Math.min(20, Number(req.body?.page) || 1));
      if (!query) return res.status(400).json({ error: 'Masukkan kata kunci pencarian.' });
      if (!['google', 'instagram', 'youtube', 'news'].includes(type)) {
        return res.status(400).json({ error: 'Jenis pencarian tidak dikenal.' });
      }

      const startedAt = Date.now();
      try {
        let results = [];
        let provider = 'youtube';
        let cacheHit = false;
        let hasNextPage = false;
        if (type === 'youtube') {
          results = await this.youtubeSearch.search(query, { limit, page });
          hasNextPage = Boolean(results.hasNextPage);
        } else {
          const mode = type === 'instagram' ? String(req.body?.mode || 'posts').toLowerCase() : 'web';
          if (type === 'instagram' && !['posts', 'reels', 'profiles'].includes(mode)) {
            return res.status(400).json({ error: 'Mode Instagram harus posts, reels, atau profiles.' });
          }
          const requestedProvider = type === 'news'
            ? 'news'
            : type === 'google'
              ? ['auto', 'google', 'ddg', 'bing', 'news'].includes(String(req.body?.provider || 'auto'))
                ? String(req.body?.provider || 'auto')
                : 'auto'
              : 'auto';
          const found = await googleSearch(query, { mode, provider: requestedProvider, limit, page });
          results = found.results || [];
          provider = found.meta?.providerUsed || requestedProvider;
          cacheHit = Boolean(found.meta?.cacheHit);
          hasNextPage = Boolean(found.meta?.hasNextPage);
        }

        const safeResults = results.slice(0, limit).map(item => ({
          id: item.id || null,
          title: String(item.title || 'Tanpa judul').slice(0, 240),
          url: item.url,
          domain: item.domain || (() => { try { return new URL(item.url).hostname.replace(/^www\\./, ''); } catch { return ''; } })(),
          snippet: String(item.snippet || '').slice(0, 1800),
          description: String(item.description || item.snippet || '').slice(0, 2200),
          imageUrl: item.thumbnail || item.imageUrl || null,
          channel: item.channel || null,
          durationSec: item.durationSec ?? null,
          views: item.views ?? null,
          likes: item.likes ?? null,
          uploadDate: item.uploadDate || item.publishedAt || null,
          source: item.source || provider
        })).filter(item => {
          try { return ['http:', 'https:'].includes(new URL(item.url).protocol); }
          catch { return false; }
        });
        res.json({
          type, query, page, limit, results: safeResults, provider, cacheHit,
          durationMs: Date.now() - startedAt,
          hasNextPage: hasNextPage && safeResults.length > 0
        });
      } catch (error) {
        this.app.logger.warn({ err: error, type, query }, 'Website search request failed');
        res.status(503).json({ error: 'Pencarian sementara tidak tersedia: ' + String(error.message || error).slice(0, 220) });
      }
    });

    server.post('/api/web-chat', async (req, res) => {
      const message = String(req.body?.message || '').trim().slice(0, 3000);
      if (!message) return res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      const address = String(req.socket?.remoteAddress || 'guest').replace(/[^a-zA-Z0-9:._-]/g, '').slice(0, 80);
      try {
        if (/^\.(help|menu|commands)\b/i.test(message)) {
          const available = this.app.registry.list({ includeOwner: false }).map(plugin => '.' + plugin.name).slice(0, 80);
          return res.json({ reply: 'Direktori command publik:\n' + available.join(' · ') + '\n\nUntuk menjalankan command WhatsApp yang membutuhkan sesi, gunakan chat WhatsApp bot. Chat website saat ini menjalankan percakapan AI.' });
        }
        const reply = await this.app.ai.chat('web:' + address, 'Web Visitor', message);
        res.json({ reply, provider: this.app.ai.providerState.active });
      } catch (error) {
        this.app.logger.warn({ err: error }, 'Web chat response failed');
        res.status(503).json({ error: 'Layanan AI sedang tidak tersedia. Coba kembali setelah provider pulih.' });
      }
    });
    server.get('/api/health', (req, res) => res.json({
      ok: true,
      name: this.app.config.botName,
      at: new Date().toISOString(),
      tunnel: this.app.cloudflareTunnel?.state || 'disabled'
    }));
    server.get('/api/commands', (req, res) => {
      const commands = this.app.registry.list({ includeOwner: false }).map(plugin => ({ name: plugin.name, aliases: plugin.aliases, category: plugin.category, usage: plugin.usage, description: plugin.description, url: '/commands/' + plugin.name }));
      res.json({ commands });
    });
    server.get('/api/commands/:name', (req, res) => {
      const plugin = this.app.registry.get(req.params.name);
      if (!plugin || plugin.ownerOnly || plugin.hidden) return res.status(404).json({ error: 'Command not found' });
      const policy = this.app.databases.get('cooldown-policies').get(plugin.name, null);
      res.json({ name: plugin.name, category: plugin.category, usage: plugin.usage, description: plugin.description, cooldown: policy?.seconds ?? null, aliases: plugin.aliases, groupOnly: plugin.groupOnly, adminOnly: plugin.adminOnly, ownerOnly: plugin.ownerOnly, capabilities: plugin.capabilities, complexity: plugin.complexity ?? 1, freeEnergy: plugin.freeEnergy ?? false, url: '/commands/' + plugin.name });
    });
    server.get('/api/suggest', (req, res) => {
      const query = String(req.query.q || '').toLowerCase().slice(0, 40);
      if (query.length < 2) return res.json({ suggestions: [] });
      const distance = (a, b) => {
        const matrix = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
        for (let j = 0; j <= b.length; j++) matrix[0][j] = j;
        for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) matrix[i][j] = Math.min(matrix[i-1][j] + 1, matrix[i][j-1] + 1, matrix[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
        return matrix[a.length][b.length];
      };
      const suggestions = this.app.registry.list({ includeOwner: false }).map(plugin => {
        const d = distance(query, plugin.name);
        return { name: plugin.name, percent: Math.max(0, Math.round((1 - d / Math.max(query.length, plugin.name.length, 1)) * 100)), d };
      }).filter(item => item.d <= Math.max(2, Math.floor(query.length * 0.45))).sort((a,b) => a.d - b.d).slice(0, 3);
      res.json({ suggestions });
    });
    server.get('/api/dashboard', async (req, res) => {
      try {
        const [system, ai, weather] = await Promise.all([
          this.app.diagnostics.snapshot({ speedtest: req.query.speedtest === 'true' }),
          this.app.ai.health(),
          this.app.weather.current().catch(error => ({ error: error.message, location: this.app.config.weather.location }))
        ]);
        res.json({ system, ai, weather, commands: this.app.registry.list({ includeOwner: false }).length, groups: this.app.databases.get('group-metadata').size, users: this.app.databases.get('users').size, cache: this.app.groups.stats() });
      } catch (error) { this.app.logger.warn({ err: error }, 'Dashboard telemetry request failed'); res.status(503).json({ error: 'Dashboard telemetry temporarily unavailable' }); }
    });
    server.get('/api/status/:token', async (req, res) => {
      const token = String(req.params.token || '');
      if (!/^[a-f0-9]{64}$/.test(token)) return res.status(404).json({ error: 'Status link tidak valid.' });
      const links = this.app.databases.get('dashboard-links');
      const link = links.get(token);
      if (!link || link.expiresAt <= Date.now()) {
        if (link) await links.delete(token);
        return res.status(410).json({ error: 'Status link sudah kedaluwarsa. Jalankan .status kembali di WhatsApp.' });
      }
      const user = await this.app.users.getStatus(link.userId);
      const level = user.levelInfo;
      const wallet = this.app.databases.get('economy').get(link.userId, { coins: 0 });
      const hits = Object.values(user.commandHits || {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
      res.json({
        profile: {
          name: user.name || 'Pengguna', level: level.level, progress: level.progress,
          xp: user.xp || 0, energy: user.energy || 0, coins: wallet.coins || 0,
          points: user.points || 0, warnings: user.warnings || 0,
          banned: Boolean(user.bannedUntil > Date.now()),
          banRemaining: user.banRemaining, rank: this.app.rankForLevel(level.level),
          aiCloseness: user.aiCloseness || 0, aiRelationshipLevel: user.aiRelationshipLevel || 1,
          aiMood: user.aiMood || 'calm', totalMessages: user.totalMessages || 0,
          commandHits: hits, updatedAt: user.lastSeenAt || user.createdAt
        },
        expiresAt: link.expiresAt
      });
    });
    server.get('/api/leaderboard', (req, res) => res.json({ users: this.app.leaderboard.topUsers(20), commands: this.app.leaderboard.topCommands(20) }));
    server.get('/api/game/:id/:token', (req, res) => {
      const game = this.app.games.findById(req.params.id);
      const playerId = this.app.games.authorizeWeb(game, req.params.token);
      if (!game || !playerId) return res.status(404).json({ error: 'Sesi atau akses pemain tidak ditemukan.' });
      const users = this.app.databases.get('users');
      const creator = users.get(game.creatorId, {});
      const opponent = users.get(game.opponentId, {});
      res.json({
        id: game.id, board: game.board, turn: game.turn, status: game.status,
        mode: game.mode, bet: game.bet, winner: game.winner, revision: game.revision || 0,
        player: playerId, playerMark: playerId === game.creatorId ? 'X' : 'O',
        creator: creator.name || 'Player X', opponent: game.mode === 'ai' ? 'Ocarliz AI' : opponent.name || 'Player O',
        lastMoveAt: game.lastMoveAt, createdAt: game.createdAt
      });
    });
    server.post('/api/game/:id/:token/move', async (req, res) => {
      const index = Number(req.body?.index);
      if (!Number.isInteger(index) || index < 0 || index > 8) return res.status(400).json({ error: 'Pilih kotak 1 sampai 9.' });
      try {
        const game = await this.app.games.moveFromWeb(req.params.id, req.params.token, index, req.body?.expectedRevision ?? null);
        const image = await this.app.canvas.ticTacToe({ board: game.board, turn: game.turn, title: game.status === 'finished' ? 'MATCH FINISHED' : 'LIVE TIC-TAC-TOE', mode: game.mode, revision: game.revision || 0 });
        const turnName = game.status === 'finished'
          ? (game.winner === 'draw' ? 'Pertandingan berakhir seri' : 'Pemenang: ' + game.winner)
          : game.mode === 'ai' ? 'Giliran Anda (X)' : 'Giliran pemain ' + game.turn;
        const boardRows = [0, 3, 6].map(start => game.board.slice(start, start + 3).map((mark, offset) => (start + offset + 1) + ':' + (mark || '·')).join('   ')).join('\n');
        const caption = [
          '*OCARLIZ GAME ARENA*',
          '*TIC-TAC-TOE · ' + (game.mode === 'ai' ? 'MODE AI' : 'DUEL PEMAIN') + '*',
          '',
          '*STATUS SESI*',
          (game.status === 'active' ? 'BERLANGSUNG' : 'SELESAI') + ' · ' + turnName,
          'Revisi papan: ' + (game.revision || 0),
          '',
          '*PAPAN PERMAINAN*',
          boardRows,
          '',
          game.status === 'active' ? 'Pilih posisi kosong melalui daftar atau balas pesan papan ini dengan angka 1–9.' : 'Pertandingan telah selesai.'
        ].join('\n');
        for (const sock of this.app.sockets || []) {
          try {
            const boardMessage = await sock.sendMessage(game.chatId, { image, caption });
            game.boardMessageId = boardMessage?.key?.id || null;
            game.boardMessageChatId = game.chatId;
            game.moveListMessageId = null;
            if (game.status === 'active') {
              const listMessage = await sock.sendMessage(game.chatId, {
                text: 'Giliran: ' + turnName + '\nPilih posisi kosong atau balas pesan papan dengan angka 1–9.',
                footer: 'OCARLIZ BOT · WHATSAPP GAME CONTROL',
                title: 'PILIH LANGKAH TIC-TAC-TOE',
                buttonText: 'Pilih posisi',
                sections: [{ title: 'Posisi yang tersedia', rows: game.board.map((mark, i) => ({ title: 'Posisi ' + (i + 1) + (mark ? ' · ' + mark : ' · Kosong'), rowId: 'ttt:move:' + i, description: mark ? 'Sudah terisi' : 'Pilih kotak ini' })).filter((row, i) => !game.board[i]) }]
              }, { quoted: boardMessage });
              game.moveListMessageId = listMessage?.key?.id || null;
            }
            await this.app.databases.get('games').set(game.chatId, game);
          } catch (error) { this.app.logger.warn({ err: error, gameId: game.id }, 'WhatsApp game update delivery failed'); }
        }
        res.json({ ok: true, revision: game.revision || 0, board: game.board, turn: game.turn, status: game.status, winner: game.winner });
      } catch (error) {
        const status = /giliran|bukan peserta|token tidak valid/i.test(error.message) ? 403 : 409;
        res.status(status).json({ error: error.message });
      }
    });
    server.get('/api/game-leaderboard', (req, res) => {
      const users = this.app.databases.get('users').values().map(user => ({ name: user.name, wins: user.gameWins || 0, played: user.gamePlayed || 0 })).sort((a,b) => b.wins - a.wins).slice(0, 10);
      res.json({ users });
    });
    server.get('/antispam', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));
    server.get('/search', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'search.html')));
    server.get('/commands/:name', (req, res) => {
      if (!/^[a-z0-9-]{1,48}$/i.test(String(req.params.name || ''))) return res.status(404).end();
      res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
    });
    server.get('/status/:token', (req, res) => {
      if (!/^[a-f0-9]{64}$/.test(String(req.params.token || ''))) return res.status(404).end();
      res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
    });
    server.get('/play/:id/:token', (req, res) => {
      if (!/^[a-z0-9-]{6,80}$/i.test(String(req.params.id || '')) || !/^[a-f0-9]{64}$/.test(String(req.params.token || ''))) return res.status(404).end();
      res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
    });
    server.get('/play', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

    this.server = await new Promise((resolve, reject) => {
      const instance = server.listen(this.app.config.port, this.app.config.host, () => resolve(instance));
      instance.once('error', reject);
    });
    this.app.logger.info({ host: this.app.config.host, port: this.app.config.port }, 'Ocarliz web dashboard listening');
    return this.server;
  }
  async close() { if (!this.server) return; await new Promise(resolve => this.server.close(resolve)); this.server = null; }
}
