import { useState } from "react";
import UploadBox from "../components/UploadBox.jsx";
import CandidateRanking from "../components/CandidateRanking.jsx";
import SkillGraph from "../components/SkillGraph.jsx";
import Loader from "../components/Loader.jsx";
import ErrorBox from "../components/ErrorBox.jsx";
import { evaluate, buildGraph } from "../api.js";
import { SAMPLE_CVS, SAMPLE_JD } from "../sampleData.js";

let nextId = 1;
const blank = () => ({ id: nextId++, name: "", cvText: "" });

export default function RecruiterDashboard() {
  const [jd, setJd] = useState("");
  const [cands, setCands] = useState([blank(), blank()]);
  const [tab, setTab] = useState("ranking");
  const [state, setState] = useState({ ranking: null, graph: null });
  const [loading, setLoading] = useState({ ranking: false, graph: false });
  const [errors, setErrors] = useState({ ranking: "", graph: "" });

  const update = (id, patch) => setCands((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const valid = () => cands.filter((c) => c.cvText.trim());
  const payload = () => valid().map((c, i) => ({ name: c.name.trim() || `Candidate ${i + 1}`, cvText: c.cvText }));

  function loadSample() {
    setJd(SAMPLE_JD);
    setCands(SAMPLE_CVS.map((c) => ({ id: nextId++, ...c })));
    setState({ ranking: null, graph: null });
  }

  async function run(kind) {
    const list = payload();
    setErrors((e) => ({ ...e, [kind]: "" }));
    if (!jd.trim() || list.length === 0) {
      return setErrors((e) => ({ ...e, [kind]: "Provide a job description and at least one CV." }));
    }
    setLoading((l) => ({ ...l, [kind]: true }));
    try {
      const data = kind === "ranking" ? await evaluate(jd, list) : await buildGraph(jd, list);
      setState((s) => ({ ...s, [kind]: data }));
    } catch (e) {
      setErrors((er) => ({ ...er, [kind]: e.message }));
    } finally {
      setLoading((l) => ({ ...l, [kind]: false }));
    }
  }

  const cur = tab;
  return (
    <div>
      <div className="row between">
        <h2>Recruiter workspace</h2>
        <button className="secondary" onClick={loadSample}>Load sample data</button>
      </div>

      <UploadBox label="Target role / job description" value={jd} onChange={setJd} rows={6} />

      <h3>Candidates ({valid().length})</h3>
      {cands.map((c, i) => (
        <div className="card" key={c.id}>
          <div className="row between">
            <input
              className="nameinput"
              placeholder={`Candidate ${i + 1} label`}
              value={c.name}
              onChange={(e) => update(c.id, { name: e.target.value })}
            />
            {cands.length > 1 && (
              <button className="link" onClick={() => setCands((cs) => cs.filter((x) => x.id !== c.id))}>Remove</button>
            )}
          </div>
          <UploadBox label="CV" rows={5} value={c.cvText} onChange={(t) => update(c.id, { cvText: t })}
            onFileName={(f) => !c.name && update(c.id, { name: f.replace(/\.[^.]+$/, "") })} />
        </div>
      ))}
      <div className="row controls">
        <button className="secondary" onClick={() => setCands((cs) => [...cs, blank()])} disabled={cands.length >= 12}>+ Add candidate</button>
        <button onClick={() => { setTab("ranking"); run("ranking"); }} disabled={loading.ranking}>Evaluate candidates</button>
        <button onClick={() => { setTab("graph"); run("graph"); }} disabled={loading.graph}>Build skill graph</button>
      </div>
      <p className="small muted">Scoring ignores name, gender and age (bias-safe prompts). Names are only labels.</p>

      <div className="tabs sub">
        <button className={cur === "ranking" ? "tab active" : "tab"} onClick={() => setTab("ranking")}>Ranking</button>
        <button className={cur === "graph" ? "tab active" : "tab"} onClick={() => setTab("graph")}>Skill graph</button>
      </div>

      {loading[cur] && <Loader label={cur === "ranking" ? "Scoring candidates in parallel..." : "Building knowledge graph..."} />}
      <ErrorBox message={errors[cur]} onRetry={() => run(cur)} />
      {cur === "ranking" && state.ranking && <CandidateRanking result={state.ranking} />}
      {cur === "graph" && state.graph && <SkillGraph graph={state.graph} />}
    </div>
  );
}
