import { mockAnalyze, mockEvaluate, mockGraph } from "./mockData.js";

/* ---------- Engine status store (drives the header chip) ---------- */
const subs = new Set();
let snapshot = { state: "idle", startedAt: 0, error: "" };
let inflight = 0;
const emit = (patch) => {
  snapshot = { ...snapshot, ...patch };
  subs.forEach((f) => f());
};
export const engine = {
  subscribe: (f) => (subs.add(f), () => subs.delete(f)),
  get: () => snapshot,
};
function begin() {
  if (inflight++ === 0) emit({ state: "working", startedAt: Date.now(), error: "" });
}
function end(err) {
  inflight = Math.max(0, inflight - 1);
  if (inflight === 0) emit({ state: err && err.name !== "AbortError" ? "error" : "idle", error: err ? err.message : "" });
}

/* ---------- Demo mode: sample responses, no server needed ---------- */
let demo = localStorage.getItem("cl-demo") === "1";
export const isDemo = () => demo;
export function setDemo(v) {
  demo = v;
  localStorage.setItem("cl-demo", v ? "1" : "0");
}
const abortError = () => Object.assign(new Error("Cancelled"), { name: "AbortError" });
const wait = (ms, signal) =>
  new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), rej(abortError())));
  });

async function tracked(fn) {
  begin();
  try {
    const out = await fn();
    end();
    return out;
  } catch (e) {
    end(e);
    throw e;
  }
}

async function request(url, options = {}) {
  let res;
  try {
    res = await fetch(url, options);
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new Error("Cannot reach the server. Is `npm run dev` running?");
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON response */
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    // 503s from the AI gateway say when it is worth trying again
    const wait = Number(res.headers.get("Retry-After"));
    if (wait > 0) err.retryAfter = Math.ceil(wait);
    throw err;
  }
  return data;
}

/**
 * Model status for the header. /api/health answers 503 when the breaker is open or the model is down,
 * and that body is the interesting part, so it is read whatever the status.
 */
export async function getHealth(deep = false) {
  if (demo) return { ok: true, demo: true };
  let res;
  try {
    res = await fetch(`/api/health${deep ? "?deep=1" : ""}`);
  } catch {
    return { ok: false, offline: true };
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* the dev proxy answers with HTML when the API server is down */
  }
  if (!data?.ai) return { ok: false, offline: true };
  return { ...data, ok: res.ok && data.ok !== false };
}

const post = (url, body, signal) =>
  request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });

export const analyze = (cvText, jdText, timeframe, signal) =>
  tracked(async () =>
    demo ? (await wait(2600, signal), mockAnalyze(timeframe, cvText, jdText)) : post("/api/applicant/analyze", { cvText, jdText, timeframe }, signal)
  );

export const evaluate = (jdText, candidates, signal) =>
  tracked(async () =>
    demo ? (await wait(3000, signal), mockEvaluate(candidates, jdText)) : post("/api/recruiter/evaluate", { jdText, candidates }, signal)
  );

export const buildGraph = (jdText, candidates, signal) =>
  tracked(async () =>
    demo ? (await wait(400, signal), mockGraph(candidates, jdText)) : post("/api/recruiter/graph", { jdText, candidates }, signal)
  );

/** .txt/.md are read in the browser; PDFs are parsed by the server. */
export async function parseCv(file) {
  if (/\.(txt|md)$/i.test(file.name)) return { text: await file.text() };
  if (demo) throw new Error("PDF parsing needs the server. Paste the text, or turn off Demo data.");
  const fd = new FormData();
  fd.append("file", file);
  return tracked(() => request("/api/parse-cv", { method: "POST", body: fd }));
}

/* ---------- Evidence check: is the quote really in the source text? ---------- */
const norm = (s) => String(s || "").toLowerCase().replace(/[“”"'‘’…]/g, "").replace(/[^a-z0-9+#]+/g, " ").trim();
export function quoteFound(quote, source) {
  const q = norm(quote);
  if (!q) return false;
  const src = norm(source);
  if (src.includes(q)) return true;
  // tolerate small trims: accept if 85% of the quote's words appear in order-agnostic form
  const words = q.split(" ").filter((w) => w.length > 2);
  if (words.length < 4) return false;
  const hit = words.filter((w) => src.includes(w)).length;
  return hit / words.length >= 0.85;
}
