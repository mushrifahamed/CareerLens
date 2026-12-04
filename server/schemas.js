// JSON Schemas: sent to the model via `format` AND used for server-side validation.
// The model only extracts facts; all scores are computed in scoring.js.
const str = { type: "string" };
const strArr = { type: "array", items: str };
const skillDomain = { type: "object", required: ["skill", "domain"], properties: { skill: str, domain: str } };

// Step 1 (once per JD, cached): the JD as a structured, weighted rubric.
export const requirementsSchema = {
  type: "object",
  required: ["roleTitle", "requirements"],
  properties: {
    roleTitle: str,
    requirements: {
      type: "array",
      items: {
        type: "object",
        required: ["skill", "priority", "domain", "detail"],
        properties: {
          skill: str,
          priority: { type: "string", enum: ["must", "nice"] },
          domain: str,
          detail: str,
        },
      },
    },
  },
};

// Step 2 (once per CV, cached): status of EACH rubric item, with a verbatim CV quote.
export const assessmentSchema = {
  type: "object",
  required: ["assessments", "otherSkills", "summary"],
  properties: {
    assessments: {
      type: "array",
      items: {
        type: "object",
        required: ["id", "status", "evidence", "note"],
        properties: {
          id: str,
          status: { type: "string", enum: ["met", "partial", "missing"] },
          evidence: str,
          note: str,
        },
      },
    },
    otherSkills: { type: "array", items: skillDomain },
    summary: str,
  },
};

// Step 3 (applicant): roadmap built from the server-computed gaps.
export const roadmapSchema = {
  type: "object",
  required: ["roadmap"],
  properties: {
    roadmap: {
      type: "array",
      items: {
        type: "object",
        required: ["period", "focus", "goals", "resources", "outcome"],
        properties: { period: str, focus: str, goals: strArr, resources: strArr, outcome: str },
      },
    },
  },
};

// Step 3 (recruiter): the server picks the winner by score; the model explains the decision.
export const comparisonSchema = {
  type: "object",
  required: ["reasoning", "whatWouldChangeDecision"],
  properties: { reasoning: str, whatWouldChangeDecision: str },
};
