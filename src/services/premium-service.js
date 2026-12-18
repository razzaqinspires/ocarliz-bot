import { randomBytes } from 'node:crypto';

const DEFAULT_SETTINGS = Object.freeze({
  dailyRate: 1000,
  serviceFeePercent: 0.5,
  discounts: [
    { minDays: 1, percent: 0 },
    { minDays: 30, percent: 5 },
    { minDays: 90, percent: 12 },
    { minDays: 180, percent: 20 },
    { minDays: 365, percent: 30 }
  ],
  methods: []
});

function money(value) {
  return 'Rp' + Math.max(0, Math.round(value)).toLocaleString('id-ID');
}
function makeId() {
  return randomBytes(5).toString('hex').toUpperCase();
}
function cleanMethod(value) {
  return String(value || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
}

export class PremiumService {
  constructor(databases, logger) {
    this.databases = databases;
    this.logger = logger;
    this.orders = databases.get('premium-orders');
    this.payments = databases.get('payment-config');
  }

  settings() {
    return { ...DEFAULT_SETTINGS, ...(this.payments.get('settings', {}) || {}) };
  }

  async updateSettings(patch) {
    const next = { ...this.settings(), ...patch, updatedAt: Date.now() };
    await this.payments.set('settings', next);
    return next;
  }

  async addMethod(method) {
    const settings = this.settings();
    const code = cleanMethod(method.code);
    if (!['DANA', 'OVO', 'GOPAY', 'SHOPEEPAY', 'BANK'].includes(code)) throw new Error('Metode harus DANA, OVO, GOPAY, SHOPEEPAY, atau BANK.');
    const methods = settings.methods.filter(item => item.code !== code);
    methods.push({ ...method, code, enabled: true, updatedAt: Date.now() });
    await this.updateSettings({ methods });
    return methods;
  }

  async removeMethod(code) {
    const settings = this.settings();
    const methods = settings.methods.filter(item => item.code !== cleanMethod(code));
    await this.updateSettings({ methods });
    return methods;
  }

  quote(days) {
    const duration = Number(days);
    if (!Number.isInteger(duration) || duration < 1 || duration > 3650) throw new Error('Durasi premium harus 1 sampai 3.650 hari.');
    const settings = this.settings();
    const tier = [...settings.discounts].filter(item => duration >= item.minDays).sort((a, b) => b.minDays - a.minDays)[0] || { percent: 0 };
    const subtotal = Math.round(settings.dailyRate * duration);
    const discount = Math.round(subtotal * Math.max(0, Math.min(90, tier.percent)) / 100);
    const discounted = subtotal - discount;
    const fee = Math.round(discounted * Math.max(0, Math.min(10, settings.serviceFeePercent)) / 100);
    return {
      days: duration, dailyRate: settings.dailyRate, subtotal, discountPercent: tier.percent,
      discount, feePercent: settings.serviceFeePercent, fee, total: discounted + fee,
      formatted: money(discounted + fee)
    };
  }

  getStatus(userId) {
    const user = this.databases.get('users').get(userId, {});
    const expiresAt = Number(user.premiumUntil || 0);
    const active = expiresAt > Date.now();
    const remaining = active ? expiresAt - Date.now() : 0;
    const days = Math.floor(remaining / 86400000);
    const hours = Math.floor((remaining % 86400000) / 3600000);
    const minutes = Math.floor((remaining % 3600000) / 60000);
    return {
      active, expiresAt: active ? expiresAt : 0, remainingMs: remaining,
      remainingLabel: active ? [days ? days + ' hari' : '', hours ? hours + ' jam' : '', minutes + ' menit'].filter(Boolean).join(' ') : 'Tidak aktif'
    };
  }

  async createOrder(userId, userName, days) {
    const quote = this.quote(days);
    const settings = this.settings();
    const methods = settings.methods.filter(item => item.enabled !== false);
    if (!methods.length) throw new Error('Pembayaran belum dikonfigurasi. Silakan hubungi owner.');
    const id = makeId();
    const order = {
      id, userId, userName: String(userName || 'Pengguna').slice(0, 80),
      days: quote.days, quote, status: 'awaiting_payment',
      createdAt: Date.now(), expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      paymentMethod: null, paymentReference: null, reviewedAt: null, reviewerId: null
    };
    await this.orders.set(id, order);
    return { order, methods };
  }

  getOrder(id) {
    return this.orders.get(String(id || '').toUpperCase(), null);
  }

  async chooseMethod(id, userId, code) {
    const order = this.getOrder(id);
    if (!order || order.userId !== userId) throw new Error('Invoice tidak ditemukan untuk akun Anda.');
    if (!['awaiting_payment', 'payment_submitted'].includes(order.status)) throw new Error('Invoice tidak lagi menerima pembayaran.');
    const method = this.settings().methods.find(item => item.code === cleanMethod(code) && item.enabled !== false);
    if (!method) throw new Error('Metode pembayaran tidak tersedia. Periksa .premium untuk daftar terbaru.');
    order.paymentMethod = method.code;
    order.status = 'awaiting_payment';
    order.updatedAt = Date.now();
    await this.orders.set(order.id, order);
    return { order, method };
  }

  async submitReference(id, userId, reference) {
    const order = this.getOrder(id);
    if (!order || order.userId !== userId) throw new Error('Invoice tidak ditemukan untuk akun Anda.');
    if (order.status !== 'awaiting_payment' || !order.paymentMethod) throw new Error('Pilih metode pembayaran terlebih dahulu atau invoice sudah diproses.');
    if (order.expiresAt <= Date.now()) throw new Error('Invoice kedaluwarsa. Buat pesanan baru melalui .premium.');
    const ref = String(reference || '').trim().slice(0, 120);
    if (ref.length < 4) throw new Error('Nomor referensi atau catatan transfer minimal 4 karakter.');
    order.paymentReference = ref;
    order.status = 'payment_submitted';
    order.submittedAt = Date.now();
    await this.orders.set(order.id, order);
    return order;
  }

  async reviewOrder(id, ownerId, approve) {
    const order = this.getOrder(id);
    if (!order) throw new Error('Invoice tidak ditemukan.');
    if (order.status !== 'payment_submitted') throw new Error('Invoice belum dikirim untuk verifikasi atau sudah diproses.');
    order.reviewedAt = Date.now();
    order.reviewerId = ownerId;
    order.status = approve ? 'approved' : 'rejected';
    if (approve) {
      const users = this.databases.get('users');
      const user = users.get(order.userId, { id: order.userId, name: order.userName });
      const startAt = Math.max(Date.now(), Number(user.premiumUntil || 0));
      user.premiumUntil = startAt + order.days * 86400000;
      user.premiumUpdatedAt = Date.now();
      user.premiumLastOrderId = order.id;
      await users.set(order.userId, user);
      order.premiumUntil = user.premiumUntil;
    }
    await this.orders.set(order.id, order);
    return order;
  }

  listPending() {
    return this.orders.values().filter(order => ['awaiting_payment', 'payment_submitted'].includes(order.status))
      .sort((a, b) => a.createdAt - b.createdAt).slice(0, 30);
  }

  static money(value) { return money(value); }
}
