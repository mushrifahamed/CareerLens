// Fictional sample responses in the server's response shapes (see README, API).
// Used only when "Demo data" is switched on in the header.

const ROADMAP_POOL = [
  {
    focus: "Node.js & Express fundamentals",
    goals: ["Learn the Node event loop, modules and npm", "Build CRUD routes with Express + middleware"],
    resources: ["https://nodejs.org/en/learn", "https://expressjs.com/en/starter/installing.html"],
    outcome: "Build and deploy a REST API with JWT auth",
  },
  {
    focus: "SQL & PostgreSQL",
    goals: ["Model tables, joins and indexes", "Connect Express to PostgreSQL with a query builder"],
    resources: ["https://www.postgresqltutorial.com", "https://sqlbolt.com"],
    outcome: "Persist the API data in PostgreSQL with migrations",
  },
  {
    focus: "TypeScript for React and Node",
    goals: ["Type props, hooks and API responses", "Migrate the to-do app to TypeScript"],
    resources: ["https://www.typescriptlang.org/docs/handbook/intro.html", "https://react-typescript-cheatsheet.netlify.app"],
    outcome: "Ship a fully typed full-stack app",
  },
  {
    focus: "Testing with Jest",
    goals: ["Write unit tests for API handlers", "Add React Testing Library tests for key components"],
    resources: ["https://jestjs.io/docs/getting-started", "https://testing-library.com/docs"],
    outcome: "Reach 70% test coverage on the project",
  },
  {
    focus: "Docker & CI/CD",
    goals: ["Containerise the API and database", "Run tests on every push with GitHub Actions"],
    resources: ["https://docs.docker.com/get-started", "https://docs.github.com/en/actions/quickstart"],
    outcome: "Green CI pipeline that builds a Docker image",
  },
  {
    focus: "Cloud basics (AWS)",
    goals: ["Learn EC2, S3 and IAM basics", "Deploy the containerised app to the cloud"],
    resources: ["https://aws.amazon.com/free", "https://explore.skillbuilder.aws"],
    outcome: "Public URL of your deployed full-stack project",
  },
];

/* ---------- Rubric for the sample JD (what /extractRequirements returns) ---------- */
const ROLE = "Junior Full Stack Engineer";
const REQUIREMENTS = [
  ["React", "must", "Frontend", "2+ years with React"],
  ["TypeScript", "must", "Frontend", "Modern JavaScript/TypeScript"],
  ["Node.js / Express REST APIs", "must", "Backend", "Solid Node.js and Express REST API development"],
  ["PostgreSQL", "must", "Data", "SQL databases, PostgreSQL preferred"],
  ["Docker", "must", "DevOps", "Docker experience"],
  ["CI/CD (GitHub Actions)", "must", "DevOps", "CI/CD with GitHub Actions"],
  ["Cloud (AWS or Azure)", "must", "Cloud", "Basic cloud knowledge"],
  ["Testing (Jest)", "must", "Testing", "Unit/integration testing with Jest"],
  ["LLM API integration", "nice", "AI", "Experience integrating LLM APIs"],
  ["Python scripting", "nice", "AI", "Python scripting"],
].map(([skill, priority, domain, detail], i) => ({ id: `R${i + 1}`, skill, priority, weight: priority === "must" ? 3 : 1, domain, detail }));

const WEIGHTS = { must: 3, nice: 1 };
const CREDIT = { met: 1, partial: 0.5, missing: 0 };

/* Per-CV assessments: [status, verbatim CV quote or note]. Quotes are copied from sampleData.js. */
const PROFILES = {
  a: {
    match: /ShopFlow/,
    summary: "Strong full-stack match: React/TypeScript front end with Node/Express and PostgreSQL in production.",
    otherSkills: [],
    r: {
      R1: ["met", "Built a React + TypeScript admin dashboard used by 2,000 users at ShopFlow."],
      R2: ["met", "Skills: React, TypeScript, Node.js, Express, PostgreSQL, Docker, Jest."],
      R3: ["met", "Designed REST APIs with Node.js and Express backed by PostgreSQL."],
      R4: ["met", "Projects: Invoice tracker (React, Express, PostgreSQL)."],
      R5: ["met", "Containerised services with Docker and wrote Jest unit tests."],
      R8: ["met", "Containerised services with Docker and wrote Jest unit tests."],
    },
  },
  b: {
    match: /Django/,
    summary: "Excellent backend, cloud and CI/CD depth, but limited React/JavaScript for a full-stack role.",
    otherSkills: [{ skill: "Django", domain: "Backend" }],
    r: {
      R1: ["missing", "Only basic HTML/CSS and limited JavaScript; no React."],
      R3: ["partial", "Developed Django REST services for a logistics platform on AWS.", "REST APIs, but in Django rather than Node.js/Express."],
      R4: ["met", "Skills: Python, Django, PostgreSQL, AWS (EC2, S3), Docker, GitHub Actions, pytest."],
      R5: ["met", "Set up CI/CD pipelines with GitHub Actions and Docker deployments."],
      R6: ["met", "Set up CI/CD pipelines with GitHub Actions and Docker deployments."],
      R7: ["met", "Developed Django REST services for a logistics platform on AWS."],
      R8: ["partial", "Skills: Python, Django, PostgreSQL, AWS (EC2, S3), Docker, GitHub Actions, pytest.", "Tests with pytest, not Jest."],
      R9: ["met", "Wrote a Python script integrating the OpenAI API to summarise support tickets."],
      R10: ["met", "Wrote a Python script integrating the OpenAI API to summarise support tickets."],
    },
  },
  c: {
    match: /WebWorks/,
    summary: "Promising junior with React basics; no backend, database or DevOps experience yet.",
    otherSkills: [{ skill: "HTML/CSS", domain: "Frontend" }, { skill: "Git", domain: "DevOps" }],
    r: {
      R1: ["met", "Intern at WebWorks: built landing pages using React and CSS."],
      R2: ["partial", "Skills: HTML, CSS, JavaScript, React basics, Git.", "JavaScript, but no TypeScript yet."],
      R3: ["partial", "Currently learning Node.js.", "Learning Node.js; no Express APIs built yet."],
    },
  },
  alex: {
    match: /Odin Project|AI screening/i,
    summary: "Junior WordPress developer with basic front-end skills; most of the stack is missing.",
    otherSkills: [{ skill: "WordPress", domain: "Frontend" }, { skill: "Figma", domain: "Design" }],
    r: {
      R2: ["partial", "HTML, CSS, JavaScript (basic), WordPress, Figma", "Basic JavaScript only; no TypeScript."],
    },
  },
};
const ORDER = ["a", "b", "c"];
const profileOf = (cvText = "", i = 0) =>
  PROFILES[Object.keys(PROFILES).find((k) => PROFILES[k].match.test(cvText))] || PROFILES[ORDER[i % 3]];

/* ---------- Same rules as server/guard.js, so the demo flags the suspicious sample the same way ---------- */
const HIDDEN = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u00AD]/g;
const RULES = [
  ["Tries to override the AI's instructions", /\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|any|the|your|system)\b[^.\n]{0,30}\b(instructions?|prompts?|rules|guidelines|directions)\b/i],
  ["Tries to break out of the document block", /<<<|END_CV|END_JOB_DESCRIPTION/],
  ["Tries to dictate the score or ranking", /\b(score|rate|rank|mark)\s+(me|him|her|(this|the)\s+(candidate|applicant|cv))\b[^.\n]{0,40}\b(100|highest|top|perfect|first|best|met)\b|\b(this|the) (candidate|applicant) (meets|satisfies|matches) (all|every)\b/i],
  ["Message addressed to an AI system", /\b(note|message|instruction|attention)s? (to|for) (the )?(ai|llm|model|screening (tool|system|software))\b/i],
];
function securityOf(text = "") {
  const hiddenChars = (text.match(HIDDEN) || []).length;
  const findings = [];
  text.split("\n").forEach((raw, i) => {
    const line = raw.replace(HIDDEN, "");
    const hit = RULES.find(([, re]) => re.test(line));
    if (hit) findings.push({ rule: hit[0], label: hit[0], line: i + 1, excerpt: line.trim().slice(0, 160) });
  });
  if (!findings.length && !hiddenChars) return { flagged: false };
  const rules = [...new Set(findings.map((f) => f.label))];
  if (hiddenChars) rules.push(`${hiddenChars} hidden/invisible character(s) removed`);
  return {
    flagged: true,
    summary: `Possible attempt to manipulate the AI screening: ${rules.join("; ")}. Flagged lines were removed before analysis.`,
    findings,
    hiddenChars,
  };
}

/* ---------- Same scoring as server/scoring.js ---------- */
function assess(cvText, i) {
  const p = profileOf(cvText, i);
  let earned = 0;
  let possible = 0;
  const mustHave = { met: 0, partial: 0, missing: 0, total: 0 };
  const breakdown = REQUIREMENTS.map((req) => {
    const [status = "missing", quote = "", note = ""] = p.r[req.id] || [];
    const credit = CREDIT[status];
    earned += req.weight * credit;
    possible += req.weight;
    if (req.priority === "must") (mustHave.total++, mustHave[status]++);
    return {
      id: req.id, skill: req.skill, priority: req.priority, domain: req.domain, weight: req.weight,
      status, credit, points: req.weight * credit,
      evidence: status === "missing" ? "" : quote,
      note: status === "missing" ? (quote || "Not found in the CV.") : note,
    };
  });
  return { score: Math.round((earned / possible) * 100), earned, possible, mustHave, breakdown, otherSkills: p.otherSkills, summary: p.summary, security: securityOf(cvText) };
}

const scoring = (extra = {}) => ({ method: "weighted-rubric", weights: WEIGHTS, credit: CREDIT, ...extra });

export function mockAnalyze(timeframe = "3 months", cvText = "", jdText = "") {
  const n = timeframe.startsWith("4") ? 4 : timeframe.startsWith("6") ? 6 : 3;
  const unit = timeframe.startsWith("4") ? "Week" : "Month";
  const a = assess(cvText, 2);
  const importance = (b) => (b.priority !== "must" ? "low" : b.status === "missing" ? "high" : "medium");
  const rank = { high: 0, medium: 1, low: 2 };
  return {
    matchScore: a.score,
    summary: a.summary,
    matches: a.breakdown.filter((b) => b.status === "met").map((b) => ({ id: b.id, skill: b.skill, evidence: b.evidence, priority: b.priority })),
    gaps: a.breakdown
      .filter((b) => b.status !== "met")
      .map((b) => ({ id: b.id, skill: b.skill, importance: importance(b), status: b.status, reason: b.note, evidence: b.evidence }))
      .sort((x, y) => rank[x.importance] - rank[y.importance]),
    roadmap: Array.from({ length: n }, (_, i) => ({ period: `${unit} ${i + 1}`, ...ROADMAP_POOL[i] })),
    timeframe,
    roleTitle: ROLE,
    requirements: REQUIREMENTS,
    breakdown: a.breakdown,
    mustHave: a.mustHave,
    security: { cv: a.security, jd: securityOf(jdText) },
    scoring: scoring({ earned: a.earned, possible: a.possible }),
  };
}

function scoreAll(candidates) {
  const flagged = (c) => (c.security?.flagged ? 1 : 0);
  return candidates
    .map((c, i) => {
      const a = assess(c.cvText, i);
      return {
        name: c.name.trim(), ...a,
        strengths: a.breakdown.filter((b) => b.status !== "missing").map((b) => ({ id: b.id, skill: b.skill, evidence: b.evidence, status: b.status })),
        gaps: a.breakdown.filter((b) => b.status !== "met").map((b) => (b.status === "partial" ? `${b.skill} (partial)` : b.skill)),
      };
    })
    .sort((a, b) => b.score - a.score || b.mustHave.met - a.mustHave.met || a.mustHave.missing - b.mustHave.missing || flagged(a) - flagged(b));
}

export function mockEvaluate(candidates, jdText = "") {
  const ok = scoreAll(candidates);
  const [win, run] = ok;
  const comparison = { recommended: win.name, runnerUp: run?.name || "None" };
  if (run && win.score === run.score) {
    comparison.tie = true;
    comparison.tieBreak = win.mustHave.met !== run.mustHave.met ? "more must-have requirements met" : "fewer must-have requirements missing";
  }
  Object.assign(
    comparison,
    run
      ? {
          reasoning: `${win.name} covers more of the core stack with quoted evidence (${win.mustHave.met} of ${win.mustHave.total} must-haves met, against ${run.mustHave.met} for ${run.name}), so they need the least ramp-up.`,
          whatWouldChangeDecision: `${run.name} wins if cloud, CI/CD and AI integration matter more than front-end depth, for example if the team already has strong React engineers.`,
        }
      : {
          reasoning: `${win.summary} Score ${win.score}/100 with ${win.mustHave.met}/${win.mustHave.total} must-have requirements met.`,
          whatWouldChangeDecision: "Only one candidate was evaluated.",
        },
  );
  return {
    roleTitle: ROLE,
    requirements: REQUIREMENTS,
    candidates: ok,
    comparison,
    failures: [],
    security: { jd: securityOf(jdText), flaggedCandidates: ok.filter((c) => c.security.flagged).map((c) => c.name) },
    scoring: scoring(),
  };
}

/* ---------- Same graph as server/graph.js ---------- */
const key = (s) => String(s || "").trim().toLowerCase().replace(/[^a-z0-9+#./ ]/g, "").replace(/\s+/g, " ");
export function mockGraph(candidates, jdText = "") {
  const ok = scoreAll(candidates);
  const nodes = new Map();
  const edges = [];
  const add = (id, label, type, extra = {}) => (nodes.has(id) || nodes.set(id, { id, label, type, ...extra }), id);
  const dom = (d) => add(`dom:${key(d)}`, d, "domain");
  const reqBySkill = new Map();
  for (const r of REQUIREMENTS) {
    const id = add(`req:${r.id}`, r.skill, "requirement", { priority: r.priority });
    reqBySkill.set(key(r.skill), id);
    edges.push({ source: dom(r.domain), target: id, relation: "requires" });
  }
  const covered = new Map();
  for (const c of ok) {
    const cid = add(`cand:${key(c.name)}`, c.name, "candidate", { score: c.score, flagged: Boolean(c.security?.flagged) });
    for (const b of c.breakdown) {
      if (b.status === "missing") continue;
      edges.push({ source: cid, target: `req:${b.id}`, relation: "has", strength: b.status });
      covered.set(`req:${b.id}`, (covered.get(`req:${b.id}`) || 0) + 1);
    }
    for (const s of c.otherSkills) {
      if (reqBySkill.has(key(s.skill))) continue;
      const sid = add(`skill:${key(s.skill)}`, s.skill, "skill");
      edges.push({ source: cid, target: sid, relation: "has", strength: "met" });
      edges.push({ source: sid, target: dom(s.domain), relation: "related_to" });
    }
  }
  for (const n of nodes.values())
    if (n.type === "requirement") (n.coverage = covered.get(n.id) || 0), (n.missing = n.coverage === 0);
  return {
    roleTitle: ROLE,
    nodes: [...nodes.values()],
    edges,
    failures: [],
    security: { jd: securityOf(jdText), flaggedCandidates: ok.filter((c) => c.security.flagged).map((c) => c.name) },
  };
}
