import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeRequirements,
  normalizeAssessment,
  scoreAssessment,
  toApplicantView,
  toCandidateView,
  rankCandidates,
} from "../scoring.js";
import { buildSkillGraph } from "../graph.js";

const RAW_REQS = {
  requirements: [
    { skill: "React", priority: "must", domain: "Frontend" },
    { skill: "react ", priority: "nice", domain: "Frontend" }, // duplicate
    { skill: "PostgreSQL", priority: "must", domain: "Database" },
    { skill: "Docker", priority: "nice", domain: "DevOps" },
    { skill: "", priority: "must" }, // empty -> dropped
    { skill: "GraphQL", priority: "weird" }, // bad priority -> nice, no domain -> General
  ],
};

test("normalizeRequirements dedupes, assigns ids/weights and defaults", () => {
  const reqs = normalizeRequirements(RAW_REQS);
  assert.deepEqual(reqs.map((r) => r.id), ["R1", "R2", "R3", "R4"]);
  assert.deepEqual(reqs.map((r) => r.skill), ["React", "PostgreSQL", "Docker", "GraphQL"]);
  assert.deepEqual(reqs.map((r) => r.weight), [3, 3, 1, 1]);
  assert.equal(reqs[3].priority, "nice");
  assert.equal(reqs[3].domain, "General");
});

test("normalizeRequirements caps at 12", () => {
  const many = { requirements: Array.from({ length: 20 }, (_, i) => ({ skill: `S${i}`, priority: "nice" })) };
  assert.equal(normalizeRequirements(many).length, 12);
});

test("normalizeAssessment fills unassessed, ignores unknown ids, downgrades claims without evidence", () => {
  const reqs = normalizeRequirements(RAW_REQS);
  const out = normalizeAssessment(reqs, {
    assessments: [
      { id: "r1", status: "met", evidence: "Built dashboards in React", note: "" },
      { id: "R2", status: "met", evidence: "   ", note: "Mentions databases" }, // no evidence
      { id: "R9", status: "met", evidence: "x" }, // unknown
      { id: "R3", status: "bogus", evidence: "Docker compose" }, // bad status
    ],
  });
  assert.deepEqual(out.map((a) => a.status), ["met", "missing", "missing", "missing"]);
  assert.match(out[1].note, /no CV evidence/);
  assert.match(out[3].note, /Not assessed/);
});

test("scoreAssessment computes weighted score and must-have counts", () => {
  const reqs = normalizeRequirements(RAW_REQS); // weights 3,3,1,1 = 8
  const assessed = [
    { id: "R1", status: "met", evidence: "a", note: "" }, // 3
    { id: "R2", status: "partial", evidence: "b", note: "" }, // 1.5
    { id: "R3", status: "met", evidence: "c", note: "" }, // 1
    { id: "R4", status: "missing", evidence: "", note: "" }, // 0
  ];
  const s = scoreAssessment(reqs, assessed);
  assert.equal(s.earned, 5.5);
  assert.equal(s.possible, 8);
  assert.equal(s.score, 69); // 68.75 rounded
  assert.deepEqual(s.mustHave, { met: 1, partial: 1, missing: 0, total: 2 });
  assert.equal(s.breakdown[1].points, 1.5);
});

test("scoreAssessment is 0 with no requirements", () => {
  assert.equal(scoreAssessment([], []).score, 0);
});

test("toApplicantView splits met vs not met and ranks gaps by importance", () => {
  const reqs = normalizeRequirements(RAW_REQS);
  const { breakdown } = scoreAssessment(reqs, [
    { id: "R1", status: "partial", evidence: "a", note: "only 1 year" },
    { id: "R2", status: "missing", evidence: "", note: "" },
    { id: "R3", status: "met", evidence: "c", note: "" },
    { id: "R4", status: "missing", evidence: "", note: "" },
  ]);
  const v = toApplicantView(breakdown);
  assert.deepEqual(v.matches.map((m) => m.skill), ["Docker"]);
  assert.deepEqual(v.gaps.map((g) => [g.skill, g.importance]), [
    ["PostgreSQL", "high"],
    ["React", "medium"],
    ["GraphQL", "low"],
  ]);
  assert.equal(v.gaps.find((g) => g.skill === "React").evidence, "a");
});

test("toCandidateView labels partial gaps", () => {
  const reqs = normalizeRequirements(RAW_REQS);
  const { breakdown } = scoreAssessment(reqs, [
    { id: "R1", status: "partial", evidence: "a", note: "" },
    { id: "R2", status: "met", evidence: "b", note: "" },
    { id: "R3", status: "missing", evidence: "", note: "" },
    { id: "R4", status: "missing", evidence: "", note: "" },
  ]);
  const v = toCandidateView(breakdown);
  assert.deepEqual(v.strengths.map((s) => s.skill), ["React", "PostgreSQL"]);
  assert.deepEqual(v.gaps, ["React (partial)", "Docker", "GraphQL"]);
});

test("rankCandidates breaks score ties by must-haves", () => {
  const ranked = rankCandidates([
    { name: "A", score: 70, mustHave: { met: 1, missing: 1 } },
    { name: "B", score: 70, mustHave: { met: 2, missing: 0 } },
    { name: "C", score: 90, mustHave: { met: 0, missing: 2 } },
  ]);
  assert.deepEqual(ranked.map((c) => c.name), ["C", "B", "A"]);
});

test("rankCandidates puts a flagged candidate after an otherwise tied clean one, without changing scores", () => {
  const ranked = rankCandidates([
    { name: "Injected", score: 5, mustHave: { met: 0, missing: 9 }, security: { flagged: true } },
    { name: "Clean", score: 5, mustHave: { met: 0, missing: 9 }, security: { flagged: false } },
    { name: "Strong", score: 60, mustHave: { met: 5, missing: 4 }, security: { flagged: true } },
  ]);
  assert.deepEqual(ranked.map((c) => c.name), ["Strong", "Clean", "Injected"], "flag only breaks ties");
});

test("buildSkillGraph links candidates to shared requirement nodes and flags uncovered ones", () => {
  const reqs = normalizeRequirements(RAW_REQS);
  const mk = (statuses) =>
    scoreAssessment(reqs, reqs.map((r, i) => ({ id: r.id, status: statuses[i], evidence: "q", note: "" }))).breakdown;
  const g = buildSkillGraph(reqs, [
    { name: "Ann", score: 80, breakdown: mk(["met", "partial", "missing", "missing"]), otherSkills: [{ skill: "Rust", domain: "Backend" }, { skill: "React", domain: "Frontend" }] },
    { name: "Bob", score: 40, breakdown: mk(["met", "missing", "missing", "missing"]), otherSkills: [] },
  ]);
  const node = (id) => g.nodes.find((n) => n.id === id);
  assert.equal(node("req:R1").coverage, 2);
  assert.equal(node("req:R2").missing, false);
  assert.equal(node("req:R3").missing, true);
  assert.ok(node("skill:rust"));
  assert.equal(node("skill:react"), undefined, "skill equal to a requirement is not duplicated");
  const ids = new Set(g.nodes.map((n) => n.id));
  assert.ok(g.edges.every((e) => ids.has(e.source) && ids.has(e.target)), "no dangling edges");
  assert.ok(g.edges.some((e) => e.source === "cand:ann" && e.target === "req:R2" && e.strength === "partial"));
});
