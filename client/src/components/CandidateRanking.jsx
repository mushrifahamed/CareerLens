import { useState } from "react";
import Icon from "./Icon.jsx";
import { VerifiedBadge } from "./ErrorBox.jsx";
import { quoteFound } from "../api.js";
import { Findings, mustLine } from "./Rubric.jsx";

export const initials = (n) => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
const norm = (s) => s.trim().toLowerCase();

export function exportCsv(candidates, comparison, metFor) {
  const esc = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const rows = [
    ["Rank", "Candidate", "Score", "Must-haves met", "Recommended", "Strengths", "Gaps", "Flagged for manipulation", "Summary"],
    ...candidates.map((c, i) => [
      i + 1, c.name, c.score, c.mustHave ? `${c.mustHave.met} / ${c.mustHave.total}` : metFor(c.name)?.label ?? "",
      c.name === comparison.recommended ? "yes" : c.name === comparison.runnerUp ? "runner-up" : "",
      c.strengths.map((s) => (s.status === "partial" ? `${s.skill} (partial)` : s.skill)).join("; "), c.gaps.join("; "),
      c.security?.flagged ? c.security.summary : "", c.summary,
    ]),
  ];
  const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "careerlens-shortlist.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Decision row: ink recommendation tile beside a white runner-up tile. */
export function Recommendation({ result, cvByName }) {
  const { candidates, comparison } = result;
  const win = candidates.find((c) => c.name === comparison.recommended) || candidates[0];
  const run = candidates.find((c) => c.name === comparison.runnerUp);
  const quote = win.strengths[0]?.evidence;
  return (
    <section className="row-tiles decision" aria-label="Recommendation">
      <div className="tile ink-tile reco-tile">
        <div className="reco-head">
          <span className="reco-avatar" aria-hidden="true">{initials(win.name)}</span>
          <h2 className="grow">{win.name} <span className="pill win">Recommended</span></h2>
          <span className="reco-score"><b>{win.score}</b>/100</span>
        </div>
        {win.mustHave && <p className="reco-must">{mustLine(win.mustHave)}</p>}
        <p className="reco-why">{comparison.reasoning}</p>
        {comparison.tie && (
          <p className="tie-line"><Icon name="flag" size={15} /> Tied on score. Tie broken by: {comparison.tieBreak}</p>
        )}
        {quote && <blockquote className="reco-quote">“{quote}”<cite>{win.name}'s CV</cite></blockquote>}
        {cvByName && (
          <VerifiedBadge
            found={win.strengths.filter((s) => quoteFound(s.evidence, cvByName[win.name] || "")).length}
            total={win.strengths.length}
            source="the CV"
          />
        )}
      </div>
      <div className="tile runner-tile">
        <h2>{run ? run.name : "No runner-up"} <span className="pill">Runner-up</span></h2>
        {run && <p className="muted">Score {run.score} · {run.mustHave ? mustLine(run.mustHave) : `${run.strengths.length} evidenced strengths`}</p>}
        <div className="flip-box">
          <strong>What would change the decision</strong>
          <p>{comparison.whatWouldChangeDecision}</p>
        </div>
      </div>
    </section>
  );
}

/** Side-by-side candidate cards with a required-skill checklist (from the graph's coverage when it is ready). */
export function CandidateCards({ result, cov, cvByName }) {
  const [quotes, setQuotes] = useState(false);
  const { candidates, comparison, failures = [] } = result;
  const covFor = (name) => cov?.candidates.find((n) => norm(n.label) === norm(name));

  return (
    <section className="tile cards-tile" aria-labelledby="cmp-h">
      <div className="tile-head">
        <div>
          <h2 id="cmp-h">Side by side</h2>
          <p className="muted">Every requirement, checked for each candidate. Must-haves first; partial counts half.</p>
        </div>
        <label className="tick no-print">
          <input type="checkbox" checked={quotes} onChange={(e) => setQuotes(e.target.checked)} /> Show quotes
        </label>
      </div>
      {failures.map((f, i) => (
        <p key={i} className="warn-line" role="alert"><Icon name="alert" size={16} /> <b>{f.name}</b> could not be evaluated: {f.error}</p>
      ))}
      <ol className="cand-cards">
        {candidates.map((c, i) => {
          const win = c.name === comparison.recommended;
          const node = covFor(c.name);
          const met = node ? cov.requirements.filter((r) => cov.hasReq(node.id, r.id)).length : null;
          const cv = cvByName?.[c.name] || "";
          return (
            <li key={c.name} className={`cand ${win ? "is-win" : ""}`}>
              <div className="cand-head">
                <span className="cand-rank">{i + 1}</span>
                <div className="grow">
                  <strong className="cand-name">{c.name}</strong>
                  <span className="cand-sub">
                    {win ? "Recommended" : c.name === comparison.runnerUp ? "Runner-up" : `${c.strengths.length} evidenced strength${c.strengths.length === 1 ? "" : "s"}`}
                  </span>
                </div>
                <span className="cand-score"><b>{c.score}</b><span>/100</span></span>
              </div>
              <div className="meter" role="meter" aria-valuenow={c.score} aria-valuemin={0} aria-valuemax={100} aria-label={`${c.name} score`}>
                <span style={{ width: `${c.score}%` }} />
              </div>

              {c.security?.flagged && (
                <details className="flag-box">
                  <summary><span className="flag-badge"><Icon name="shield" size={13} /> Flagged</span> See removed lines</summary>
                  <p className="small">{c.security.summary}</p>
                  <Findings report={c.security} />
                </details>
              )}

              {c.breakdown?.length ? (
                <>
                  <p className="cand-met">{mustLine(c.mustHave)}</p>
                  <ul className="checklist">
                    {[...c.breakdown].sort((a, b) => (a.priority === b.priority ? 0 : a.priority === "must" ? -1 : 1)).map((b) => (
                      <li key={b.id} className={b.status === "met" ? "ok" : b.status === "partial" ? "part" : "no"}>
                        <span className="ck" aria-hidden="true"><Icon name={b.status === "met" ? "check" : b.status === "partial" ? "minus" : "x"} size={12} /></span>
                        <span className="grow">{b.skill}{b.priority !== "must" && <span className="muted small"> · nice</span>}</span>
                        {b.status === "partial" && <span className="tag partial">Partial</span>}
                        <span className="sr-only">{b.status === "met" ? " (has it)" : b.status === "partial" ? " (partly)" : " (missing)"}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : node ? (
                <>
                  <p className="cand-met">{met} of {cov.requirements.length} required skills</p>
                  <ul className="checklist">
                    {cov.requirements.map((r) => {
                      const ok = cov.hasReq(node.id, r.id);
                      return (
                        <li key={r.id} className={ok ? "ok" : "no"}>
                          <span className="ck" aria-hidden="true"><Icon name={ok ? "check" : "x"} size={12} /></span>
                          {r.label}
                          <span className="sr-only">{ok ? " (has it)" : " (missing)"}</span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <ul className="checklist">
                  {c.strengths.map((s) => (
                    <li key={s.skill} className={s.status === "partial" ? "part" : "ok"}><span className="ck" aria-hidden="true"><Icon name="check" size={12} /></span>{s.skill}<span className="sr-only"> (has it)</span></li>
                  ))}
                  {c.gaps.map((g) => (
                    <li key={g} className="no"><span className="ck" aria-hidden="true"><Icon name="x" size={12} /></span>{g}<span className="sr-only"> (missing)</span></li>
                  ))}
                </ul>
              )}

              {c.otherSkills?.length > 0 && (
                <p className="also"><span className="muted">Also brings:</span> {c.otherSkills.map((o) => o.skill).join(", ")}</p>
              )}

              {quotes && (
                <div className="cand-quotes">
                  <p className="muted small">{c.summary}</p>
                  {c.strengths.map((s, j) => (
                    <blockquote key={j} className="quote have">
                      <b>{s.skill}</b> “{s.evidence}”
                      {s.status === "partial" && <span className="tag partial">Partial</span>}
                      {cv && !quoteFound(s.evidence, cv) && <span className="tag neutral">Paraphrased</span>}
                    </blockquote>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
