# CareerLens — AI Recruitment & Career Gap Analysis Platform

One platform, two workspaces, one AI engine (**gemma4:26b** via the company Ollama endpoint — no API keys anywhere).

| Workspace | What it does |
|---|---|
| **Applicant** | Upload/paste CV + target Job Description → match score, **What You Have** vs **What You Haven't** (with CV evidence quotes) → **time-bound upskilling roadmap** (4 weeks / 3 months / 6 months) |
| **Recruiter** | Add a JD + multiple CVs → **ranked evaluation** with evidence, a **recommended candidate**, runner-up & "what would change the decision" → **Skill Knowledge Graph** (candidates, JD requirements, domains; missing requirements shown dashed/red) |

Highlights: strict JSON schemas + server-side validation + 1 retry, evidence quotes for every claim, bias-safe prompts (name/gender/age ignored), limited-concurrency parallel scoring, graceful error messages with Retry, PDF upload with scanned-PDF detection, sample data buttons for quick demos.

---

## Quick start (Windows / macOS / Linux)

Requires **Node.js 20+** (`node -v`). Works the same in PowerShell, CMD, bash and zsh.

```bash
# 1. install everything (root + server + client)
npm run install:all

# 2. create your env file (no secrets needed)
#    macOS/Linux:   cp .env.example .env
#    Windows CMD:   copy .env.example .env
#    PowerShell:    Copy-Item .env.example .env

# 3. run server (http://localhost:5000) + client (http://localhost:5173)
npm run dev
```

Open **http://localhost:5173**, click **Load sample data**, then **Analyze my gaps** (Applicant) or **Evaluate candidates / Build skill graph** (Recruiter).

Production-style run (server also serves the built client):
```bash
npm run build
npm start        # http://localhost:5000
```

## Environment variables (`.env` in repo root)

| Var | Default | Meaning |
|---|---|---|
| `OLLAMA_URL` | `https://ollama.tools-treinetic.xyz` | Company AI endpoint |
| `OLLAMA_MODEL` | `gemma4:26b` | Mandatory model |
| `PORT` | `5000` | API port |
| `AI_TIMEOUT_MS` | `120000` | Per AI call timeout |
| `AI_CONCURRENCY` | `2` | CVs scored in parallel |
| `AI_THINK` | `false` | Enable gemma "thinking" (slower; can return empty output on big prompts) |

`.env` is git-ignored. **Never commit keys** — none are required.

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["React + Vite client"]
    A[App.jsx: role tabs]
    AP[ApplicantDashboard]
    RC[RecruiterDashboard]
    UB[UploadBox: paste / PDF]
    A --> AP & RC
    AP & RC --> UB
  end
  subgraph Server["Express API (Node 20, ESM)"]
    U["/api/parse-cv<br/>multer + pdf-parse"]
    AN["/api/applicant/analyze"]
    EV["/api/recruiter/evaluate"]
    GR["/api/recruiter/graph"]
    AI["ai.js askJSON()<br/>timeout · schema validate · 1 retry"]
    PR[prompts.js]
    SC[schemas.js]
    AN & EV & GR --> AI
    PR & SC --> AI
  end
  LLM[("Company Ollama endpoint<br/>gemma4:26b")]
  UB -- file --> U
  AP -- CV + JD + timeframe --> AN
  RC -- JD + CVs --> EV
  RC -- JD + CVs --> GR
  AI -- "/api/chat + format=JSON schema" --> LLM
  LLM -- structured JSON --> AI
```

**Recruiter evaluate flow**
```mermaid
sequenceDiagram
  participant UI
  participant API as /evaluate
  participant LLM as gemma4:26b
  UI->>API: JD + N candidates
  par concurrency = 2
    API->>LLM: score CV 1 (schema)
    API->>LLM: score CV 2 (schema)
  end
  API->>LLM: score remaining CVs...
  API->>LLM: compare scored summaries (schema)
  API-->>UI: ranked candidates + recommendation (+ per-candidate failures)
```

**Knowledge graph flow:** the model extracts a compact skill inventory (`requirements[]`, `candidates[].skills[]` with domains) → the **server builds** nodes/edges deterministically (stable ids, dedupe, drops dangling edges, flags requirements nobody has as `missing`) → client draws it with `react-force-graph-2d`.

### How structured output works
1. Each feature has a JSON schema in `server/schemas.js`.
2. `askJSON()` sends it as Ollama's `format` field → the model is constrained to valid JSON of that shape.
3. The server **re-validates** (required fields and types). On parse/validation failure it **retries once** with the error appended; then returns a clear `502` error.
4. Scores are clamped to 0–100; names returned by the model are checked against real candidate names.
5. The comparison step has a fallback (rank by score) if it fails, and one failed CV doesn't kill the rest (`failures[]`).

Prompts (`server/prompts.js`) require verbatim evidence quotes, forbid inventing facts and ignore name/gender/age/photo (bias-safe).

---

## API reference

All JSON. Errors: `{ "error": "message" }` with a 4xx/5xx status.

| Method & path | Body | Returns |
|---|---|---|
| `GET /api/health` | – | `{ ok, model, endpoint }` |
| `POST /api/parse-cv` | multipart `file` (PDF/txt) | `{ text, chars, filename }` · 422 for scanned/empty PDF |
| `POST /api/applicant/analyze` | `{ cvText, jdText, timeframe: "4 weeks"\|"3 months"\|"6 months" }` | `{ matchScore, summary, matches[{skill,evidence}], gaps[{skill,importance,reason}], roadmap[{period,focus,goals[],resources[],outcome}], timeframe }` |
| `POST /api/recruiter/evaluate` | `{ jdText, candidates:[{name,cvText}] }` (max 12) | `{ candidates[{name,score,strengths[{skill,evidence}],gaps[],summary}] (sorted), comparison{recommended,runnerUp,reasoning,whatWouldChangeDecision}, failures[] }` |
| `POST /api/recruiter/graph` | `{ jdText, candidates:[{name,cvText}] }` | `{ nodes[{id,label,type: candidate\|skill\|requirement\|domain, missing?}], edges[{source,target,relation: has\|requires\|related_to}] }` |

Quick curl test:
```bash
curl -s localhost:5000/api/health
curl -s -X POST localhost:5000/api/applicant/analyze -H "Content-Type: application/json" \
  -d '{"cvText":"React dev, 6 months internship","jdText":"Needs React, Node, SQL","timeframe":"4 weeks"}'
```

Direct model test (what the challenge gave us):
```bash
curl -sS --max-time 120 https://ollama.tools-treinetic.xyz/api/generate -H "Content-Type: application/json" \
  -d '{"model":"gemma4:26b","prompt":"Hello","stream":false}'
```

## Folder map

```
careerlens/
├─ package.json            root scripts: install:all, dev, build, start
├─ .env.example            env template (no secrets)
├─ server/
│  ├─ index.js             Express app, error handler, serves client/dist
│  ├─ ai.js                chat(), askJSON(): timeout, validation, 1 retry
│  ├─ schemas.js           JSON schemas (contract with the model)
│  ├─ prompts.js           system prompts (evidence + bias-safe rules)
│  └─ routes/              applicant.js · recruiter.js · upload.js
├─ client/src/
│  ├─ App.jsx              role tabs
│  ├─ api.js · sampleData.js · styles.css
│  ├─ pages/               ApplicantDashboard · RecruiterDashboard
│  └─ components/          UploadBox · GapTable · Roadmap · CandidateRanking · SkillGraph · Loader · ErrorBox
└─ docs/ARCHITECTURE.md
```

---

## Git workflow & verified commits (2-person team)

**Create the repo**
```bash
git init -b main
git add . && git commit -m "chore: initial CareerLens starter"
git remote add origin git@github.com:<org>/<repo>.git
git push -u origin main
```

**Verified commits — SSH signing (easiest, Git ≥ 2.34)** — each member does this:
```bash
ssh-keygen -t ed25519 -C "you@example.com"          # skip if you already have a key
git config --global user.name  "Your Name"
git config --global user.email "your-github-email@example.com"   # must match a verified GitHub email
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_ed25519.pub        # Windows: C:/Users/<you>/.ssh/id_ed25519.pub
git config --global commit.gpgsign true
```
Then on GitHub: **Settings → SSH and GPG keys → New SSH key → Key type: _Signing Key_**, paste the `.pub` contents.
Test: `git commit --allow-empty -m "test signed commit"`, push, and look for the green **Verified** badge. Check locally with `git log --show-signature -1`.

**GPG alternative**
```bash
gpg --full-generate-key                       # RSA 4096, your GitHub email
gpg --list-secret-keys --keyid-format=long    # copy the key id after rsa4096/
git config --global user.signingkey <KEYID>
git config --global commit.gpgsign true
gpg --armor --export <KEYID>                  # paste into GitHub → SSH and GPG keys → New GPG key
```

**Branch / PR flow**
- `main` is always runnable. Split work by area: one person `feat/applicant-*`, other `feat/recruiter-*`.
- `git switch -c feat/applicant-roadmap` → small commits → `git push -u origin feat/applicant-roadmap` → open PR → partner reviews → squash/merge **(use a merge method that keeps signed commits; avoid rebasing others' commits)**.
- Pull often: `git pull --rebase origin main`.
- Both members must have **at least one verified commit** in the shared repo.
- Never commit `.env`, `node_modules`, `dist`.

---

## Troubleshooting

- **Slow responses (30–120 s):** the model is shared and large. Keep CVs short, keep `AI_CONCURRENCY=2`, leave `AI_THINK=false`. The UI shows elapsed seconds; timeouts return a clear error with **Retry**.
- **Empty/malformed AI output:** usually thinking mode eating the token budget → keep `AI_THINK=false`. The server retries once automatically.
- **`Could not reach AI endpoint`:** check Wi-Fi/VPN and `curl https://ollama.tools-treinetic.xyz/api/tags`.
- **Scanned PDF → "Could not extract text":** PDFs with images only have no text layer; paste the text instead.
- **Port in use:** change `PORT` in `.env` **and** the proxy target in `client/vite.config.js`.
- **Blank graph:** click *Build skill graph* (it's a separate AI call from *Evaluate*).
- **Windows `npm run dev` issues:** use PowerShell or Git Bash; ensure Node 20+.
