import { createHmac, randomBytes } from 'node:crypto';

const MODELS = new Set(['CPC', 'CPA', 'CPL', 'CPS']);
const MONEY_LIMIT = 1_000_000_000;
const TOKEN_PATTERN = /^[A-Fa-f0-9]{20,40}$/;

function money(value) {
  return Math.max(0, Math.round(Number(value) || 0));
}

function safeDestination(value) {
  let url;
  try { url = new URL(String(value || '').trim()); }
  catch { throw new Error('URL tujuan kampanye tidak valid. Gunakan URL HTTP atau HTTPS.'); }
  const host = url.hostname.toLowerCase();
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
    || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')
    || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
    throw new Error('URL tujuan harus berupa alamat HTTP(S) publik tanpa kredensial atau host lokal.');
  }
  return url.toString();
}

function newId(prefix) {
  return prefix + '-' + randomBytes(5).toString('hex').toUpperCase();
}

function newCode(prefix, bytes = 6) {
  return prefix + '-' + randomBytes(bytes).toString('hex').toUpperCase();
}

function normalizeCode(value) {
  return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
}

export class AffiliateMarketingService {
  constructor(databases, logger) {
    this.members = databases.get('affiliate-members');
    this.campaigns = databases.get('affiliate-campaigns');
    this.links = databases.get('affiliate-links');
    this.events = databases.get('affiliate-events');
    this.wallets = databases.get('affiliate-wallets');
    this.ledger = databases.get('affiliate-ledger');
    this.withdrawals = databases.get('affiliate-withdrawals');
    this.settings = databases.get('affiliate-settings');
    this.logger = logger;
    this.locks = new Map();
  }

  async #locked(key, task) {
    const previous = this.locks.get(key) || Promise.resolve();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    this.locks.set(key, gate);
    await previous;
    try { return await task(); }
    finally {
      release();
      if (this.locks.get(key) === gate) this.locks.delete(key);
    }
  }

  async #pepper() {
    return this.#locked('visitor-pepper', async () => {
      let pepper = this.settings.get('visitor-pepper', null);
      if (!pepper) {
        pepper = randomBytes(32).toString('hex');
        await this.settings.set('visitor-pepper', pepper);
      }
      return pepper;
    });
  }

  async register(userId, userName) {
    const id = String(userId);
    return this.#locked('member:' + id, async () => {
      const existing = this.getMember(id);
      if (existing) return { member: existing, created: false };
      let code;
      do { code = newCode('AF'); } while (this.members.has('code:' + code));
      const member = {
        userId: id,
        name: String(userName || 'Affiliate Member').slice(0, 80),
        code,
        status: 'active',
        registeredAt: Date.now(),
        createdLinks: 0
      };
      await this.members.set('user:' + id, member);
      await this.members.set('code:' + code, id);
      if (!this.wallets.has(id)) await this.wallets.set(id, {
        affiliateUserId: id, availableBalance: 0, reservedBalance: 0,
        totalEarned: 0, totalWithdrawn: 0, updatedAt: Date.now()
      });
      return { member, created: true };
    });
  }

  getMember(userId) {
    return this.members.get('user:' + String(userId), null);
  }

  getMemberByCode(value) {
    const code = normalizeCode(value);
    const userId = code ? this.members.get('code:' + code, null) : null;
    const member = userId ? this.getMember(userId) : null;
    return member?.status === 'active' ? member : null;
  }

  async createCampaign({ title, description = '', targetUrl, model, rewardValue, budgetCap, ownerId }) {
    const name = String(title || '').trim().slice(0, 100);
    const detail = String(description || '').trim().slice(0, 500);
    const type = String(model || '').trim().toUpperCase();
    const reward = Number(rewardValue);
    const rawBudget = Number(budgetCap);
    const budget = rawBudget;
    if (name.length < 3) throw new Error('Judul kampanye minimal 3 karakter.');
    if (!MODELS.has(type)) throw new Error('Model kampanye harus CPC, CPA, CPL, atau CPS. CPM belum aktif karena impression tracking belum tersedia.');
    if (!Number.isFinite(reward) || reward <= 0 || (type === 'CPS' ? reward > 90 : (!Number.isSafeInteger(reward) || reward > MONEY_LIMIT))) {
      throw new Error(type === 'CPS' ? 'Komisi CPS harus lebih dari 0 sampai 90 persen.' : 'Reward kampanye harus berupa nominal positif.');
    }
    if (!Number.isSafeInteger(budget) || budget < 1 || budget > MONEY_LIMIT) throw new Error('Batas anggaran harus Rp1 sampai Rp1.000.000.000.');
    const campaign = {
      id: newId('CMP'),
      title: name,
      description: detail,
      targetUrl: safeDestination(targetUrl),
      model: type,
      rewardValue: reward,
      budgetCap: budget,
      fundedAmount: 0,
      spentAmount: 0,
      status: 'pending_funding',
      ownerId: String(ownerId),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      clickCount: 0,
      uniqueClickCount: 0,
      approvedEvents: 0
    };
    await this.campaigns.set(campaign.id, campaign);
    return campaign;
  }

  getCampaign(id) {
    return this.campaigns.get(String(id || '').trim().toUpperCase(), null);
  }

  listCampaigns({ activeOnly = false } = {}) {
    return this.campaigns.values()
      .filter(item => item && item.id && (!activeOnly || (item.status === 'active' && item.fundedAmount > item.spentAmount)))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 100);
  }

  async fundCampaign(campaignId, amountValue, reference, ownerId) {
    const amount = Number(amountValue);
    const ref = String(reference || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    const normalizedReference = ref.toLocaleUpperCase('en-US');
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > MONEY_LIMIT) {
      throw new Error('Nominal pendanaan harus Rp1 sampai Rp1.000.000.000.');
    }
    if (ref.length < 4) throw new Error('Referensi penerimaan dana minimal 4 karakter.');
    return this.#locked('funding-reference:' + normalizedReference, async () =>
      this.#locked('campaign:' + String(campaignId).toUpperCase(), async () => {
        const campaign = this.getCampaign(campaignId);
        if (!campaign) throw new Error('Kampanye tidak ditemukan.');
        const duplicate = this.campaigns.values().some(item =>
          (Array.isArray(item.fundingHistory) ? item.fundingHistory : []).some(entry =>
            String(entry.reference || '').trim().replace(/\s+/g, ' ').toLocaleUpperCase('en-US') === normalizedReference
          )
        );
        if (duplicate) throw new Error('Referensi pendanaan ini sudah digunakan. Setiap transfer advertiser hanya boleh dicatat satu kali.');
        if (campaign.fundedAmount + amount > campaign.budgetCap) throw new Error('Pendanaan melebihi batas anggaran kampanye.');
        campaign.fundedAmount += amount;
        campaign.fundingHistory = Array.isArray(campaign.fundingHistory) ? campaign.fundingHistory : [];
        campaign.fundingHistory.push({ amount, reference: ref, ownerId: String(ownerId), createdAt: Date.now() });
        campaign.updatedAt = Date.now();
        await this.campaigns.set(campaign.id, campaign);
        await this.#ledger({
          userId: String(ownerId), type: 'CAMPAIGN_FUNDING_RECORDED',
          amount: 0, reference: ref, campaignId: campaign.id,
          description: 'Pendanaan kampanye dicatat setelah dana diterima secara eksternal.'
        });
        return campaign;
      })
    );
  }

  async activateCampaign(campaignId) {
    return this.#locked('campaign:' + String(campaignId).toUpperCase(), async () => {
      const campaign = this.getCampaign(campaignId);
      if (!campaign) throw new Error('Kampanye tidak ditemukan.');
      if (campaign.status === 'stopped') throw new Error('Kampanye yang dihentikan tidak dapat diaktifkan kembali.');
      if (campaign.fundedAmount <= campaign.spentAmount) throw new Error('Kampanye belum mempunyai dana tersedia. Catat pendanaan setelah menerima pembayaran advertiser.');
      campaign.status = 'active';
      campaign.updatedAt = Date.now();
      await this.campaigns.set(campaign.id, campaign);
      return campaign;
    });
  }

  async stopCampaign(campaignId) {
    return this.#locked('campaign:' + String(campaignId).toUpperCase(), async () => {
      const campaign = this.getCampaign(campaignId);
      if (!campaign) throw new Error('Kampanye tidak ditemukan.');
      campaign.status = 'stopped';
      campaign.updatedAt = Date.now();
      await this.campaigns.set(campaign.id, campaign);
      return campaign;
    });
  }

  async createLink(userId, campaignId, placement = '') {
    const member = this.getMember(userId);
    if (!member || member.status !== 'active') throw new Error('Daftar affiliate terlebih dahulu melalui .affiliate register.');
    const campaign = this.getCampaign(campaignId);
    if (!campaign || campaign.status !== 'active' || campaign.fundedAmount <= campaign.spentAmount) {
      throw new Error('Kampanye tidak ditemukan atau sedang tidak menerima traffic.');
    }
    const source = String(placement || 'general').trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || 'general';
    const existing = this.links.values().find(link =>
      link.affiliateUserId === String(userId) && link.campaignId === campaign.id && link.placement === source && link.status === 'active'
    );
    if (existing) return { link: existing, created: false };
    let token;
    do { token = randomBytes(12).toString('hex'); } while (this.links.has(token));
    const link = {
      token, affiliateUserId: String(userId), affiliateCode: member.code,
      campaignId: campaign.id, placement: source, status: 'active',
      createdAt: Date.now(), clickCount: 0, uniqueClickCount: 0
    };
    await this.links.set(token, link);
    member.createdLinks = Math.max(0, Number(member.createdLinks) || 0) + 1;
    await this.members.set('user:' + String(userId), member);
    return { link, created: true };
  }

  getLink(token) {
    const value = String(token || '').trim().toLowerCase();
    return TOKEN_PATTERN.test(value) ? this.links.get(value, null) : null;
  }

  async trackClick(token, { remoteAddress = '', userAgent = '' } = {}) {
    const initialLink = this.getLink(token);
    if (!initialLink || initialLink.status !== 'active') return { ok: false, reason: 'invalid-link' };
    return this.#locked('campaign:' + initialLink.campaignId, async () =>
      this.#locked('link:' + initialLink.token, async () => {
        const link = this.getLink(initialLink.token);
        if (!link || link.status !== 'active') return { ok: false, reason: 'invalid-link' };
        const campaign = this.getCampaign(link.campaignId);
        if (!campaign || campaign.status !== 'active' || campaign.fundedAmount <= campaign.spentAmount) {
          return { ok: false, reason: 'campaign-unavailable' };
        }

        const pepper = await this.#pepper();
        const visitorHash = createHmac('sha256', pepper)
          .update(String(remoteAddress || 'unknown'))
          .digest('hex');
        const now = Date.now();
        const day = new Date(now).toISOString().slice(0, 10);
        const duplicate = this.events.values().find(event =>
          event.type === 'click' && event.campaignId === campaign.id
          && event.visitorHash === visitorHash && event.day === day
        );
        link.clickCount = Math.max(0, Number(link.clickCount) || 0) + 1;
        campaign.clickCount = Math.max(0, Number(campaign.clickCount) || 0) + 1;
        if (duplicate) {
          await this.links.set(link.token, link);
          await this.campaigns.set(campaign.id, campaign);
          return { ok: true, duplicate: true, destination: campaign.targetUrl };
        }

        const event = {
          id: newId('CLK'),
          type: 'click',
          status: campaign.model === 'CPC' ? 'pending_review' : 'tracked',
          linkToken: link.token,
          affiliateUserId: link.affiliateUserId,
          campaignId: campaign.id,
          visitorHash,
          day,
          userAgent: String(userAgent || '').slice(0, 160),
          createdAt: now
        };
        await this.events.set(event.id, event);
        campaign.uniqueClickCount = Math.max(0, Number(campaign.uniqueClickCount) || 0) + 1;
        link.uniqueClickCount = Math.max(0, Number(link.uniqueClickCount) || 0) + 1;
        await this.links.set(link.token, link);
        await this.campaigns.set(campaign.id, campaign);
        return {
          ok: true, duplicate: false, destination: campaign.targetUrl,
          eventId: campaign.model === 'CPC' ? event.id : null
        };
      })
    );
  }

  async recordConversion(token, externalReference, saleAmount = 0) {
    const link = this.getLink(token);
    if (!link || link.status !== 'active') throw new Error('Tracking link tidak ditemukan atau sudah dinonaktifkan.');
    return this.#locked('campaign:' + link.campaignId, async () => {
      const currentLink = this.getLink(token);
      if (!currentLink || currentLink.status !== 'active') throw new Error('Tracking link tidak ditemukan atau sudah dinonaktifkan.');
      const campaign = this.getCampaign(currentLink.campaignId);
      if (!campaign || campaign.status !== 'active') throw new Error('Kampanye tidak aktif.');
      if (campaign.fundedAmount <= campaign.spentAmount) throw new Error('Dana kampanye tidak tersedia untuk menerima conversion baru.');
      if (!['CPA', 'CPL', 'CPS'].includes(campaign.model)) throw new Error('Kampanye CPC tidak menerima event conversion.');
      const reference = String(externalReference || '').trim().slice(0, 120);
      if (reference.length < 4) throw new Error('Referensi conversion eksternal minimal 4 karakter.');
      const referenceKey = reference.toLocaleUpperCase('en-US');
      const duplicate = this.events.values().find(event =>
        event.type === 'conversion' && event.campaignId === campaign.id
        && String(event.externalReferenceKey || event.externalReference || '').toLocaleUpperCase('en-US') === referenceKey
      );
      if (duplicate) throw new Error('Referensi conversion ini sudah pernah dicatat.');
      const saleInput = Number(saleAmount);
      if (campaign.model === 'CPS' && (!Number.isSafeInteger(saleInput) || saleInput < 1)) {
        throw new Error('Untuk CPS, nominal penjualan harus bilangan bulat rupiah positif yang valid.');
      }
      const sale = campaign.model === 'CPS' ? saleInput : 0;
      const reward = campaign.model === 'CPS'
        ? Math.floor(sale * campaign.rewardValue / 100)
        : money(campaign.rewardValue);
      if (!Number.isSafeInteger(reward) || reward < 1 || reward > MONEY_LIMIT) {
        throw new Error('Reward conversion berada di luar batas aman kampanye. Periksa nilai penjualan, persentase, dan budget.');
      }
      const event = {
        id: newId('CON'),
        type: 'conversion',
        status: 'pending_review',
        linkToken: currentLink.token,
        affiliateUserId: currentLink.affiliateUserId,
        campaignId: campaign.id,
        externalReference: reference,
        externalReferenceKey: referenceKey,
        saleAmount: sale,
        rewardAmount: reward,
        createdAt: Date.now()
      };
      await this.events.set(event.id, event);
      return event;
    });
  }

  async #ledger(entry) {
    const transaction = { id: newId('ATL'), createdAt: Date.now(), ...entry };
    await this.ledger.set(transaction.id, transaction);
    return transaction;
  }

  async reviewEvent(eventId, approve, reviewerId) {
    const id = String(eventId || '').trim().toUpperCase();
    const initial = this.events.get(id, null);
    if (!initial) throw new Error('Event tidak ditemukan, belum ditinjau, atau sudah diproses.');
    return this.#locked('campaign:' + initial.campaignId, async () =>
      this.#locked('wallet:' + initial.affiliateUserId, async () =>
        this.#locked('event:' + id, async () => {
          const event = this.events.get(id, null);
          if (!event || event.status !== 'pending_review') throw new Error('Event tidak ditemukan, belum ditinjau, atau sudah diproses.');
          const campaign = this.getCampaign(event.campaignId);
          if (!campaign) throw new Error('Kampanye sumber event tidak ditemukan.');
          if (approve) {
            if (campaign.status === 'stopped') throw new Error('Kampanye dihentikan; event tidak dapat dikreditkan tanpa audit owner.');
            const amount = money(event.type === 'click' ? campaign.rewardValue : event.rewardAmount);
            if (campaign.model !== 'CPC' && event.type === 'click') throw new Error('Klik kampanye non-CPC tidak menghasilkan komisi.');
            if (campaign.model === 'CPC' && event.type !== 'click') throw new Error('Model CPC hanya dapat membayar event klik.');
            if (campaign.fundedAmount - campaign.spentAmount < amount) throw new Error('Dana kampanye tidak cukup untuk mengkredit reward ini.');
            const wallet = this.getWallet(event.affiliateUserId);
            wallet.availableBalance = money(wallet.availableBalance) + amount;
            wallet.totalEarned = money(wallet.totalEarned) + amount;
            wallet.updatedAt = Date.now();
            await this.wallets.set(event.affiliateUserId, wallet);
            campaign.spentAmount = money(campaign.spentAmount) + amount;
            campaign.approvedEvents = Math.max(0, Number(campaign.approvedEvents) || 0) + 1;
            campaign.updatedAt = Date.now();
            await this.campaigns.set(campaign.id, campaign);
            await this.#ledger({
              userId: event.affiliateUserId,
              type: event.type === 'click' ? 'CPC_REWARD' : 'CONVERSION_REWARD',
              amount, direction: 'credit', campaignId: campaign.id, eventId: event.id,
              description: 'Reward kampanye ' + campaign.title + ' disetujui owner.'
            });
            event.status = 'approved';
            event.approvedAmount = amount;
          } else {
            event.status = 'rejected';
            event.approvedAmount = 0;
          }
          event.reviewedAt = Date.now();
          event.reviewerId = String(reviewerId);
          await this.events.set(event.id, event);
          return event;
        })
      )
    );
  }

  getWallet(userId) {
    return this.wallets.get(String(userId), {
      affiliateUserId: String(userId), availableBalance: 0, reservedBalance: 0,
      totalEarned: 0, totalWithdrawn: 0
    });
  }

  campaignReport(campaignId) {
    const campaign = this.getCampaign(campaignId);
    if (!campaign) return null;
    const events = this.events.values().filter(item => item.campaignId === campaign.id);
    return {
      campaign,
      remainingFunds: Math.max(0, money(campaign.fundedAmount) - money(campaign.spentAmount)),
      pendingEvents: events.filter(item => item.status === 'pending_review').length,
      approvedEvents: events.filter(item => item.status === 'approved').length,
      rejectedEvents: events.filter(item => item.status === 'rejected').length,
      approvedReward: events
        .filter(item => item.status === 'approved')
        .reduce((total, item) => total + money(item.approvedAmount), 0),
      clicks: Math.max(0, Number(campaign.clickCount) || 0),
      uniqueClicks: Math.max(0, Number(campaign.uniqueClickCount) || 0)
    };
  }

  stats(userId) {
    const links = this.links.values().filter(item => item.affiliateUserId === String(userId));
    const events = this.events.values().filter(item => item.affiliateUserId === String(userId));
    return {
      links: links.length,
      clicks: links.reduce((sum, item) => sum + (Number(item.clickCount) || 0), 0),
      uniqueClicks: links.reduce((sum, item) => sum + (Number(item.uniqueClickCount) || 0), 0),
      pendingEvents: events.filter(item => item.status === 'pending_review').length,
      approvedEvents: events.filter(item => item.status === 'approved').length,
      rejectedEvents: events.filter(item => item.status === 'rejected').length
    };
  }

  history(userId, limit = 20) {
    return this.ledger.values()
      .filter(item => item.userId === String(userId))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, Math.max(1, Math.min(100, Number(limit) || 20)));
  }

  pendingEvents() {
    return this.events.values()
      .filter(item => item.status === 'pending_review')
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, 100);
  }

  async requestWithdrawal(userId, amountValue, method, accountNumber, accountName) {
    const id = String(userId);
    return this.#locked('wallet:' + id, async () => {
      const amount = Number(amountValue);
      if (!Number.isSafeInteger(amount) || amount < 1) throw new Error('Nominal withdrawal harus bilangan bulat positif.');
      const rail = String(method || '').trim().toUpperCase();
      if (!['DANA', 'OVO', 'GOPAY', 'BANK'].includes(rail)) throw new Error('Metode withdrawal harus DANA, OVO, GOPAY, atau BANK.');
      const number = String(accountNumber || '').trim();
      const holder = String(accountName || '').trim();
      if (!/^[0-9+ -]{6,32}$/.test(number)) throw new Error('Nomor akun/rekening withdrawal tidak valid.');
      if (holder.length < 2 || holder.length > 80) throw new Error('Nama pemilik rekening tidak valid.');
      const wallet = this.getWallet(id);
      if (money(wallet.availableBalance) < amount) throw new Error('Saldo tersedia tidak mencukupi. Saldo: Rp' + money(wallet.availableBalance).toLocaleString('id-ID'));
      wallet.availableBalance -= amount;
      wallet.reservedBalance = money(wallet.reservedBalance) + amount;
      wallet.updatedAt = Date.now();
      await this.wallets.set(id, wallet);
      const request = {
        id: newId('WDR'), affiliateUserId: id, amount, method: rail,
        accountNumber: number, accountName: holder, status: 'pending',
        createdAt: Date.now(), updatedAt: Date.now()
      };
      await this.withdrawals.set(request.id, request);
      await this.#ledger({
        userId: id, type: 'WITHDRAWAL_RESERVED', amount,
        direction: 'debit', withdrawalId: request.id,
        description: 'Saldo dicadangkan untuk permintaan withdrawal.'
      });
      return request;
    });
  }

  getWithdrawal(requestId) {
    const id = String(requestId || '').trim().toUpperCase();
    return id ? this.withdrawals.get(id, null) : null;
  }

  pendingWithdrawals() {
    return this.withdrawals.values()
      .filter(item => item.status === 'pending')
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, 100);
  }

  async reviewWithdrawal(requestId, approve, ownerId) {
    const id = String(requestId || '').trim().toUpperCase();
    const initial = this.withdrawals.get(id, null);
    if (!initial) throw new Error('Permintaan withdrawal tidak ditemukan atau sudah diproses.');
    return this.#locked('wallet:' + initial.affiliateUserId, async () =>
      this.#locked('withdrawal:' + id, async () => {
        const request = this.withdrawals.get(id, null);
        if (!request || request.status !== 'pending') throw new Error('Permintaan withdrawal tidak ditemukan atau sudah diproses.');
        const wallet = this.getWallet(request.affiliateUserId);
        wallet.reservedBalance = Math.max(0, money(wallet.reservedBalance) - request.amount);
        if (approve) {
          wallet.totalWithdrawn = money(wallet.totalWithdrawn) + request.amount;
          request.status = 'paid';
          request.paidAt = Date.now();
          await this.#ledger({
            userId: request.affiliateUserId, type: 'WITHDRAWAL_PAID',
            amount: request.amount, direction: 'debit', withdrawalId: request.id,
            description: 'Owner mencatat transfer withdrawal telah dilakukan.'
          });
        } else {
          wallet.availableBalance = money(wallet.availableBalance) + request.amount;
          request.status = 'rejected';
          await this.#ledger({
            userId: request.affiliateUserId, type: 'WITHDRAWAL_REFUND',
            amount: request.amount, direction: 'credit', withdrawalId: request.id,
            description: 'Withdrawal ditolak; saldo dikembalikan.'
          });
        }
        request.reviewerId = String(ownerId);
        request.reviewedAt = Date.now();
        request.updatedAt = Date.now();
        wallet.updatedAt = Date.now();
        await this.wallets.set(request.affiliateUserId, wallet);
        await this.withdrawals.set(request.id, request);
        return request;
      })
    );
  }
}
