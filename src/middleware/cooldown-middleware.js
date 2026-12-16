export class CooldownMiddleware {
  constructor({ databases, logger }) { this.databases = databases; this.logger = logger; this.active = new Map(); }
  async check(userId, command, policy, notify, prefix = '.') {
    const key = `${userId}:${command}`;
    const now = Date.now();
    const current = this.active.get(key);
    if (current && current.until > now) {
      if (!current.notified) {
        current.notified = true;
        await notify(`Perintah ${prefix}${command} sedang cooldown. Coba lagi dalam ${Math.ceil((current.until - now) / 1000)} detik.`);
      }
      return false;
    }
    this.active.set(key, { until: now + policy.seconds * 1000, notified: false });
    return true;
  }
}
