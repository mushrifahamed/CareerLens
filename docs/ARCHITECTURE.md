# Architecture notes

**Principle:** one AI engine (`server/ai.js`), thin routes, schemas as contracts.

- `ai.js` is the only file that talks to the model. Swapping model/endpoint = env vars only.
- Every route: validate input → build prompt (CV/JD text only, truncated) → `askJSON(system, user, schema)` → post-process (clamp scores, verify names, build graph) → respond.
- Resilience: AbortController timeout (120 s), schema validation, one retry with error feedback, per-candidate failure isolation, fallback ranking, JSON error handler, UI Retry buttons.
- Bias-safe: prompts instruct the model to ignore name/gender/age/nationality/photo/university prestige; names are only labels.
- State: none server-side (no DB). CV text lives in React state.
- Graph: model returns a skill inventory; server builds `nodes/edges` (stable ids, dedupe, dangling edges dropped, `missing` flag for requirements no candidate has).

## Ideas to extend if time allows
- Weight sliders for requirements; CSV export of the ranking; side-by-side compare of two candidates with interview questions; streaming responses.
