// Generic resilience primitives (no AI specifics): a global concurrency limiter with a bounded queue,
// a circuit breaker, and retry with exponential backoff + jitter. Used by ai.js for every model call.

export class BusyError extends Error {
  constructor(message) {
    super(message);
    this.name = "BusyError";
  }
}

/** At most `max` tasks run at once; up to `queueMax` wait (FIFO); beyond that run() rejects with BusyError. */
export class Limiter {
  constructor({ max, queueMax }) {
    this.max = max;
    this.queueMax = queueMax;
    this.active = 0;
    this.queue = [];
    this.maxQueuedSeen = 0;
  }

  async run(fn) {
    if (this.active >= this.max) {
      if (this.queue.length >= this.queueMax) {
        throw new BusyError(`AI queue is full (${this.queue.length} requests waiting). Please try again shortly.`);
      }
      await new Promise((resolve) => {
        this.queue.push(resolve);
        this.maxQueuedSeen = Math.max(this.maxQueuedSeen, this.queue.length);
      });
      // the slot was handed over by the finishing task; `active` was not decremented
    } else {
      this.active++;
    }
    try {
      return await fn();
    } finally {
      const next = this.queue.shift();
      if (next) next(); // hand the slot directly to the next waiter
      else this.active--;
    }
  }

  stats() {
    return { active: this.active, queued: this.queue.length, max: this.max, queueMax: this.queueMax, maxQueuedSeen: this.maxQueuedSeen };
  }
}

/**
 * closed: calls pass; `threshold` consecutive failures -> open.
 * open: calls fail fast until `cooldownMs` passes -> half_open.
 * half_open: ONE trial call passes; success -> closed, failure -> open again.
 */
export class CircuitBreaker {
  constructor({ threshold, cooldownMs, now = Date.now }) {
    this.threshold = threshold;
    this.cooldownMs = cooldownMs;
    this.now = now;
    this.state = "closed";
    this.failures = 0;
    this.openedAt = 0;
    this.trialInFlight = false;
  }

  /** Returns true if a call may proceed. Must be followed by settle(). */
  tryPass() {
    if (this.state === "open") {
      if (this.now() - this.openedAt < this.cooldownMs) return false;
      this.state = "half_open";
    }
    if (this.state === "half_open") {
      if (this.trialInFlight) return false;
      this.trialInFlight = true;
    }
    return true;
  }

  /** outcome: "success" | "failure" (endpoint problem) | "neutral" (e.g. queue full, bad request) */
  settle(outcome) {
    const wasTrial = this.state === "half_open";
    this.trialInFlight = false;
    if (outcome === "success") {
      this.state = "closed";
      this.failures = 0;
    } else if (outcome === "failure") {
      this.failures++;
      if (wasTrial || this.failures >= this.threshold) {
        this.state = "open";
        this.openedAt = this.now();
      }
    }
  }

  retryInMs() {
    return this.state === "open" ? Math.max(0, this.cooldownMs - (this.now() - this.openedAt)) : 0;
  }

  stats() {
    return { state: this.state, consecutiveFailures: this.failures, retryInMs: this.retryInMs() };
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Delay before retry `attempt` (0-based): base * 3^attempt, capped, with 50-100% jitter; server hint wins. */
export function backoffDelay(attempt, { baseMs, maxMs, retryAfterMs, random = Math.random }) {
  if (retryAfterMs > 0) return Math.min(retryAfterMs, maxMs);
  const exp = Math.min(maxMs, baseMs * 3 ** attempt);
  return Math.round(exp * (0.5 + random() * 0.5));
}

/** Retry fn while err.retriable is true, up to `retries` extra attempts. */
export async function withRetry(fn, { retries, baseMs, maxMs, onRetry = () => {}, sleepFn = sleep }) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (e) {
      if (!e?.retriable || attempt >= retries) throw e;
      const delay = backoffDelay(attempt, { baseMs, maxMs, retryAfterMs: e.retryAfterMs });
      onRetry(e, attempt + 1, delay);
      await sleepFn(delay);
    }
  }
}

/** Parse an HTTP Retry-After header (seconds or HTTP date) to ms. */
export function parseRetryAfter(value, now = Date.now()) {
  if (!value) return 0;
  const secs = Number(value);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - now) : 0;
}
