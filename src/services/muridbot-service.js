import { randomBytes } from 'node:crypto';

export const MURIDBOT_REGISTRATION_PRICE = 40_000;
export const MURIDBOT_REFERRAL_COMMISSION = 10_000;
export const MURIDBOT_PROGRAM_SHARE = 30_000;
export const MURIDBOT_INVOICE_TTL_MS = 24 * 60 * 60 * 1000;

function normalizeCode(value) {
  return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
}

function invoiceId() {
  return randomBytes(5).toString('hex').toUpperCase();
}

export class MuridBotReferralService {
  constructor(databases, logger) {
    this.registrations = databases.get('muridbot-registrations');
    this.referrals = databases.get('referral-members');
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

  getReferral(userId) {
    return this.referrals.get('user:' + String(userId), null);
  }

  getReferralByCode(value) {
    const code = normalizeCode(value);
    if (!code) return null;
    const userId = this.referrals.get('code:' + code, null);
    if (!userId) return null;
    const member = this.getReferral(userId);
    return member?.status === 'active' ? member : null;
  }

  async registerReferral(userId, userName) {
    const id = String(userId);
    return this.#locked('referral:' + id, async () => {
      const existing = this.getReferral(id);
      if (existing) return { member: existing, created: false };

      let code;
      do {
        code = 'MB-' + randomBytes(4).toString('hex').toUpperCase();
      } while (this.referrals.has('code:' + code));

      const member = {
        userId: id,
        name: String(userName || 'Murid Bot Referral').slice(0, 80),
        code,
        status: 'active',
        registeredAt: Date.now(),
        qualifiedReferrals: 0,
        commissionEarned: 0,
        commissionPaid: 0,
        creditedRegistrationIds: [],
        payoutHistory: []
      };
      await this.referrals.set('user:' + id, member);
      await this.referrals.set('code:' + code, id);
      return { member, created: true };
    });
  }

  async createOrder(userId, userName, referralCode = '') {
    const id = String(userId);
    return this.#locked('registration:' + id, async () => {
      const code = normalizeCode(referralCode);
      let referrer = null;
      if (code) {
        referrer = this.getReferralByCode(code);
        if (!referrer) throw new Error('Kode referral tidak ditemukan atau belum terdaftar. Minta kode yang valid atau jalankan .referral daftar untuk menjadi referral.');
        if (referrer.userId === id) throw new Error('Kode referral milik sendiri tidak dapat digunakan untuk pendaftaran.');
      }

      const activeId = this.registrations.get('user:' + id, null);
      const existing = activeId ? this.registrations.get('order:' + activeId, null) : null;
      if (existing?.status === 'approved') {
        throw new Error('Akun ini sudah terdaftar di program Murid Bot. Hubungi pengelola jika membutuhkan pemeriksaan data.');
      }
      if (existing && (existing.status === 'payment_submitted' || (existing.status === 'awaiting_payment' && existing.expiresAt > Date.now()))) {
        if (code) {
          if (existing.referralCode && existing.referralCode !== code) {
            throw new Error('Invoice aktif sudah memakai kode referral lain.');
          }
          if (!existing.referralCode) {
            if (existing.status !== 'awaiting_payment') throw new Error('Kode referral harus dicantumkan sebelum referensi pembayaran dikirim.');
            existing.referralCode = code;
            existing.referralUserId = referrer.userId;
            existing.updatedAt = Date.now();
            await this.registrations.set('order:' + existing.id, existing);
          }
        }
        return { order: existing, created: false };
      }

      const now = Date.now();
      const idValue = invoiceId();
      const order = {
        id: idValue,
        userId: id,
        userName: String(userName || 'Pengguna').slice(0, 80),
        amount: MURIDBOT_REGISTRATION_PRICE,
        currency: 'IDR',
        status: 'awaiting_payment',
        referralCode: code || null,
        referralUserId: referrer?.userId || null,
        paymentMethod: null,
        paymentReference: null,
        createdAt: now,
        updatedAt: now,
        expiresAt: now + MURIDBOT_INVOICE_TTL_MS,
        reviewedAt: null,
        reviewerId: null
      };
      await this.registrations.set('order:' + idValue, order);
      await this.registrations.set('user:' + id, idValue);
      return { order, created: true };
    });
  }

  getOrder(value) {
    const id = String(value || '').trim().toUpperCase();
    return id ? this.registrations.get('order:' + id, null) : null;
  }

  getLatestOrder(userId) {
    const id = this.registrations.get('user:' + String(userId), null);
    return id ? this.getOrder(id) : null;
  }

  async attachReferral(orderId, userId, referralCode) {
    return this.#locked('order:' + String(orderId).toUpperCase(), async () => {
      const order = this.getOrder(orderId);
      if (!order || order.userId !== String(userId)) throw new Error('Invoice tidak ditemukan untuk akun Anda.');
      if (order.status !== 'awaiting_payment' || order.expiresAt <= Date.now()) {
        throw new Error('Kode referral hanya dapat ditambahkan pada invoice yang masih menunggu pembayaran.');
      }
      if (order.referralCode) throw new Error('Invoice ini sudah memiliki kode referral dan tidak dapat diganti.');
      const member = this.getReferralByCode(referralCode);
      if (!member) throw new Error('Kode referral tidak ditemukan atau belum terdaftar.');
      if (member.userId === String(userId)) throw new Error('Kode referral milik sendiri tidak dapat digunakan.');
      order.referralCode = member.code;
      order.referralUserId = member.userId;
      order.updatedAt = Date.now();
      await this.registrations.set('order:' + order.id, order);
      return order;
    });
  }

  async chooseMethod(orderId, userId, code, methods) {
    return this.#locked('order:' + String(orderId).toUpperCase(), async () => {
      const order = this.getOrder(orderId);
      if (!order || order.userId !== String(userId)) throw new Error('Invoice tidak ditemukan untuk akun Anda.');
      if (order.status !== 'awaiting_payment') throw new Error('Invoice tidak lagi menerima pembayaran.');
      if (order.expiresAt <= Date.now()) throw new Error('Invoice kedaluwarsa. Buat invoice baru melalui .daftarmuridbot.');
      const method = (methods || []).find(item => item.code === String(code || '').toUpperCase() && item.enabled !== false);
      if (!method) throw new Error('Metode pembayaran tidak tersedia. Periksa .daftarmuridbot untuk daftar terbaru.');
      order.paymentMethod = method.code;
      order.updatedAt = Date.now();
      await this.registrations.set('order:' + order.id, order);
      return { order, method };
    });
  }

  async submitReference(orderId, userId, reference) {
    return this.#locked('order:' + String(orderId).toUpperCase(), async () => {
      const order = this.getOrder(orderId);
      if (!order || order.userId !== String(userId)) throw new Error('Invoice tidak ditemukan untuk akun Anda.');
      if (order.status !== 'awaiting_payment' || !order.paymentMethod) throw new Error('Pilih metode pembayaran terlebih dahulu atau invoice sudah diproses.');
      if (order.expiresAt <= Date.now()) throw new Error('Invoice kedaluwarsa. Buat invoice baru melalui .daftarmuridbot.');
      const value = String(reference || '').trim().slice(0, 120);
      if (value.length < 4) throw new Error('Referensi transfer minimal 4 karakter.');
      order.paymentReference = value;
      order.status = 'payment_submitted';
      order.submittedAt = Date.now();
      order.updatedAt = Date.now();
      await this.registrations.set('order:' + order.id, order);
      return order;
    });
  }

  async reviewOrder(orderId, ownerId, approve) {
    return this.#locked('order:' + String(orderId).toUpperCase(), async () => {
      const order = this.getOrder(orderId);
      if (!order) throw new Error('Invoice pendaftaran tidak ditemukan.');
      if (order.status !== 'payment_submitted') throw new Error('Invoice belum dikirim untuk verifikasi atau sudah diproses.');

      if (approve && order.referralUserId) {
        const key = 'user:' + order.referralUserId;
        const member = this.getReferral(order.referralUserId);
        if (member) {
          await this.referrals.update(key, current => {
            if (!current) return current;
            const credited = Array.isArray(current.creditedRegistrationIds) ? current.creditedRegistrationIds : [];
            if (!credited.includes(order.id)) {
              current.qualifiedReferrals = Math.max(0, Number(current.qualifiedReferrals) || 0) + 1;
              current.commissionEarned = Math.max(0, Number(current.commissionEarned) || 0) + MURIDBOT_REFERRAL_COMMISSION;
              current.creditedRegistrationIds = [...credited, order.id].slice(-1000);
              current.updatedAt = Date.now();
            }
            return current;
          }, member);
        } else {
          this.logger?.error?.({ orderId: order.id, referralUserId: order.referralUserId }, 'Murid Bot referral record missing during commission settlement');
        }
      }

      order.status = approve ? 'approved' : 'rejected';
      order.reviewedAt = Date.now();
      order.reviewerId = String(ownerId);
      order.updatedAt = Date.now();
      await this.registrations.set('order:' + order.id, order);
      return order;
    });
  }

  pendingRegistrations() {
    return this.registrations.values()
      .filter(value => value && typeof value === 'object' && value.id && value.status === 'payment_submitted')
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, 50);
  }

  async markReferralPayout(codeValue, amountValue, ownerId) {
    const member = this.getReferralByCode(codeValue);
    if (!member) throw new Error('Kode referral tidak ditemukan atau tidak aktif.');
    const amount = Number(amountValue);
    if (!Number.isSafeInteger(amount) || amount < 1) throw new Error('Nominal pencairan harus bilangan bulat positif.');
    const key = 'user:' + member.userId;
    const updated = await this.referrals.update(key, current => {
      if (!current) throw new Error('Data referral tidak ditemukan.');
      const earned = Math.max(0, Number(current.commissionEarned) || 0);
      const paid = Math.max(0, Number(current.commissionPaid) || 0);
      const pending = Math.max(0, earned - paid);
      if (amount > pending) throw new Error('Nominal melebihi komisi yang belum dibayarkan (' + pending.toLocaleString('id-ID') + ' rupiah).');
      current.commissionPaid = paid + amount;
      current.payoutHistory = Array.isArray(current.payoutHistory) ? current.payoutHistory : [];
      current.payoutHistory.push({
        id: randomBytes(5).toString('hex').toUpperCase(),
        amount,
        ownerId: String(ownerId),
        createdAt: Date.now()
      });
      current.payoutHistory = current.payoutHistory.slice(-200);
      current.updatedAt = Date.now();
      return current;
    }, member);
    return this.referralSummary(updated.userId);
  }

  referralSummary(userId) {
    const member = this.getReferral(userId);
    if (!member) return null;
    const earned = Math.max(0, Number(member.commissionEarned) || 0);
    const paid = Math.max(0, Number(member.commissionPaid) || 0);
    return {
      member,
      qualifiedReferrals: Math.max(0, Number(member.qualifiedReferrals) || 0),
      earned,
      paid,
      pending: Math.max(0, earned - paid)
    };
  }
}
