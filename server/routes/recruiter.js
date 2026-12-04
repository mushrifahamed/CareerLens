import { Router } from "express";
import { extractRequirements, assessCandidate, explainRanking } from "../pipeline.js";
import { toCandidateView, rankCandidates, PRIORITY_WEIGHT, STATUS_CREDIT } from "../scoring.js";
import { buildSkillGraph } from "../graph.js";

const router = Router();
const CONCURRENCY = Math.max(1, Number(process.env.AI_CONCURRENCY) || 2);

/** Run async fn over items with limited concurrency, preserving order. Never rejects: failures become {__error}. */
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

function checkBody(req, res) {
  const { jdText, candidates } = req.body || {};
  if (!jdText?.trim()) return res.status(400).json({ error: "jdText is required." });
  if (!Array.isArray(candidates) || candidates.length < 1)
    return res.status(400).json({ error: "Provide at least 1 candidate as [{name, cvText}]." });
  if (candidates.length > 12) return res.status(400).json({ error: "Max 12 candidates per request." });
  if (candidates.some((c) => !c?.name?.trim() || !c?.cvText?.trim()))
    return res.status(400).json({ error: "Every candidate needs a name and cvText." });
  const names = candidates.map((c) => c.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) return res.status(400).json({ error: "Candidate names must be unique." });
  return null;
}

/**
 * Shared by /evaluate and /graph: one rubric for the JD, one assessment per CV.
 * Both are cached in ai.js, so calling /graph after /evaluate costs no extra model calls.
 */
async function scoreAll(jdText, candidates) {
  const { roleTitle, requirements, security: jdSecurity } = await extractRequirements(jdText);
  const results = await mapLimit(candidates, CONCURRENCY, async (c) => {
    const a = await assessCandidate(requirements, c.cvText);
    return { name: c.name.trim(), ...a, ...toCandidateView(a.breakdown) };
  });
  const failures = candidates
    .map((c, i) => (results[i].__error ? { name: c.name, error: results[i].__error } : null))
    .filter(Boolean);
  const ok = rankCandidates(results.filter((r) => !r.__error));
  const security = { jd: jdSecurity, flaggedCandidates: ok.filter((c) => c.security?.flagged).map((c) => c.name) };
  return { roleTitle, requirements, ok, failures, security };
}

router.post("/evaluate", async (req, res, next) => {
  try {
    if (checkBody(req, res)) return;
    const { roleTitle, requirements, ok, failures, security } = await scoreAll(req.body.jdText, req.body.candidates);
    if (!ok.length) return res.status(502).json({ error: `All candidate evaluations failed: ${failures[0]?.error}` });

    // The ranking is decided by the deterministic score; the model only explains it.
    const comparison = { recommended: ok[0].name, runnerUp: ok[1]?.name || "None" };
    if (ok.length > 1 && ok[0].score === ok[1].score) {
      comparison.tie = true;
      // name exactly which deterministic rule broke the tie, so the model's prose can't misstate it
      const [a, b] = ok;
      comparison.tieBreak =
        a.mustHave.met !== b.mustHave.met ? "more must-have requirements met"
        : a.mustHave.missing !== b.mustHave.missing ? "fewer must-have requirements missing"
        : Boolean(a.security?.flagged) !== Boolean(b.security?.flagged) ? `${b.name}'s CV was flagged for trying to manipulate the AI screening`
        : "input order (fully tied on every rule)";
    }
    if (ok.length === 1) {
      Object.assign(comparison, {
        reasoning: `${ok[0].summary} Score ${ok[0].score}/100 with ${ok[0].mustHave.met}/${ok[0].mustHave.total} must-have requirements met.`,
        whatWouldChangeDecision: "Only one candidate was evaluated.",
      });
    } else {
      try {
        Object.assign(comparison, await explainRanking(roleTitle, ok, comparison.tieBreak));
      } catch (e) {
        Object.assign(comparison, {
          reasoning: `${ok[0].name} has the highest rubric score (${ok[0].score}/100, ${ok[0].mustHave.met}/${ok[0].mustHave.total} must-haves met) vs ${ok[1].name} (${ok[1].score}/100). ${ok[0].summary}`,
          whatWouldChangeDecision: `Automatic explanation unavailable (${e.message}); the ranking itself is unaffected.`,
        });
      }
    }

    res.json({
      roleTitle,
      requirements,
      candidates: ok,
      comparison,
      failures,
      security,
      scoring: { method: "weighted-rubric", weights: PRIORITY_WEIGHT, credit: STATUS_CREDIT },
    });
  } catch (e) {
    next(e);
  }
});

router.post("/graph", async (req, res, next) => {
  try {
    if (checkBody(req, res)) return;
    const { roleTitle, requirements, ok, failures, security } = await scoreAll(req.body.jdText, req.body.candidates);
    if (!ok.length) return res.status(502).json({ error: `All candidate evaluations failed: ${failures[0]?.error}` });
    res.json({ roleTitle, ...buildSkillGraph(requirements, ok), failures, security });
  } catch (e) {
    next(e);
  }
});

export default router;
