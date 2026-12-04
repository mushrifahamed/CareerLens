import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

// Fake Ollama. Each queued reply: a JSON string (200), or { status, body, headers, delay }.
let calls = 0;
let inFlight = 0;
let peakInFlight = 0;
let replies = [];
const server = http.createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    calls++;
    inFlight++;
    peakInFlight = Math.max(peakInFlight, inFlight);
    let r = replies.length ? replies.shift() : '{"ok":"yes"}';
    if (typeof r === "string") r = { body: r };
    setTimeout(() => {
      inFlight--;
      res.writeHead(r.status || 200, r.headers || {});
      res.end(r.status && r.status !== 200 ? r.body || "error" : JSON.stringify({ message: { content: r.body } }));
    }, r.delay ?? 20);
  });
});

let ai;
const schema = { type: "object", required: ["ok"], properties: { ok: { type: "string", enum: ["yes", "no"] } } };
const FAST = { backoffBaseMs: 5, backoffMaxMs: 20, retries: 2, maxConcurrent: 3, queueMax: 40, breakerThreshold: 5, breakerCooldownMs: 200, timeoutMs: 2000 };

before(async () => {
  await new Promise((r) => server.listen(0, r));
  process.env.OLLAMA_URL = `http://127.0.0.1:${server.address().port}`;
  ai = await import("../ai.js");
});
after(() => server.close());
beforeEach(() => {
  ai.configureAI(FAST);
  calls = 0;
  peakInFlight = 0;
  replies = [];
});

let n = 0;
const uniq = () => `sys-${n++}`; // distinct prompt -> no cache interference between tests

test("askJSON retries once after invalid output", async () => {
  replies = ["not json at all", '{"ok":"yes"}'];
  assert.deepEqual(await ai.askJSON(uniq(), "u", schema, { cache: false }), { ok: "yes" });
  assert.equal(calls, 2);
});

test("askJSON rejects enum violations, then fails with a clear error after 2 attempts", async () => {
  replies = ['{"ok":"maybe"}', '{"ok":"maybe"}'];
  await assert.rejects(ai.askJSON(uniq(), "u", schema, { cache: false }), /malformed output twice.*one of yes\|no/);
  assert.equal(calls, 2);
});

test("askJSON caches results and de-duplicates concurrent identical calls", async () => {
  const sys = uniq();
  const [a, b] = await Promise.all([ai.askJSON(sys, "u", schema), ai.askJSON(sys, "u", schema)]);
  const c = await ai.askJSON(sys, "u", schema);
  assert.equal(calls, 1, "one model call for three identical requests");
  assert.deepEqual([a, b, c], [{ ok: "yes" }, { ok: "yes" }, { ok: "yes" }]);
  a.ok = "mutated";
  assert.deepEqual(await ai.askJSON(sys, "u", schema), { ok: "yes" }, "callers get copies");
});

test("failed calls are not cached", async () => {
  const sys = uniq();
  replies = ["bad", "bad"];
  await assert.rejects(ai.askJSON(sys, "u", schema));
  assert.deepEqual(await ai.askJSON(sys, "u", schema), { ok: "yes" });
  assert.equal(calls, 3);
});

test("transient HTTP errors (503, 429) are retried with backoff, then succeed", async () => {
  replies = [{ status: 503 }, { status: 429, headers: { "Retry-After": "0" } }, '{"ok":"no"}'];
  assert.deepEqual(await ai.askJSON(uniq(), "u", schema, { cache: false }), { ok: "no" });
  assert.equal(calls, 3);
  assert.equal(ai.aiStats().metrics.retries, 2);
});

test("non-transient HTTP errors (400) are not retried", async () => {
  replies = [{ status: 400, body: "bad model name" }];
  await assert.rejects(ai.askJSON(uniq(), "u", schema, { cache: false }), /rejected the request \(HTTP 400\)/);
  assert.equal(calls, 1);
  assert.equal(ai.aiStats().breaker.state, "closed", "our own bad request does not trip the breaker");
});

test("timeouts are not retried and return 504", async () => {
  ai.configureAI({ ...FAST, timeoutMs: 50 });
  replies = [{ body: '{"ok":"yes"}', delay: 300 }];
  await assert.rejects(ai.askJSON(uniq(), "u", schema, { cache: false }), (e) => e.status === 504 && /timed out/.test(e.message));
  assert.equal(calls, 1);
  while (inFlight > 0) await new Promise((r) => setTimeout(r, 20)); // let the fake server finish the abandoned request
});

test("global limit: concurrent requests never exceed maxConcurrent model calls", async () => {
  ai.configureAI({ ...FAST, maxConcurrent: 2 });
  replies = Array.from({ length: 8 }, () => ({ body: '{"ok":"yes"}', delay: 30 }));
  const results = await Promise.all(Array.from({ length: 8 }, () => ai.askJSON(uniq(), "u", schema)));
  assert.equal(results.length, 8);
  assert.equal(peakInFlight, 2);
  assert.ok(ai.aiStats().limiter.maxQueuedSeen >= 1);
});

test("queue full -> fast 503 busy error instead of hanging", async () => {
  ai.configureAI({ ...FAST, maxConcurrent: 1, queueMax: 1 });
  replies = Array.from({ length: 3 }, () => ({ body: '{"ok":"yes"}', delay: 60 }));
  const settled = await Promise.allSettled(Array.from({ length: 3 }, () => ai.askJSON(uniq(), "u", schema)));
  const rejected = settled.filter((s) => s.status === "rejected");
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.status, 503);
  assert.match(rejected[0].reason.message, /queue is full/);
});

test("circuit breaker opens after repeated endpoint failures, fails fast, then recovers", async () => {
  ai.configureAI({ ...FAST, retries: 0, breakerThreshold: 3, breakerCooldownMs: 100 });
  replies = [{ status: 502 }, { status: 502 }, { status: 502 }];
  for (let i = 0; i < 3; i++) await assert.rejects(ai.askJSON(uniq(), "u", schema, { cache: false }));
  assert.equal(ai.aiStats().breaker.state, "open");

  const before = calls;
  const t0 = Date.now();
  await assert.rejects(ai.askJSON(uniq(), "u", schema, { cache: false }), (e) => e.status === 503 && /pausing calls/.test(e.message) && e.retryAfterMs > 0);
  assert.equal(calls, before, "no request sent while open");
  assert.ok(Date.now() - t0 < 50, "fails fast");

  await new Promise((r) => setTimeout(r, 110));
  assert.deepEqual(await ai.askJSON(uniq(), "u", schema, { cache: false }), { ok: "yes" });
  assert.equal(ai.aiStats().breaker.state, "closed");
});

test("pingModel reports reachability and latency", async () => {
  const p = await ai.pingModel({ maxAgeMs: 0 });
  assert.equal(p.reachable, true);
  assert.ok(p.latencyMs >= 0);
});
