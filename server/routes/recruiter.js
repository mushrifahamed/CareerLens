import { Router } from "express";
import { askJSON } from "../ai.js";
import { candidateScoreSchema, comparisonSchema, skillMapSchema } from "../schemas.js";
import { CANDIDATE_SYSTEM, COMPARE_SYSTEM, GRAPH_SYSTEM } from "../prompts.js";

const router = Router();
const CONCURRENCY = Math.max(1, Number(process.env.AI_CONCURRENCY) || 2);
const clamp = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

/** Run async fn over items with limited concurrency, preserving order. Never rejects: failures become {error}. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = await fn(items[i], i);
      } catch (e) {
        results[i] = { __error: e.message };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function checkBody(req, res, min = 1) {
  const { jdText, candidates } = req.body || {};
  if (!jdText?.trim()) return res.status(400).json({ error: "jdText is required." });
  if (!Array.isArray(candidates) || candidates.length < min)
    return res.status(400).json({ error: `Provide at least ${min} candidate(s) as [{name, cvText}].` });
  if (candidates.length > 12) return res.status(400).json({ error: "Max 12 candidates per request." });
  if (candidates.some((c) => !c?.name?.trim() || !c?.cvText?.trim()))
    return res.status(400).json({ error: "Every candidate needs a name and cvText." });
  return null;
}

router.post("/evaluate", async (req, res, next) => {
  try {
    if (checkBody(req, res, 1)) return;
    const { jdText, candidates } = req.body;

    const scored = await mapLimit(candidates, CONCURRENCY, async (c) => {
      const user = `=== JOB DESCRIPTION ===\n${jdText.slice(0, 8000)}\n\n=== CANDIDATE LABEL: ${c.name} ===\n${c.cvText.slice(0, 10000)}`;
      const r = await askJSON(CANDIDATE_SYSTEM, user, candidateScoreSchema);
      return { ...r, name: c.name, score: clamp(r.score) };
    });

    const failures = candidates
      .map((c, i) => (scored[i].__error ? { name: c.name, error: scored[i].__error } : null))
      .filter(Boolean);
    const ok = scored.filter((s) => !s.__error).sort((a, b) => b.score - a.score);
    if (!ok.length) return res.status(502).json({ error: `All candidate evaluations failed: ${failures[0]?.error}` });

    let comparison;
    if (ok.length === 1) {
      comparison = {
        recommended: ok[0].name,
        runnerUp: "None",
        reasoning: ok[0].summary,
        whatWouldChangeDecision: "Only one candidate was evaluated.",
      };
    } else {
      const digest = ok
        .map((c) => `- ${c.name} (score ${c.score}): strengths: ${c.strengths.map((s) => s.skill).join(", ") || "none"}; gaps: ${c.gaps.join(", ") || "none"}; ${c.summary}`)
        .join("\n");
      try {
        comparison = await askJSON(COMPARE_SYSTEM, `=== JOB DESCRIPTION ===\n${jdText.slice(0, 6000)}\n\n=== SCORED CANDIDATES ===\n${digest}`, comparisonSchema);
        // guard against the model naming someone who doesn't exist
        const names = ok.map((c) => c.name);
        if (!names.includes(comparison.recommended)) comparison.recommended = ok[0].name;
        if (comparison.runnerUp !== "None" && !names.includes(comparison.runnerUp)) comparison.runnerUp = ok[1].name;
      } catch (e) {
        // graceful fallback: rank purely by score
        comparison = {
          recommended: ok[0].name,
          runnerUp: ok[1].name,
          reasoning: `Highest score (${ok[0].score}/100). ${ok[0].summary} (Automatic comparison unavailable: ${e.message})`,
          whatWouldChangeDecision: "Comparison step failed; ranking is by score only.",
        };
      }
    }
    res.json({ candidates: ok, comparison, failures });
  } catch (e) {
    next(e);
  }
});

/** Drop dangling edges, dedupe nodes/edges, remove isolated-id collisions. */
export function cleanGraph(raw) {
  const seen = new Map();
  for (const n of raw.nodes || []) {
    const id = String(n.id || "").trim();
    if (!id || seen.has(id.toLowerCase())) continue;
    seen.set(id.toLowerCase(), { id, label: String(n.label || id), type: n.type });
  }
  const byLower = (id) => seen.get(String(id).trim().toLowerCase())?.id;
  const edgeKeys = new Set();
  const edges = [];
  for (const e of raw.edges || []) {
    const source = byLower(e.source);
    const target = byLower(e.target);
    if (!source || !target || source === target) continue;
    const key = `${source}|${target}|${e.relation}`;
    if (edgeKeys.has(key)) continue;
    edgeKeys.add(key);
    edges.push({ source, target, relation: e.relation });
  }
  const nodes = [...seen.values()];
  // flag requirements nobody has, so the UI can show them as "missing"
  const owned = new Set(edges.filter((e) => e.relation === "has").map((e) => e.target));
  for (const n of nodes) if (n.type === "requirement") n.missing = !owned.has(n.id);
  return { nodes, edges };
}

const norm = (x) => String(x || "").trim().toLowerCase().replace(/[^a-z0-9+#./ ]/g, "").replace(/\s+/g, " ");

/** Turn the model's skill inventory into graph nodes + edges (deterministic, consistent ids). */
export function buildGraphFromSkillMap(map, candidates) {
  const nodes = [];
  const edges = [];
  const ensure = (id, label, type) => nodes.push({ id, label, type });
  const domainId = (d) => `dom:${norm(d) || "general"}`;
  const addDomain = (d) => ensure(domainId(d), String(d || "General").trim() || "General", "domain");

  for (const r of map.requirements) {
    const id = `req:${norm(r.skill)}`;
    ensure(id, r.skill, "requirement");
    addDomain(r.domain);
    edges.push({ source: domainId(r.domain), target: id, relation: "requires" });
  }
  const reqIds = new Set(map.requirements.map((r) => `req:${norm(r.skill)}`));

  candidates.forEach((c, i) => {
    const entry = map.candidates.find((m) => norm(m.name) === norm(c.name)) || map.candidates[i];
    const cid = `cand:${norm(c.name)}`;
    ensure(cid, c.name, "candidate");
    for (const s of entry?.skills || []) {
      const rid = `req:${norm(s.skill)}`;
      if (reqIds.has(rid)) {
        edges.push({ source: cid, target: rid, relation: "has" });
      } else {
        const sid = `skill:${norm(s.skill)}`;
        ensure(sid, s.skill, "skill");
        addDomain(s.domain);
        edges.push({ source: cid, target: sid, relation: "has" });
        edges.push({ source: sid, target: domainId(s.domain), relation: "related_to" });
      }
    }
  });
  // requirement -> domain links (so domains cluster requirements AND skills)
  for (const r of map.requirements) edges.push({ source: `req:${norm(r.skill)}`, target: domainId(r.domain), relation: "related_to" });
  return { nodes, edges };
}

router.post("/graph", async (req, res, next) => {
  try {
    if (checkBody(req, res, 1)) return;
    const { jdText, candidates } = req.body;
    const cvs = candidates.map((c) => `=== CANDIDATE: ${c.name} ===\n${c.cvText.slice(0, 5000)}`).join("\n\n");
    const map = await askJSON(GRAPH_SYSTEM, `=== JOB DESCRIPTION ===\n${jdText.slice(0, 6000)}\n\n${cvs}`, skillMapSchema);
    res.json(cleanGraph(buildGraphFromSkillMap(map, candidates)));
  } catch (e) {
    next(e);
  }
});

export default router;
