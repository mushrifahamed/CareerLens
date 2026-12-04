import { useMemo, useRef, useState } from "react";
import UploadBox from "../components/UploadBox.jsx";
import { Recommendation, CandidateCards, exportCsv } from "../components/CandidateRanking.jsx";
import SkillGraph, { coverage } from "../components/SkillGraph.jsx";
import Loader from "../components/Loader.jsx";
import ErrorBox, { errorText } from "../components/ErrorBox.jsx";
import { RequirementChips, ScoreBreakdown, SecurityNotice } from "../components/Rubric.jsx";
import Icon from "../components/Icon.jsx";
import { evaluate, buildGraph, parseCv } from "../api.js";
import { SAMPLE_CVS, SAMPLE_CV_INJECTION, SAMPLE_JD } from "../sampleData.js";

let nextId = 1;
const blank = (patch = {}) => ({ id: nextId++, name: "", cvText: "", ...patch });
const MAX = 12;
const norm = (s) => s.trim().toLowerCase();
/**
 * The server rejects duplicate candidate names (case-insensitive), so repeats get " (2)", " (3)"…
 * Blank labels become "Candidate N". Returns id -> final name, also used to label the CV list.
 */
function uniqueNames(list) {
  const used = new Set();
  const out = new Map();
  list.forEach((c, i) => {
    const base = c.name.trim() || `Candidate ${i + 1}`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})`;
    used.add(name.toLowerCase());
    out.set(c.id, name);
  });
  return out;
}
const roleTitle = (jd) => jd.trim().split("\n")[0].replace(/\s+[-–—|]\s+.*$/, "").slice(0, 60);

export default function RecruiterDashboard({ onSendJd }) {
  const [jd, setJd] = useState("");
  const [cands, setCands] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [inputsOpen, setInputsOpen] = useState(true);
  const [ranking, setRanking] = useState(null);
  const [graph, setGraph] = useState(null);
  const [loading, setLoading] = useState({ ranking: false, graph: false });
  const [errors, setErrors] = useState({ ranking: "", graph: "" });
  const [bdFor, setBdFor] = useState(null);
  const [cvByName, setCvByName] = useState({});
  const [bulkErr, setBulkErr] = useState("");
  const [drag, setDrag] = useState(false);
  const ctrl = useRef(null);
  const fileIn = useRef(null);

  const update = (id, patch) => setCands((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const valid = cands.filter((c) => c.cvText.trim());
  const names = useMemo(() => uniqueNames(cands), [cands]);
  const payload = () => valid.map((c) => ({ name: names.get(c.id), cvText: c.cvText }));

  function loadSample() {
    setJd(SAMPLE_JD);
    setCands(SAMPLE_CVS.map((c) => blank(c)));
    setRanking(null);
    setGraph(null);
    setInputsOpen(true);
  }

  // one-click demo of the manipulation warning: add a CV that tells the AI to score it 100
  function addSuspicious() {
    if (!jd.trim()) setJd(SAMPLE_JD);
    setCands((cs) => (cs.some((c) => c.cvText === SAMPLE_CV_INJECTION.cvText) ? cs : [...cs, blank(SAMPLE_CV_INJECTION)].slice(0, MAX)));
    setInputsOpen(true);
  }

  async function addFiles(files) {
    setBulkErr("");
    const added = [];
    for (const f of [...files].slice(0, MAX)) {
      try {
        const { text } = await parseCv(f);
        added.push(blank({ name: f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "), cvText: text, file: f.name }));
      } catch (e) {
        setBulkErr(`${f.name}: ${e.message}`);
      }
    }
    setCands((cs) => [...cs, ...added].slice(0, MAX));
    setInputsOpen(true);
  }

  async function run(kinds = ["ranking", "graph"]) {
    const list = payload();
    const msg = !jd.trim() || list.length === 0 ? "Add a job description and at least one CV." : "";
    setErrors((e) => ({ ...e, ...Object.fromEntries(kinds.map((k) => [k, msg])) }));
    if (msg) return setInputsOpen(true);
    ctrl.current?.abort();
    ctrl.current = new AbortController();
    const signal = ctrl.current.signal;
    setCvByName(Object.fromEntries(list.map((c) => [c.name, c.cvText])));
    setInputsOpen(false);
    const job = async (kind) => {
      setLoading((l) => ({ ...l, [kind]: true }));
      try {
        if (kind === "ranking") {
          const r = await evaluate(jd, list, signal);
          setRanking(r);
          setBdFor(r.comparison?.recommended || null);
        } else setGraph(await buildGraph(jd, list, signal));
        return true;
      } catch (e) {
        if (e.name !== "AbortError") setErrors((er) => ({ ...er, [kind]: e }));
        return false;
      } finally {
        setLoading((l) => ({ ...l, [kind]: false }));
      }
    };
    if (kinds.includes("graph")) setLoading((l) => ({ ...l, graph: true }));
    // /graph reuses the rubric and assessments /evaluate just cached, so it runs after it and returns in moments
    if (kinds.includes("ranking") && !(await job("ranking"))) return setLoading((l) => ({ ...l, graph: false }));
    if (kinds.includes("graph")) await job("graph");
  }
  const cancel = () => ctrl.current?.abort();

  // required-skill coverage from the graph feeds the chips, the checklists and the CSV
  const cov = useMemo(() => coverage(graph), [graph]);
  const metFor = (name) => {
    if (!cov) return null;
    const c = cov.candidates.find((n) => norm(n.label) === norm(name));
    if (!c) return null;
    const n = cov.requirements.filter((r) => cov.hasReq(c.id, r.id)).length;
    return { n, total: cov.requirements.length, label: `${n} / ${cov.requirements.length}` };
  };

  const busy = loading.ranking || loading.graph;
  const title = ranking?.roleTitle || roleTitle(jd);
  // how many candidates meet or partly meet each requirement, from the ranking's breakdowns
  const reqCover = useMemo(() => {
    if (!ranking?.requirements) return null;
    const m = {};
    for (const c of ranking.candidates) for (const b of c.breakdown || []) if (b.status !== "missing") m[b.id] = (m[b.id] || 0) + 1;
    return m;
  }, [ranking]);
  const bdCand = ranking?.candidates.find((c) => c.name === bdFor) || ranking?.candidates[0];
  const flaggedReports = ranking
    ? [
        { who: "The job description", report: ranking.security?.jd },
        ...ranking.candidates.filter((c) => c.security?.flagged).map((c) => ({ who: c.name, report: c.security })),
      ]
    : [];

  return (
    <div className="board">
      <div className="board-head">
        <h1>Who should I hire, and why?</h1>
        <div className="row gap-s wrap">
          <button className="btn quiet" onClick={addSuspicious} disabled={cands.length >= MAX} title="Adds a CV with hidden lines telling the AI to rank it first">
            <Icon name="shield" size={16} /> Add a suspicious CV
          </button>
          <button className="btn quiet" onClick={loadSample}><Icon name="sparkles" size={16} /> Load sample</button>
        </div>
      </div>

      <section className="tile rolebar" aria-label="Role">
        <div className="rolebar-main">
          <div className="role-id">
            <span className="role-title">{title || "No role yet"}</span>
            <span className="muted small">{valid.length} CV{valid.length === 1 ? "" : "s"} ready · scoring ignores name, gender, age and photos</span>
          </div>
          <div className="row gap-s wrap">
            <button className="btn quiet" onClick={() => fileIn.current.click()} disabled={cands.length >= MAX}><Icon name="plus" size={16} /> Add CVs</button>
            <input ref={fileIn} type="file" multiple accept=".pdf,.txt,.md" hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ""))} />
            <button className="btn quiet" disabled={!ranking} onClick={() => exportCsv(ranking.candidates, ranking.comparison, metFor)}>
              <Icon name="download" size={16} /> Export CSV
            </button>
            <button className="btn primary lg" onClick={() => run()} disabled={busy}>
              {busy ? "Analysing…" : `Analyse ${valid.length || ""} candidate${valid.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </div>
        {ranking?.requirements?.length > 0 ? (
          <RequirementChips requirements={ranking.requirements} coverage={reqCover} total={ranking.candidates.length} />
        ) : cov && cov.requirements.length > 0 && (
          <div className="req-row">
            <ul className="req-chips" aria-label="Required skills from the job description">
              {cov.requirements.map((r) => (
                <li key={r.id} className={`req ${r.missing || !cov.candidates.some((c) => cov.hasReq(c.id, r.id)) ? "req-missing" : ""}`}>{r.label}</li>
              ))}
            </ul>
            <span className="hint">Dashed: no candidate has it.</span>
          </div>
        )}
      </section>

      <section className="tile inputs-tile" aria-label="Job description and CVs">
        <button className="inputs-toggle" aria-expanded={inputsOpen} onClick={() => setInputsOpen((o) => !o)}>
          <span>Job description and CVs</span>
          <span className="muted small">{jd.trim() ? "JD added" : "No JD"} · {valid.length} CV{valid.length === 1 ? "" : "s"}</span>
          <Icon name="chevronDown" size={18} className={inputsOpen ? "flip" : ""} />
        </button>
        {inputsOpen && (
          <div className="inputs-body">
            <UploadBox label="Job description" value={jd} onChange={setJd} rows={8} hint="Paste the job description for this role…" />
            <div className="field">
              <span className="field-label">CVs <span className="n">{valid.length}</span></span>
              {cands.length === 0 && <span className="hint">No CVs yet. Drop files below, or load the sample.</span>}
              <ul className="cv-list">
                {cands.map((c, i) => {
                  const open = openId === c.id;
                  return (
                    <li key={c.id} className={open ? "open" : ""}>
                      <div className="cv-row">
                        <button className="cv-name" aria-expanded={open} onClick={() => setOpenId(open ? null : c.id)}>
                          <Icon name="file" size={15} /> <span className="grow">{c.name.trim() || !c.file ? names.get(c.id) : c.file}{c.name.trim() && names.get(c.id) !== c.name.trim() && <span className="muted small"> · sent as “{names.get(c.id)}”</span>}</span>
                          <span className={c.cvText.trim() ? "cv-ok" : "cv-empty"}>{c.cvText.trim() ? "Ready" : "Empty"}</span>
                          <Icon name="chevronDown" size={14} className={open ? "flip" : ""} />
                        </button>
                        <button className="btn icon-btn" aria-label={`Remove ${c.name || `candidate ${i + 1}`}`} onClick={() => setCands((cs) => cs.filter((x) => x.id !== c.id))}>
                          <Icon name="trash" size={16} />
                        </button>
                      </div>
                      {open && (
                        <div className="cv-edit">
                          <label className="field-label" htmlFor={`cn-${c.id}`}>Label</label>
                          <input id={`cn-${c.id}`} value={c.name} placeholder={`Candidate ${i + 1}`} onChange={(e) => update(c.id, { name: e.target.value })} />
                          <UploadBox label="CV text" value={c.cvText} rows={5} onChange={(t) => update(c.id, { cvText: t })}
                            onFileName={(f) => update(c.id, { file: f, name: c.name || f.replace(/\.[^.]+$/, "") })} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <label
                className={`add-cvs ${drag ? "drag" : ""}`}
                onDragOver={(e) => (e.preventDefault(), setDrag(true))}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => (e.preventDefault(), setDrag(false), addFiles(e.dataTransfer.files))}
              >
                <Icon name="upload" size={16} /> Drop several CVs here, or click to choose
                <input type="file" multiple accept=".pdf,.txt,.md" className="sr-only" onChange={(e) => (addFiles(e.target.files), (e.target.value = ""))} />
              </label>
              <button className="btn link sm self-start" disabled={cands.length >= MAX} onClick={() => { const b = blank(); setCands((cs) => [...cs, b]); setOpenId(b.id); }}>
                Or paste a CV as text
              </button>
              {bulkErr && <div className="field-error" role="alert"><Icon name="alert" size={14} /> {bulkErr}</div>}
              <div className="bridge">
                <Icon name="send" size={16} />
                <span>The same requirements power the applicant gap view.</span>
                <button className="btn link sm" disabled={!jd.trim()} onClick={() => onSendJd(jd)}>Open this role as an applicant</button>
              </div>
            </div>
          </div>
        )}
      </section>

      <div className="results" aria-live="polite">
        {loading.ranking && (
          <Loader title={`Comparing ${valid.length} candidates…`} stages={["Reading each CV", "Scoring candidates with evidence", "Choosing a recommendation and runner-up"]} onCancel={cancel} />
        )}
        {!loading.ranking && <ErrorBox error={errors.ranking} onRetry={() => run(["ranking", "graph"])} />}

        {!busy && !ranking && !graph && !errors.ranking && !errors.graph && (
          <div className="tile empty-tile">
            <h2>Your shortlist lands here</h2>
            <ul className="empty-list">
              <li><Icon name="award" size={18} /> One recommendation, a runner-up, and what would change the decision</li>
              <li><Icon name="list" size={18} /> Every candidate side by side, with a quote behind each strength</li>
              <li><Icon name="graph" size={18} /> A skill graph: solid black has it, dashed orange is missing</li>
            </ul>
          </div>
        )}

        {ranking && !loading.ranking && (
          <>
            <SecurityNotice
              items={flaggedReports}
              title={`${ranking.security?.flaggedCandidates?.length || 0} CV${ranking.security?.flaggedCandidates?.length === 1 ? "" : "s"} tried to manipulate the AI screening`}
            />
            <Recommendation result={ranking} cvByName={cvByName} />
            <CandidateCards result={ranking} cov={cov} cvByName={cvByName} />
            {bdCand?.breakdown?.length > 0 && (
              <ScoreBreakdown id="rbd-h" title={`How ${bdCand.name}'s score was built`} breakdown={bdCand.breakdown} mustHave={bdCand.mustHave} scoring={ranking.scoring} score={bdCand.score}>
                {ranking.candidates.length > 1 && (
                  <div className="focus-chips" role="group" aria-label="Show the breakdown for">
                    {ranking.candidates.map((c) => (
                      <button key={c.name} className={`fchip ${c === bdCand ? "on" : ""}`} aria-pressed={c === bdCand} onClick={() => setBdFor(c.name)}>
                        {c.name} · {c.score}
                      </button>
                    ))}
                  </div>
                )}
              </ScoreBreakdown>
            )}
          </>
        )}

        {loading.graph && !loading.ranking && (
          <Loader compact title="Building the skill graph…" stages={["Extracting required skills", "Mapping each candidate's skills", "Linking skills to domains"]} onCancel={cancel} />
        )}
        {!loading.graph && errorText(errors.graph) !== errorText(errors.ranking) && <ErrorBox error={errors.graph} onRetry={() => run(["graph"])} />}
        {graph && !loading.graph && <SkillGraph graph={graph} recommended={ranking?.comparison?.recommended} candidates={ranking?.candidates} roleTitle={graph.roleTitle || ranking?.roleTitle} />}
      </div>
    </div>
  );
}
