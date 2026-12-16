import { safeText } from '../utils/text.js';

export class AIService {
  constructor(config, databases, logger) { this.config = config; this.databases = databases; this.logger = logger; }

  async chat(userId, userName, message) {
    if (this.config.ai.provider === 'disabled') return 'AI sedang dinonaktifkan oleh administrator.';
    const historyDb = this.databases.get('ai-history');
    const history = historyDb.get(userId, []);
    const messages = [
      { role: 'system', content: `Anda adalah Ocarliz, asisten percakapan pada Ocarliz BOT. Jawab dalam bahasa yang digunakan pengguna, jelas, ringkas, sopan, dan tidak mengaku sebagai ChatGPT/OpenAI. Jangan mengklaim memiliki akses internet jika tidak tersedia. Nama pengguna: ${safeText(userName, 80)}.` },
      ...history.slice(-this.config.ai.maxHistory),
      { role: 'user', content: safeText(message, 5000) }
    ];
    const response = await fetch(`${this.config.ai.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: this.config.ai.model, messages, stream: false, options: { temperature: 0.7, num_ctx: 4096 } }),
      signal: AbortSignal.timeout(this.config.ai.timeoutMs)
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Ollama error ${response.status}: ${detail.slice(0, 250)}`);
    }
    const result = await response.json();
    const answer = safeText(result.message?.content || 'Saya belum dapat menyusun jawaban.', 3500);
    const next = [...history, { role: 'user', content: safeText(message, 5000) }, { role: 'assistant', content: answer }].slice(-this.config.ai.maxHistory * 2);
    await historyDb.set(userId, next);
    return answer;
  }

  async health() {
    if (this.config.ai.provider === 'disabled') return { available: false, provider: 'disabled' };
    try {
      const response = await fetch(`${this.config.ai.baseUrl}/api/tags`, { signal: AbortSignal.timeout(2500) });
      if (!response.ok) return { available: false, provider: 'ollama', status: response.status };
      const data = await response.json();
      return { available: true, provider: 'ollama', model: this.config.ai.model, models: (data.models || []).map(item => item.name).slice(0, 8) };
    } catch (error) {
      return { available: false, provider: 'ollama', error: error.message };
    }
  }
}
