export class CircuitBreaker {
  constructor({ failureThreshold = 2, resetTimeoutMs = 5 * 60_000 } = {}) {
    this.failureThreshold = Math.max(1, failureThreshold);
    this.resetTimeoutMs = resetTimeoutMs;
    this.states = new Map();
  }

  state(name) {
    if (!this.states.has(name)) this.states.set(name, {
      status: 'CLOSED', failures: 0, openedAt: 0, probeInFlight: false
    });
    return this.states.get(name);
  }

  canRequest(name) {
    const state = this.state(name);
    if (state.status === 'CLOSED') return true;
    if (state.status === 'OPEN') {
      if (Date.now() - state.openedAt < this.resetTimeoutMs) return false;
      state.status = 'HALF_OPEN';
    }
    if (state.status === 'HALF_OPEN') {
      if (state.probeInFlight) return false;
      state.probeInFlight = true;
      return true;
    }
    return false;
  }

  recordSuccess(name) {
    const state = this.state(name);
    state.status = 'CLOSED';
    state.failures = 0;
    state.openedAt = 0;
    state.probeInFlight = false;
  }

  recordFailure(name) {
    const state = this.state(name);
    state.failures += 1;
    state.probeInFlight = false;
    if (state.failures >= this.failureThreshold || state.status === 'HALF_OPEN') {
      state.status = 'OPEN';
      state.openedAt = Date.now();
    }
  }

  snapshot(name) {
    const { probeInFlight, ...visible } = this.state(name);
    return { ...visible };
  }
}
