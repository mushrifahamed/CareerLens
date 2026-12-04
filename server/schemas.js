// JSON Schemas: sent to the model via `format` AND used for server-side validation.
const str = { type: "string" };
const num = { type: "number" };
const strArr = { type: "array", items: str };

export const analyzeSchema = {
  type: "object",
  required: ["matchScore", "summary", "matches", "gaps", "roadmap"],
  properties: {
    matchScore: num,
    summary: str,
    matches: {
      type: "array",
      items: {
        type: "object",
        required: ["skill", "evidence"],
        properties: { skill: str, evidence: str },
      },
    },
    gaps: {
      type: "array",
      items: {
        type: "object",
        required: ["skill", "importance", "reason"],
        properties: { skill: str, importance: { type: "string", enum: ["high", "medium", "low"] }, reason: str },
      },
    },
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

export const candidateScoreSchema = {
  type: "object",
  required: ["name", "score", "strengths", "gaps", "summary"],
  properties: {
    name: str,
    score: num,
    strengths: {
      type: "array",
      items: { type: "object", required: ["skill", "evidence"], properties: { skill: str, evidence: str } },
    },
    gaps: strArr,
    summary: str,
  },
};

export const comparisonSchema = {
  type: "object",
  required: ["recommended", "runnerUp", "reasoning", "whatWouldChangeDecision"],
  properties: { recommended: str, runnerUp: str, reasoning: str, whatWouldChangeDecision: str },
};

// The model extracts a compact skill inventory; the SERVER builds the graph (nodes/edges) from it.
// This is far more reliable than asking a model to emit a graph with consistent ids.
export const skillMapSchema = {
  type: "object",
  required: ["requirements", "candidates"],
  properties: {
    requirements: {
      type: "array",
      items: { type: "object", required: ["skill", "domain"], properties: { skill: str, domain: str } },
    },
    candidates: {
      type: "array",
      items: {
        type: "object",
        required: ["name", "skills"],
        properties: {
          name: str,
          skills: {
            type: "array",
            items: { type: "object", required: ["skill", "domain"], properties: { skill: str, domain: str } },
          },
        },
      },
    },
  },
};

// Shape of the final graph returned by POST /api/recruiter/graph (built server-side)
export const graphSchema = {
  type: "object",
  required: ["nodes", "edges"],
  properties: {
    nodes: { type: "array", items: { type: "object", required: ["id", "label", "type"] } },
    edges: { type: "array", items: { type: "object", required: ["source", "target", "relation"] } },
  },
};
