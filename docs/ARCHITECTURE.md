# Architecture notes

**Principle:** one AI engine (`server/ai.js`), thin routes, schemas as contracts.

- `ai.js` is the only file that talks to the model. Swapping model/endpoint = env vars only.
- **AI extracts, code decides.** `pipeline.js` runs the model steps (JD → rubric, CV → per-requirement assessment, roadmap, ranking explanation). `scoring.js` and `graph.js` are pure functions with no AI: weighted score, must-have coverage, gap importance, ranking, graph.
- Every route: validate input → `extractRequirements(jd)` → `assessCandidate(rubric, cv)` → pure scoring/views → respond.
- Resilience (`resilience.js`): global limiter + bounded queue, circuit breaker, backoff retry on 429/5xx/network. Plus AbortController timeout (120 s), schema validation (incl. enums), one retry with error feedback, response cache + in-flight de-dupe, per-candidate failure isolation, the ranking survives a failed explanation call, JSON error handler, UI Retry buttons.
- Bias-safe: the candidate name is never sent to the scoring model; prompts also ignore gender/age/nationality/photo/university prestige. Prompt injection: three layers. `guard.js` removes and reports injection lines and hidden characters; prompts treat documents as data only; the model never outputs scores. A flagged CV is reported to the recruiter and only loses exact ties.
- State: in-memory LRU cache only (no DB). CV text lives in React state.
- Graph: built from the same rubric and assessments as the ranking (stable ids `req:R1`, `cand:<name>`, `skill:<name>`, `dom:<name>`), `missing` flag for requirements no candidate covers.
- Tests: `server/test/` (node:test), covering scoring, the graph, and askJSON retry/cache against a fake Ollama.

## Ideas to extend if time allows
- Weight sliders for requirements; CSV export of the ranking; side-by-side compare of two candidates with interview questions; streaming responses.
