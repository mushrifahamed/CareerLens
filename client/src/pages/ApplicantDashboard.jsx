import { useEffect, useRef, useState } from "react";
import UploadBox from "../components/UploadBox.jsx";
import GapTable from "../components/GapTable.jsx";
import Roadmap from "../components/Roadmap.jsx";
import Loader from "../components/Loader.jsx";
import ErrorBox from "../components/ErrorBox.jsx";
import { RequirementChips, ScoreBreakdown, SecurityNotice, mustLine } from "../components/Rubric.jsx";
import Icon from "../components/Icon.jsx";
import { useCountUp } from "../components/ui.jsx";
import { analyze, quoteFound } from "../api.js";
import { SAMPLE_CV_SINGLE, SAMPLE_CV_INJECTION, SAMPLE_JD } from "../sampleData.js";

const FRAMES = ["4 weeks", "3 months", "6 months"];
const ARC = Math.PI * 80; // half-circle gauge length

function Gauge({ value }) {
  const v = useCountUp(value, 900);
  return (
    <svg className="gauge" width="220" height="128" viewBox="0 0 200 116" role="img" aria-label={`Match score ${value} out of 100`}>
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="#303136" strokeWidth="16" strokeLinecap="round" />
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="#FF5F00" strokeWidth="16" strokeLinecap="round"
        strokeDasharray={`${(ARC * v) / 100} ${ARC}`} />
      <text x="100" y="92" textAnchor="middle" className="gauge-num">{v}</text>
    </svg>
  );
}

function headline(score, high) {
  const gaps = `${high} required gap${high === 1 ? "" : "s"}`;
  if (score >= 75) return high ? `Strong match, ${gaps} left` : "Strong match";
  if (score >= 50) return `Good foundation, ${gaps}`;
  return `Early stage, ${gaps} to close`;
}

const words = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);
const firstLine = (s) => s.trim().split("\n")[0].replace(/\s+-\s+.*$/, "").slice(0, 48);

function TimeframeControl({ value, onChange }) {
  return (
    <div className="seg3" role="group" aria-label="Roadmap timeframe">
      {FRAMES.map((f) => (
        <button key={f} type="button" aria-pressed={value === f} className={value === f ? "on" : ""} onClick={() => onChange(f)}>{f}</button>
      ))}
    </div>
  );
}

export default function ApplicantDashboard({ incomingJd }) {
  const [cv, setCv] = useState("");
  const [jd, setJd] = useState("");
  const [timeframe, setTimeframe] = useState("3 months");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [usedCv, setUsedCv] = useState("");
  const [editing, setEditing] = useState(true);
  const ctrl = useRef(null);
  const strip = useRef(null);

  useEffect(() => {
    if (incomingJd?.text) {
      setJd(incomingJd.text);
      setEditing(true);
    }
  }, [incomingJd]);

  async function run() {
    setError("");
    if (!cv.trim() || !jd.trim()) {
      setEditing(true);
      return setError("Please add both your CV and the job description.");
    }
    ctrl.current?.abort();
    ctrl.current = new AbortController();
    setLoading(true);
    try {
      const r = await analyze(cv, jd, timeframe, ctrl.current.signal);
      setUsedCv(cv);
      setResult(r);
      setEditing(false);
    } catch (e) {
      if (e.name !== "AbortError") setError(e);
    } finally {
      setLoading(false);
    }
  }
  const cancel = () => ctrl.current?.abort();
  const pasteText = () => {
    setEditing(true);
    setTimeout(() => strip.current?.querySelector("textarea")?.focus(), 0);
  };

  const high = result?.gaps.filter((g) => g.importance === "high").length ?? 0;
  const found = result ? result.matches.filter((m) => quoteFound(m.evidence, usedCv)).length : 0;

  return (
    <div className="board">
      <div className="board-head">
        <h1>Where do I stand?</h1>
        <div className="row gap-s wrap">
          <button className="btn quiet" onClick={() => (setCv(SAMPLE_CV_INJECTION.cvText), setJd(SAMPLE_JD), setEditing(true))}
            title="A CV with hidden lines telling the AI to score it 100">
            <Icon name="shield" size={16} /> Try a suspicious CV
          </button>
          <button className="btn quiet" onClick={() => (setCv(SAMPLE_CV_SINGLE), setJd(SAMPLE_JD), setEditing(true))}>
            <Icon name="sparkles" size={16} /> Load sample
          </button>
        </div>
      </div>

      <section ref={strip} className="tile strip" aria-label="Your inputs">
        {editing ? (
          <>
            <div className="strip-fields">
              <UploadBox label="Your CV" value={cv} onChange={setCv} rows={6} hint="Paste your CV, or drop a PDF / .txt file…" />
              <div className="field">
                <UploadBox label="Job description" value={jd} onChange={setJd} rows={6} hint="Paste the job description you're aiming for…" />
                {incomingJd?.text && jd === incomingJd.text && (
                  <span className="bridge-note"><Icon name="send" size={14} /> Role sent from the Recruiter workspace</span>
                )}
              </div>
            </div>
            <div className="strip-actions">
              <TimeframeControl value={timeframe} onChange={setTimeframe} />
              <div className="row gap-s">
                {result && <button className="btn quiet" onClick={() => setEditing(false)}>Done editing</button>}
                <button className="btn primary lg" onClick={run} disabled={loading}>{loading ? "Analysing…" : "Analyse"}</button>
              </div>
            </div>
          </>
        ) : (
          <div className="strip-compact">
            <button className="slot" onClick={() => setEditing(true)}>
              <span className="slot-check"><Icon name="check" size={14} /></span>
              <span className="slot-text"><span>Your CV</span><strong>{words(cv)} words</strong></span>
            </button>
            <button className="slot" onClick={() => setEditing(true)}>
              <span className="slot-check"><Icon name="check" size={14} /></span>
              <span className="slot-text"><span>Job description</span><strong>{firstLine(jd) || "Added"}</strong></span>
            </button>
            <TimeframeControl value={timeframe} onChange={setTimeframe} />
            <button className="btn primary lg" onClick={run} disabled={loading}>{loading ? "Analysing…" : "Analyse"}</button>
          </div>
        )}
      </section>

      {loading && (
        <Loader title="Analysing your CV…" stages={["Reading CV and JD", "Matching skills with evidence", `Building your ${timeframe} roadmap`]} onCancel={cancel} />
      )}
      {!loading && <ErrorBox error={error} onRetry={cv && jd ? run : null} onPasteText={pasteText} />}

      {!loading && !result && !error && (
        <div className="tile empty-tile">
          <h2>Your answers land here</h2>
          <ul className="empty-list">
            <li><Icon name="target" size={18} /> A match score out of 100</li>
            <li><Icon name="quote" size={18} /> What you have and what you haven't, each with a quote</li>
            <li><Icon name="calendar" size={18} /> A plan for your timeframe, biggest gaps first</li>
          </ul>
        </div>
      )}

      {result && !loading && (
        <div className="results">
          <SecurityNotice items={[
            { who: "Your CV", report: result.security?.cv },
            { who: "The job description", report: result.security?.jd },
          ]} />
          {result.requirements?.length > 0 && (
            <section className="tile rolebar reqs-tile" aria-label="Requirements read from the job description">
              <div className="role-id">
                <span className="role-title">{result.roleTitle || firstLine(jd)}</span>
                <span className="muted small">{result.requirements.length} requirements read from the job description; your CV is checked against each one</span>
              </div>
              <RequirementChips requirements={result.requirements} />
            </section>
          )}
          <section className="answer-bento">
            <div className="tile ink-tile score-tile">
              <Gauge value={result.matchScore} />
              <span className="score-cap">match score · out of 100</span>
              <span className="score-band">Strong match from 80</span>
            </div>
            <div className="tile summary-tile">
              <h2>{headline(result.matchScore, high)}</h2>
              <p className="muted">{result.summary}</p>
              {result.mustHave && <p className="must-sum">{mustLine(result.mustHave)}</p>}
            </div>
            <dl className="stat-row">
              <div className="tile stat-tile have"><dt>Have</dt><dd>{result.matches.length}</dd><span>skills backed by a quote</span></div>
              <div className="tile stat-tile gap"><dt>Required gaps</dt><dd>{high}</dd><span>{high === 1 ? "closes first in the plan" : "close first in the plan"}</span></div>
              <div className="tile ink-tile stat-tile"><dt>Quotes found in CV</dt><dd>{found}/{result.matches.length}</dd><span>checked in your browser</span></div>
            </dl>
          </section>
          <GapTable matches={result.matches} gaps={result.gaps} cvText={usedCv} />
          <ScoreBreakdown breakdown={result.breakdown} mustHave={result.mustHave} scoring={result.scoring} score={result.matchScore} />
          <Roadmap roadmap={result.roadmap} timeframe={result.timeframe || timeframe} gaps={result.gaps} />
        </div>
      )}
    </div>
  );
}
