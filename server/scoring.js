// Deterministic scoring layer. The model only EXTRACTS facts (requirements, per-requirement status + evidence);
// every number shown to users is computed here, so identical facts always give identical scores.

export const PRIORITY_WEIGHT = { must: 3, nice: 1 };
export const STATUS_CREDIT = { met: 1, partial: 0.5, missing: 0 };
const MAX_REQUIREMENTS = 12;

export const norm = (x) =>
  String(x || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9+#./ ]/g, "")
    .replace(/\s+/g, " ");

/** Clean the model's requirement list: dedupe, cap, default fields, assign stable ids R1..Rn and weights. */
export function normalizeRequirements(raw) {
  const out = [];
  const seen = new Set();
  for (const r of raw?.requirements || []) {
    const skill = String(r?.skill || "").trim();
    const key = norm(skill);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const priority = r.priority === "must" ? "must" : "nice";
    out.push({
      id: `R${out.length + 1}`,
      skill,
      priority,
      weight: PRIORITY_WEIGHT[priority],
      domain: String(r.domain || "").trim() || "General",
      detail: String(r.detail || "").trim(),
    });
    if (out.length >= MAX_REQUIREMENTS) break;
  }
  return out;
}

/**
 * Align the model's assessment with the requirement list.
 * - every requirement gets exactly one entry (unassessed -> missing)
 * - unknown ids are ignored
 * - "met"/"partial" without an evidence quote is downgraded to "missing" (no claim without evidence)
 */
export function normalizeAssessment(requirements, raw) {
  const byId = new Map();
  for (const a of raw?.assessments || []) {
    const id = String(a?.id || "").trim().toUpperCase();
    if (!byId.has(id)) byId.set(id, a);
  }
  return requirements.map((req) => {
    const a = byId.get(req.id);
    let status = STATUS_CREDIT[a?.status] !== undefined ? a.status : "missing";
    const evidence = String(a?.evidence || "").trim();
    let note = String(a?.note || "").trim();
    if (!a) note = "Not assessed by the model; treated as missing.";
    else if (status !== "missing" && !evidence) {
      status = "missing";
      note = note ? `${note} (no CV evidence quoted, so not counted)` : "No CV evidence quoted, so not counted.";
    }
    return { id: req.id, status, evidence: status === "missing" ? "" : evidence, note };
  });
}

/** Weighted score: sum(weight * credit) / sum(weight) * 100, plus a per-requirement breakdown. */
export function scoreAssessment(requirements, assessed) {
  const statusById = new Map(assessed.map((a) => [a.id, a]));
  let earned = 0;
  let possible = 0;
  const mustHave = { met: 0, partial: 0, missing: 0, total: 0 };
  const breakdown = requirements.map((req) => {
    const a = statusById.get(req.id) || { status: "missing", evidence: "", note: "" };
    const credit = STATUS_CREDIT[a.status];
    const points = req.weight * credit;
    earned += points;
    possible += req.weight;
    if (req.priority === "must") {
      mustHave.total++;
      mustHave[a.status]++;
    }
    return {
      id: req.id,
      skill: req.skill,
      priority: req.priority,
      domain: req.domain,
      weight: req.weight,
      status: a.status,
      credit,
      points,
      evidence: a.evidence,
      note: a.note,
    };
  });
  const score = possible ? Math.round((earned / possible) * 100) : 0;
  return { score, earned, possible, mustHave, breakdown };
}

function importanceOf(item) {
  if (item.priority !== "must") return "low";
  return item.status === "missing" ? "high" : "medium";
}

/** Applicant view: "What You Have" (met) vs "What You Haven't" (missing + partial). Partial carries its evidence. */
export function toApplicantView(breakdown) {
  const matches = breakdown
    .filter((b) => b.status === "met")
    .map((b) => ({ id: b.id, skill: b.skill, evidence: b.evidence, priority: b.priority }));
  const rank = { high: 0, medium: 1, low: 2 };
  const gaps = breakdown
    .filter((b) => b.status !== "met")
    .map((b) => ({
      id: b.id,
      skill: b.skill,
      importance: importanceOf(b),
      status: b.status,
      reason: b.note || (b.status === "partial" ? "Partially demonstrated in the CV." : "Not found in the CV."),
      evidence: b.evidence,
    }))
    .sort((a, b) => rank[a.importance] - rank[b.importance]);
  return { matches, gaps };
}

/** Recruiter candidate view: strengths (met + partial, with evidence) and gap labels. */
export function toCandidateView(breakdown) {
  return {
    strengths: breakdown
      .filter((b) => b.status !== "missing")
      .map((b) => ({ id: b.id, skill: b.skill, evidence: b.evidence, status: b.status })),
    gaps: breakdown
      .filter((b) => b.status !== "met")
      .map((b) => (b.status === "partial" ? `${b.skill} (partial)` : b.skill)),
  };
}

/**
 * Rank scored candidates: score desc, then more must-haves met, then fewer must-haves missing,
 * then candidates NOT flagged for manipulating the AI first. Stable. (The flag never changes a score.)
 */
export function rankCandidates(list) {
  const flagged = (c) => (c.security?.flagged ? 1 : 0);
  return [...list].sort(
    (a, b) =>
      b.score - a.score ||
      b.mustHave.met - a.mustHave.met ||
      a.mustHave.missing - b.mustHave.missing ||
      flagged(a) - flagged(b),
  );
}
