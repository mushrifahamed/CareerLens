// Skill Knowledge Graph, built deterministically from the SAME requirement list and assessments
// used for scoring, so the graph and the ranking can never disagree.
import { norm } from "./scoring.js";

const domainId = (d) => `dom:${norm(d) || "general"}`;

/**
 * @param requirements normalized requirements [{id, skill, domain, priority}]
 * @param candidates   [{name, breakdown: [{id, status, evidence}], otherSkills: [{skill, domain}]}]
 */
export function buildSkillGraph(requirements, candidates) {
  const nodes = new Map();
  const edges = [];
  const edgeKeys = new Set();
  const addNode = (id, label, type, extra = {}) => {
    if (!nodes.has(id)) nodes.set(id, { id, label, type, ...extra });
    return id;
  };
  const addEdge = (source, target, relation, extra = {}) => {
    const key = `${source}|${target}|${relation}`;
    if (source === target || edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ source, target, relation, ...extra });
  };
  const addDomain = (d) => addNode(domainId(d), String(d || "General").trim() || "General", "domain");

  const reqIdBySkill = new Map();
  for (const r of requirements) {
    const id = addNode(`req:${r.id}`, r.skill, "requirement", { priority: r.priority });
    reqIdBySkill.set(norm(r.skill), id);
    addEdge(addDomain(r.domain), id, "requires");
  }

  const coveredBy = new Map(); // req node id -> count of candidates with met/partial
  for (const c of candidates) {
    const cid = addNode(`cand:${norm(c.name)}`, c.name, "candidate", { score: c.score, flagged: Boolean(c.security?.flagged) });
    for (const b of c.breakdown || []) {
      if (b.status === "missing") continue;
      const rid = `req:${b.id}`;
      if (!nodes.has(rid)) continue;
      addEdge(cid, rid, "has", { strength: b.status });
      coveredBy.set(rid, (coveredBy.get(rid) || 0) + 1);
    }
    for (const s of c.otherSkills || []) {
      const label = String(s?.skill || "").trim();
      if (!label) continue;
      const existingReq = reqIdBySkill.get(norm(label));
      if (existingReq) continue; // already represented by the requirement node via the assessment
      const sid = addNode(`skill:${norm(label)}`, label, "skill");
      addEdge(cid, sid, "has", { strength: "met" });
      addEdge(sid, addDomain(s.domain), "related_to");
    }
  }

  for (const n of nodes.values()) {
    if (n.type === "requirement") {
      n.coverage = coveredBy.get(n.id) || 0;
      n.missing = n.coverage === 0;
    }
  }
  return { nodes: [...nodes.values()], edges };
}
