// The AI pipeline. Every route uses the same steps, so applicant analysis, recruiter ranking and the
// knowledge graph all share ONE rubric per JD and ONE assessment per CV (cached in ai.js).
//
//   JD ──extractRequirements──► rubric (R1..Rn, must/nice, domain)     [1 model call per JD]
//   CV + rubric ──assessCandidate──► status + evidence per Rn          [1 model call per CV]
//   scoring.js ──► weighted score, breakdown, gaps                     [no model call]
import { askJSON, AIError } from "./ai.js";
import { requirementsSchema, assessmentSchema, roadmapSchema, comparisonSchema } from "./schemas.js";
import { REQUIREMENTS_SYSTEM, ASSESS_SYSTEM, ROADMAP_SYSTEM, COMPARE_SYSTEM } from "./prompts.js";
import { normalizeRequirements, normalizeAssessment, scoreAssessment } from "./scoring.js";
import { sanitizeDocument, securityReport, GUARD_ENABLED } from "./guard.js";

const JD_LIMIT = 8000;
const CV_LIMIT = 10000;

/** JD -> { roleTitle, requirements[], security }. Throws 422 if the JD yields no usable requirements. */
export async function extractRequirements(jdText) {
  const jd = sanitizeDocument(jdText.slice(0, JD_LIMIT), { enabled: GUARD_ENABLED });
  const raw = await askJSON(
    REQUIREMENTS_SYSTEM,
    `<<<JOB_DESCRIPTION>>>\n${jd.text}\n<<<END_JOB_DESCRIPTION>>>`,
    requirementsSchema,
    { temperature: 0 },
  );
  const requirements = normalizeRequirements(raw);
  if (!requirements.length) {
    throw new AIError("No requirements could be extracted from the job description. Please paste a fuller JD.", 422);
  }
  return { roleTitle: String(raw.roleTitle || "").trim() || "Target role", requirements, security: securityReport(jd) };
}

const rubricText = (requirements) =>
  requirements.map((r) => `${r.id} [${r.priority}] ${r.skill}${r.detail ? ` (${r.detail})` : ""}`).join("\n");

/**
 * CV + rubric -> { score, earned, possible, mustHave, breakdown[], otherSkills[], summary, security }.
 * The candidate's name is deliberately NOT sent to the model. Injection lines are removed first (guard.js).
 */
export async function assessCandidate(requirements, cvText) {
  const cv = sanitizeDocument(cvText.slice(0, CV_LIMIT), { enabled: GUARD_ENABLED });
  const raw = await askJSON(
    ASSESS_SYSTEM,
    `REQUIREMENTS:\n${rubricText(requirements)}\n\n<<<CV>>>\n${cv.text}\n<<<END_CV>>>`,
    assessmentSchema,
    { temperature: 0 },
  );
  const assessed = normalizeAssessment(requirements, raw);
  const scored = scoreAssessment(requirements, assessed);
  return {
    ...scored,
    otherSkills: (raw.otherSkills || []).filter((s) => s?.skill?.trim()).slice(0, 8),
    summary: String(raw.summary || "").trim(),
    security: securityReport(cv),
  };
}

/** Roadmap from server-computed gaps (not from the raw CV), so it always targets the real gaps. */
export async function buildRoadmap({ roleTitle, timeframe, gaps, matches }) {
  const gapLines = gaps.length
    ? gaps.map((g) => `- [${g.importance}] ${g.skill} (${g.status}): ${g.reason}`).join("\n")
    : "- none";
  const strengthLines = matches.length ? matches.map((m) => `- ${m.skill}`).join("\n") : "- none listed";
  const out = await askJSON(
    ROADMAP_SYSTEM,
    `TARGET ROLE: ${roleTitle}\nTIMEFRAME: ${timeframe}\n\nGAPS (most important first):\n${gapLines}\n\nEXISTING STRENGTHS:\n${strengthLines}`,
    roadmapSchema,
    { temperature: 0.3 },
  );
  return out.roadmap;
}

/** Explain an already-decided ranking. */
export async function explainRanking(roleTitle, ranked, tieBreak) {
  const digest = ranked
    .map((c, i) => {
      const met = c.breakdown.filter((b) => b.status === "met").map((b) => b.skill);
      const partial = c.breakdown.filter((b) => b.status === "partial").map((b) => b.skill);
      const missing = c.breakdown.filter((b) => b.status === "missing").map((b) => `${b.skill}${b.priority === "must" ? " (MUST)" : ""}`);
      const flag = c.security?.flagged ? " [WARNING: this CV contained an attempt to manipulate the AI screening; those lines were removed]" : "";
      return `#${i + 1} ${c.name} - score ${c.score}/100, must-haves met ${c.mustHave.met}/${c.mustHave.total}${flag}\n  met: ${met.join(", ") || "none"}\n  partial: ${partial.join(", ") || "none"}\n  missing: ${missing.join(", ") || "none"}`;
    })
    .join("\n");
  const tieNote = tieBreak ? `\n\nNOTE: #1 and #2 have the SAME score. The tie was broken by: ${tieBreak}. State this exact reason; do not invent another.` : "";
  return askJSON(COMPARE_SYSTEM, `ROLE: ${roleTitle}\n\nRANKED CANDIDATES:\n${digest}${tieNote}`, comparisonSchema, {
    temperature: 0.2,
  });
}
