import { test } from "node:test";
import assert from "node:assert/strict";
import { Limiter, CircuitBreaker, BusyError, withRetry, backoffDelay, parseRetryAfter } from "../resilience.js";

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

test("Limiter never exceeds max concurrency and runs queued tasks FIFO", async () => {
  const lim = new Limiter({ max: 2, queueMax: 10 });
  let inFlight = 0;
  let peak = 0;
  const order = [];
  const task = (i) =>
    lim.run(async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await tick(10);
      order.push(i);
      inFlight--;
      return i;
    });
  const results = await Promise.all([0, 1, 2, 3, 4, 5].map(task));
  assert.deepEqual(results, [0, 1, 2, 3, 4, 5]);
  assert.equal(peak, 2);
  assert.deepEqual(order.slice(2), [2, 3, 4, 5], "queued tasks start in arrival order");
  assert.deepEqual({ active: lim.active, queued: lim.queue.length }, { active: 0, queued: 0 });
});

test("Limiter rejects with BusyError when the queue is full, and frees slots after errors", async () => {
  const lim = new Limiter({ max: 1, queueMax: 1 });
  const slow = lim.run(() => tick(20));
  const queued = lim.run(async () => {
    throw new Error("boom");
  });
  await assert.rejects(lim.run(() => 1), BusyError);
  await slow;
  await assert.rejects(queued, /boom/);
  assert.equal(await lim.run(() => "ok"), "ok");
  assert.equal(lim.active, 0);
});

test("CircuitBreaker opens after threshold, fails fast, half-opens after cooldown, closes on success", () => {
  let now = 0;
  const b = new CircuitBreaker({ threshold: 3, cooldownMs: 1000, now: () => now });
  for (let i = 0; i < 3; i++) {
    assert.equal(b.tryPass(), true);
    b.settle("failure");
  }
  assert.equal(b.state, "open");
  assert.equal(b.tryPass(), false);
  assert.equal(b.retryInMs(), 1000);
  now = 1000;
  assert.equal(b.tryPass(), true, "one trial after cooldown");
  assert.equal(b.state, "half_open");
  assert.equal(b.tryPass(), false, "only one trial at a time");
  b.settle("success");
  assert.equal(b.state, "closed");
  assert.equal(b.failures, 0);
});

test("CircuitBreaker re-opens when the half-open trial fails; neutral outcomes don't count", () => {
  let now = 0;
  const b = new CircuitBreaker({ threshold: 2, cooldownMs: 100, now: () => now });
  b.tryPass();
  b.settle("neutral");
  b.tryPass();
  b.settle("neutral");
  assert.equal(b.state, "closed");
  b.tryPass();
  b.settle("failure");
  b.tryPass();
  b.settle("failure");
  assert.equal(b.state, "open");
  now = 150;
  assert.equal(b.tryPass(), true);
  b.settle("failure");
  assert.equal(b.state, "open");
  assert.equal(b.retryInMs(), 100);
});

test("withRetry retries only retriable errors, with growing delays", async () => {
  const delays = [];
  let calls = 0;
  const out = await withRetry(
    async () => {
      calls++;
      if (calls < 3) throw Object.assign(new Error("503"), { retriable: true });
      return "done";
    },
    { retries: 2, baseMs: 100, maxMs: 10000, sleepFn: async (ms) => delays.push(ms) },
  );
  assert.equal(out, "done");
  assert.equal(calls, 3);
  assert.ok(delays[0] >= 50 && delays[0] <= 100, `first delay ${delays[0]}`);
  assert.ok(delays[1] >= 150 && delays[1] <= 300, `second delay ${delays[1]}`);

  calls = 0;
  await assert.rejects(
    withRetry(async () => {
      calls++;
      throw new Error("bad request");
    }, { retries: 3, baseMs: 1, maxMs: 1, sleepFn: async () => {} }),
    /bad request/,
  );
  assert.equal(calls, 1, "non-retriable errors are not retried");
});

test("backoffDelay honours Retry-After (capped) and parseRetryAfter handles seconds and dates", () => {
  assert.equal(backoffDelay(0, { baseMs: 100, maxMs: 5000, retryAfterMs: 2000 }), 2000);
  assert.equal(backoffDelay(0, { baseMs: 100, maxMs: 5000, retryAfterMs: 60000 }), 5000);
  assert.equal(backoffDelay(5, { baseMs: 1000, maxMs: 4000, random: () => 1 }), 4000);
  assert.equal(parseRetryAfter("3"), 3000);
  assert.equal(parseRetryAfter(new Date(10_000).toUTCString(), 4_000), 6000);
  assert.equal(parseRetryAfter("garbage"), 0);
  assert.equal(parseRetryAfter(null), 0);
});
