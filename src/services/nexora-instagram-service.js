const ACTIONS = Object.freeze({
  status: 'status',
  doctor: 'doctor',
  'auth status --local': 'auth.status',
  'permission status': 'permission.status',
  'permission enable': 'permission.enable',
  'permission disable': 'permission.disable',
  'queue --status': 'queue.status',
  'autopilot --status': 'autopilot.status',
  'autopilot --dry-run --once': 'autopilot.dry-run-once',
  'autopilot --once': 'autopilot.live-once'
});
const JOB_ID = /^[0-9a-f-]{36}$/i;
const MAX_OUTPUT = 12 * 1024;

function clean(value, max = MAX_OUTPUT) {
  return String(value || '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').slice(-max);
}
function endpointUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  let url;
  try { url = new URL(raw); } catch { throw new Error('NEXORA remote API URL must be a valid HTTPS URL.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error('NEXORA remote API must use HTTPS. HTTP is allowed only for loopback development.');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('NEXORA remote API URL must not contain credentials, query strings, or fragments.');
  }
  return url.toString().replace(/\/+$/, '');
}

export function normalizeNexoraCommandArgs(args = []) {
  if (!Array.isArray(args) || !args.length) throw new TypeError('NEXORA command must be a non-empty array.');
  const values = args.map(String);
  if (values.some(value => value.length > 2048 || /[\u0000-\u001f\u007f]/.test(value))) {
    throw new Error('NEXORA argument contains forbidden characters or is too long.');
  }
  const action = ACTIONS[values.join(' ')];
  if (!action) throw new Error('NEXORA command not allowed by remote integration.');
  return action;
}

export function isNexoraIntegrationEnabled(config = {}, env = process.env) {
  const endpoint = config.nexoraInstagram?.endpoint || env.NEXORA_INSTAGRAM_API_URL || '';
  const token = String(env.NEXORA_INSTAGRAM_API_TOKEN || '').trim();
  return config.nexoraInstagram?.enabled === true && Boolean(String(endpoint).trim())
    && Buffer.byteLength(token) >= 32;
}

function parseJson(value) {
  try { return JSON.parse(String(value || '')); } catch { return null; }
}
function renderResult(result) {
  return clean([result?.stdout, result?.stderr].filter(Boolean).join('\n').trim()
    || (result?.ok ? '[OK]' : result?.error || '[No output]'));
}

export class NexoraInstagramService {
  constructor({ config, logger, env = process.env, fetchImpl = globalThis.fetch, pollIntervalMs = 1000 }) {
    this.config = config;
    this.logger = logger;
    this.env = env;
    this.fetchImpl = fetchImpl;
    this.pollIntervalMs = pollIntervalMs;
    this.activeRequest = false;
    this.autopilotTimer = null;
    this.autopilotState = {
      enabled: false, mode: 'stopped', startedAt: null, lastRunAt: null,
      lastExitCode: null, lastError: null, lastJobId: null
    };
  }

  get configuredEndpoint() {
    return String(this.config.nexoraInstagram?.endpoint || this.env.NEXORA_INSTAGRAM_API_URL || '').trim();
  }
  getConnection() {
    if (this.config.nexoraInstagram?.enabled !== true) {
      throw new Error('NEXORA remote integration is disabled. Set nexoraInstagram.enabled=true in private config.local.js.');
    }
    const endpoint = endpointUrl(this.configuredEndpoint);
    if (!endpoint) throw new Error('NEXORA remote API URL is not configured. Set NEXORA_INSTAGRAM_API_URL on the Ocarliz server.');
    const token = String(this.env.NEXORA_INSTAGRAM_API_TOKEN || '').trim();
    if (Buffer.byteLength(token) < 32) {
      throw new Error('NEXORA remote API token is missing or too short. Set NEXORA_INSTAGRAM_API_TOKEN on the Ocarliz server.');
    }
    if (typeof this.fetchImpl !== 'function') throw new Error('Node.js fetch() is unavailable. Use Node.js 22 or newer.');
    return { endpoint, token };
  }

  async requestJson(url, { token, method = 'GET', body, timeoutMs = 10_000 }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();
    try {
      const response = await this.fetchImpl(url, {
        method,
        headers: {
          authorization: 'Bearer ' + token,
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' })
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: controller.signal,
        redirect: 'error'
      });
      let payload;
      try { payload = await response.json(); }
      catch { throw new Error('NEXORA remote API returned a non-JSON response.'); }
      if (!response.ok) {
        throw new Error('NEXORA remote API HTTP ' + response.status + ': ' + clean(payload?.error || response.statusText, 500));
      }
      return payload;
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw new Error('NEXORA remote API request timed out. Check the tunnel and remote device before retrying.');
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async run(rawArgs, { timeoutMs = 90_000 } = {}) {
    const action = normalizeNexoraCommandArgs(rawArgs);
    const { endpoint, token } = this.getConnection();
    if (this.activeRequest) throw new Error('Another NEXORA remote operation is still active. Wait for it to finish.');
    this.activeRequest = true;
    try {
      const base = endpoint + '/';
      const created = await this.requestJson(new URL('v1/commands', base), {
        token, method: 'POST', body: { action }
      });
      const id = String(created?.id || '');
      if (!JOB_ID.test(id)) throw new Error('NEXORA remote API did not return a valid job ID.');

      const deadline = Date.now() + timeoutMs;
      let failures = 0;
      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, this.pollIntervalMs));
        let snapshot;
        try {
          snapshot = await this.requestJson(new URL('v1/commands/' + id, base), { token });
          failures = 0;
        } catch (error) {
          failures += 1;
          if (failures >= 5) {
            throw new Error('Lost contact while checking NEXORA job ' + id +
              '. Do not resubmit a live action before checking its status on the NEXORA device. ' + error.message);
          }
          continue;
        }

        if (snapshot?.state === 'completed' || snapshot?.state === 'failed') {
          const result = snapshot.result || {};
          return {
            ok: result.ok === true && snapshot.state === 'completed',
            code: Number.isInteger(result.code) ? result.code : 1,
            timedOut: result.timedOut === true,
            stdout: clean(result.stdout),
            stderr: clean(result.stderr),
            error: result.error ? clean(result.error, 1200) : null,
            jobId: id,
            remoteState: snapshot.state
          };
        }
        if (snapshot?.state !== 'running') throw new Error('NEXORA returned an unknown job state. Job ID: ' + id);
      }

      return {
        ok: false, code: null, timedOut: true, stdout: '', stderr: '',
        error: 'Remote job is still running. Check job ' + id +
          ' on the NEXORA device before submitting another live action.',
        jobId: id, remoteState: 'running'
      };
    } finally {
      this.activeRequest = false;
    }
  }

  async status() {
    let connection;
    try { connection = this.getConnection(); }
    catch (error) {
      return {
        enabled: false, ready: false, endpoint: this.configuredEndpoint || '(not configured)',
        error: error.message, auth: 'N/A', permission: 'N/A', queue: 'N/A',
        autopilot: this.autopilotState
      };
    }
    try {
      const result = await this.run(['status'], { timeoutMs: 120_000 });
      if (!result.ok) throw new Error(result.error || result.stderr || 'Remote status request failed.');
      const details = parseJson(result.stdout);
      if (!details || typeof details !== 'object') throw new Error('NEXORA returned an unreadable status payload.');
      const autopilotText = details.autopilot?.stdout || '';
      return {
        enabled: true, ready: true, endpoint: connection.endpoint,
        auth: renderResult(details.auth),
        permission: renderResult(details.permission),
        queue: renderResult(details.queue),
        autopilot: parseJson(autopilotText) || (autopilotText ? { remoteOutput: clean(autopilotText, 2000) } : this.autopilotState)
      };
    } catch (error) {
      return {
        enabled: true, ready: false, endpoint: connection.endpoint, error: clean(error.message, 800),
        auth: 'N/A', permission: 'N/A', queue: 'N/A', autopilot: this.autopilotState
      };
    }
  }

  doctor() { return this.run(['doctor'], { timeoutMs: 90_000 }); }
  loginInstructions() {
    return {
      endpoint: this.configuredEndpoint || '(not configured)',
      command: 'cd ~/nexora-instagram-cli && npm run auth:python',
      note: 'Jalankan di perangkat terpisah yang menjalankan NEXORA. Selesaikan login dan challenge Instagram di terminal perangkat tersebut. Jangan kirim password atau kode verifikasi melalui WhatsApp.'
    };
  }
  permission(action = 'status') { return this.run(['permission', String(action).toLowerCase()]); }
  queue() { return this.run(['queue', '--status']); }

  async once({ dryRun = true } = {}) {
    this.autopilotState = { ...this.autopilotState, mode: 'dry-run-once', startedAt: Date.now(), lastError: null };
    const result = await this.run(
      dryRun ? ['autopilot', '--dry-run', '--once'] : ['autopilot', '--once'],
      { timeoutMs: 16 * 60 * 1000 }
    );
    this.recordAutopilotResult(result);
    return result;
  }

  async publishOnce() {
    if (this.autopilotState.enabled) throw new Error('NEXORA Autopilot dry-run loop is active. Stop it before a live one-shot run.');
    this.autopilotState = { ...this.autopilotState, mode: 'live-once', startedAt: Date.now(), lastError: null };
    const result = await this.run(['autopilot', '--once'], { timeoutMs: 16 * 60 * 1000 });
    this.recordAutopilotResult(result);
    return result;
  }

  recordAutopilotResult(result) {
    this.autopilotState.lastRunAt = Date.now();
    this.autopilotState.lastExitCode = result.code;
    this.autopilotState.lastJobId = result.jobId || null;
    this.autopilotState.lastError = result.ok ? null : clean(result.error || result.stderr || result.stdout || 'Remote Autopilot failed.', 1200);
  }

  async startAutopilot({ intervalMs = 15 * 60 * 1000 } = {}) {
    if (this.autopilotState.enabled) throw new Error('NEXORA Autopilot is already running.');
    if (!Number.isInteger(intervalMs) || intervalMs < 5 * 60 * 1000 || intervalMs > 24 * 60 * 60 * 1000) {
      throw new Error('Autopilot interval must be between 5 minutes and 24 hours.');
    }
    this.getConnection();
    this.autopilotState = { ...this.autopilotState, enabled: true, mode: 'dry-run-loop', startedAt: Date.now(), lastError: null };
    const tick = async () => {
      if (!this.autopilotState.enabled) return;
      try { await this.once({ dryRun: true }); }
      catch (error) {
        this.autopilotState.lastError = clean(error.message, 1200);
        this.logger.warn({ err: error }, 'NEXORA remote dry-run Autopilot cycle failed');
      }
      if (this.autopilotState.enabled) {
        this.autopilotTimer = setTimeout(tick, intervalMs);
        this.autopilotTimer.unref?.();
      }
    };
    void tick();
    return this.autopilotState;
  }

  stopAutopilot() {
    if (this.autopilotTimer) clearTimeout(this.autopilotTimer);
    this.autopilotTimer = null;
    this.autopilotState = { ...this.autopilotState, enabled: false, mode: 'stopped' };
    return this.autopilotState;
  }
  close() { this.stopAutopilot(); }
}
