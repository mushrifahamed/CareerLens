import { createHash } from "node:crypto";
import { Limiter, CircuitBreaker, BusyError, withRetry, parseRetryAfter } from "./resilience.js";

// All AI traffic goes through the company-provided Ollama endpoint (gemma4:26b).
// The endpoint comes ONLY from the git-ignored .env (OLLAMA_URL); nothing internal is hardcoded. No API keys are used.
export const OLLAMA_URL = (process.env.OLLAMA_URL || "").trim().replace(/\/$/, "");
export const MODEL = process.env.OLLAMA_MODEL || "gemma4:26b";
// gemma4 is a "thinking" model. With thinking ON, long hidden reasoning can eat the token budget and
// return EMPTY content (done_reason "length") and is 3-5x slower. Default OFF; set AI_THINK=true to enable.
const THINK = String(process.env.AI_THINK || "false").toLowerCase() === "true";
const envNum = (name, def) => (Number.isFinite(Number(process.env[name])) && process.env[name] !== "" && process.env[name] !== undefined ? Number(process.env[name]) : def);

// The endpoint is SHARED with every other team, so it will be slow/overloaded at peak times.
const config = {
  timeoutMs: envNum("AI_TIMEOUT_MS", 120000), // per model call
  maxConcurrent: envNum("AI_MAX_CONCURRENT", 3), // model calls in flight across the WHOLE server
  queueMax: envNum("AI_QUEUE_MAX", 40), // waiting calls before we answer "busy" (503)
  retries: envNum("AI_RETRIES", 2), // extra attempts on 429/5xx/network errors (not on timeouts)
  backoffBaseMs: envNum("AI_BACKOFF_MS", 1000), // 1s, 3s, ... with jitter
  backoffMaxMs: envNum("AI_BACKOFF_MAX_MS", 10000),
  breakerThreshold: envNum("AI_BREAKER_THRESHOLD", 5), // consecutive endpoint failures before failing fast
  breakerCooldownMs: envNum("AI_BREAKER_COOLDOWN_MS", 20000),
};

let limiter, breaker;
const metrics = { calls: 0, ok: 0, failed: 0, retries: 0, avgLatencyMs: 0, lastError: null, lastErrorAt: null };

/** (Re)build the limiter and breaker. Used at startup and by tests. */
export function configureAI(overrides = {}) {
  Object.assign(config, overrides);
  limiter = new Limiter({ max: config.maxConcurrent, queueMax: config.queueMax });
  breaker = new CircuitBreaker({ threshold: config.breakerThreshold, cooldownMs: config.breakerCooldownMs });
  Object.assign(metrics, { calls: 0, ok: 0, failed: 0, retries: 0, avgLatencyMs: 0, lastError: null, lastErrorAt: null });
}
configureAI();

export class AIError extends Error {
  /** retriable: worth retrying the HTTP call; endpointFault: counts toward the circuit breaker. */
  constructor(message, status = 502, { retriable = false, endpointFault = false, retryAfterMs = 0 } = {}) {
    super(message);
    this.name = "AIError";
    this.status = status;
    this.retriable = retriable;
    this.endpointFault = endpointFault;
    this.retryAfterMs = retryAfterMs;
  }
}

const RETRIABLE_HTTP = new Set([429, 500, 502, 503, 504]);

/** One raw HTTP call to Ollama, with errors classified for retry/breaker decisions. */
async function rawCall(body, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODEL, stream: false, think: THINK, ...body }),
      signal: ctrl.signal,
    });
    if (!r.ok) {
      const t = await r.text().catch(() => "");
      const transient = RETRIABLE_HTTP.has(r.status);
      throw new AIError(
        transient
          ? `AI endpoint is overloaded or unavailable (HTTP ${r.status}).`
          : `AI endpoint rejected the request (HTTP ${r.status}). ${t.slice(0, 200)}`,
        transient ? 503 : 502,
        { retriable: transient, endpointFault: transient, retryAfterMs: parseRetryAfter(r.headers.get("retry-after")) },
      );
    }
    const data = await r.json();
    return data?.message?.content ?? "";
  } catch (e) {
    if (e instanceof AIError) throw e;
    if (e.name === "AbortError")
      // not retried: a retry would double an already long wait for the user
      throw new AIError(`AI model timed out after ${timeoutMs / 1000}s. The shared endpoint may be busy; try again or use shorter input.`, 504, { endpointFault: true });
    throw new AIError(`Could not reach AI endpoint (${e.cause?.code || e.message}). Check Wi-Fi / OLLAMA_URL.`, 503, { retriable: true, endpointFault: true });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Every model call goes through here: circuit breaker -> global limiter (queue) -> HTTP call,
 * retried with exponential backoff on transient endpoint errors. A slot is NOT held while backing off.
 */
async function callOllama(body, { timeoutMs = config.timeoutMs, retries = config.retries } = {}) {
  return withRetry(
    async () => {
      if (!breaker.tryPass()) {
        const secs = Math.ceil(breaker.retryInMs() / 1000) || 1;
        throw new AIError(`AI endpoint is failing repeatedly; pausing calls for ${secs}s to let it recover. Please retry shortly.`, 503, { retryAfterMs: secs * 1000 });
      }
      const t0 = Date.now();
      metrics.calls++;
      try {
        const content = await limiter.run(() => rawCall(body, timeoutMs));
        breaker.settle("success");
        metrics.ok++;
        const ms = Date.now() - t0;
        metrics.avgLatencyMs = Math.round(metrics.avgLatencyMs ? metrics.avgLatencyMs * 0.8 + ms * 0.2 : ms);
        return content;
      } catch (e) {
        breaker.settle(e.endpointFault ? "failure" : "neutral");
        metrics.failed++;
        metrics.lastError = e.message;
        metrics.lastErrorAt = new Date().toISOString();
        if (e instanceof BusyError) throw new AIError(e.message, 503, { retryAfterMs: 5000 });
        throw e;
      }
    },
    {
      retries,
      baseMs: config.backoffBaseMs,
      maxMs: config.backoffMaxMs,
      onRetry: (e, n, delay) => {
        metrics.retries++;
        console.warn(`[ai] transient error (${e.message}); retry ${n}/${retries} in ${delay}ms`);
      },
    },
  );
}

/** Snapshot for /api/health. */
export function aiStats() {
  return { config, limiter: limiter.stats(), breaker: breaker.stats(), metrics: { ...metrics }, cache: { ...cacheStats, size: cache.size } };
}

/** Real round-trip to the model (tiny prompt, short timeout, no retries). Result cached briefly. */
let lastPing = null;
export async function pingModel({ maxAgeMs = 15000 } = {}) {
  if (lastPing && Date.now() - lastPing.at < maxAgeMs) return { ...lastPing.result, cached: true };
  const t0 = Date.now();
  let result;
  try {
    await callOllama({ messages: [{ role: "user", content: "Reply with: ok" }], options: { num_predict: 5 } }, { timeoutMs: 30000, retries: 0 });
    result = { reachable: true, latencyMs: Date.now() - t0 };
  } catch (e) {
    result = { reachable: false, latencyMs: Date.now() - t0, error: e.message };
  }
  lastPing = { at: Date.now(), result };
  return result;
}

function validate(obj, schema, path = "result") {
  if (schema.type === "object") {
    if (obj === null || typeof obj !== "object" || Array.isArray(obj)) return `${path} must be an object`;
    for (const key of schema.required || []) {
      if (!(key in obj)) return `${path}.${key} is missing`;
    }
    for (const [k, sub] of Object.entries(schema.properties || {})) {
      if (k in obj) {
        const err = validate(obj[k], sub, `${path}.${k}`);
        if (err) return err;
      }
    }
  } else if (schema.type === "array") {
    if (!Array.isArray(obj)) return `${path} must be an array`;
    for (let i = 0; i < obj.length; i++) {
      const err = schema.items ? validate(obj[i], schema.items, `${path}[${i}]`) : null;
      if (err) return err;
    }
  } else if (schema.type === "string") {
    if (typeof obj !== "string") return `${path} must be a string`;
    if (schema.enum && !schema.enum.includes(obj)) return `${path} must be one of ${schema.enum.join("|")}`;
  } else if (schema.type === "number" || schema.type === "integer") {
    if (typeof obj !== "number" || Number.isNaN(obj)) return `${path} must be a number`;
  }
  return null;
}

function parseLoose(text) {
  try {
    return JSON.parse(text);
  } catch {
    // strip markdown fences / surrounding prose
    const m = text.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error("no JSON found");
  }
}

// ---- Response cache + in-flight de-duplication -------------------------------------------------
// Key = hash(model, system prompt, user input, schema, options). Same input -> same answer, instantly.
// Concurrent identical calls (e.g. /evaluate and /graph on the same CVs) share ONE model call.
const CACHE_MAX = Number(process.env.AI_CACHE_SIZE) || 300;
const cache = new Map(); // key -> Promise<object>
export const cacheStats = { hits: 0, misses: 0 };

function cacheKey(...parts) {
  return createHash("sha256").update(JSON.stringify([MODEL, ...parts])).digest("hex");
}

/**
 * Structured output with caching. Returns a deep copy so callers may mutate the result.
 * opts: { temperature = 0.2, cache = true }
 */
export async function askJSON(system, user, schema, opts = {}) {
  const { temperature = 0.2, cache: useCache = true } = opts;
  if (!useCache) return askJSONUncached(system, user, schema, temperature);
  const key = cacheKey(system, user, schema, temperature);
  let p = cache.get(key);
  if (p) {
    cacheStats.hits++;
    cache.delete(key); // refresh LRU position
    cache.set(key, p);
  } else {
    cacheStats.misses++;
    p = askJSONUncached(system, user, schema, temperature);
    cache.set(key, p);
    p.catch(() => cache.delete(key)); // never cache failures
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }
  return structuredClone(await p);
}

/**
 * Structured output. The JSON schema is sent in `format` (enforced by Ollama),
 * then validated server-side. ONE retry on parse/validation failure.
 */
async function askJSONUncached(system, user, schema, temperature) {
  let lastErr = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const retryNote =
      attempt === 2
        ? `\n\nYour previous reply was invalid (${lastErr}). Reply again with ONLY valid JSON matching the schema.`
        : "";
    const content = await callOllama({
      format: schema,
      options: { temperature, num_predict: 6144 },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user + retryNote },
      ],
    });
    try {
      const obj = parseLoose(content);
      const err = validate(obj, schema);
      if (!err) return obj;
      lastErr = err;
    } catch (e) {
      lastErr = `invalid JSON: ${e.message}`;
    }
    console.warn(`[ai] attempt ${attempt} failed: ${lastErr}`);
  }
  throw new AIError(`AI returned malformed output twice (${lastErr}). Please retry.`, 502);
}
