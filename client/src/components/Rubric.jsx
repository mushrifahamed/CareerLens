import Icon from "./Icon.jsx";

const STATUS = {
  met: { label: "Met", cls: "met" },
  partial: { label: "Partial", cls: "partial" },
  missing: { label: "Missing", cls: "missing" },
};
const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** "Must = 3, nice = 1; met = 1, partial = 0.5": the rule, from the server's `scoring` block when it sent one. */
export function formula(scoring) {
  const w = scoring?.weights || { must: 3, nice: 1 };
  const c = scoring?.credit || { met: 1, partial: 0.5, missing: 0 };
  return `Must-have = ${w.must} points, nice-to-have = ${w.nice}. Met earns them in full, partial earns ${c.partial * 100}%, missing earns nothing. Score = points earned ÷ points possible.`;
}

export const mustLine = (m) =>
  m ? `${m.met}/${m.total} must-haves met${m.partial ? ` · ${m.partial} partial` : ""}` : "";

/**
 * The requirements the AI read from the job description. Must-haves are solid, nice-to-haves outlined;
 * pass `coverage` (requirement id -> number of candidates who have it) to dash the ones nobody has.
 */
export function RequirementChips({ requirements = [], coverage, total }) {
  if (!requirements.length) return null;
  const must = requirements.filter((r) => r.priority === "must").length;
  const nobody = coverage ? requirements.filter((r) => !coverage[r.id]).length : 0;
  return (
    <div className="req-row">
      <ul className="req-chips" aria-label="Requirements read from the job description">
        {requirements.map((r) => {
          const n = coverage?.[r.id];
          const missing = coverage && !n;
          const tip = [r.detail, coverage && `${n || 0} of ${total} candidate${total === 1 ? "" : "s"} ${n === 1 ? "has" : "have"} this`].filter(Boolean).join(" · ");
          return (
            <li key={r.id} className={`req ${r.priority === "must" ? "" : "req-nice"} ${missing ? "req-missing" : ""}`} title={tip || undefined}>
              {r.skill}
              <span className="sr-only">{r.priority === "must" ? " (must-have)" : " (nice to have)"}{missing ? ", no candidate has it" : ""}</span>
            </li>
          );
        })}
      </ul>
      <span className="hint">
        {must} must-have{must === 1 ? "" : "s"} (solid), {requirements.length - must} nice to have (outlined)
        {nobody > 0 && <>; dashed: no candidate has it</>}
      </span>
    </div>
  );
}

/** One row per requirement: priority, status, the CV quote behind it, and the points it earned. */
export function ScoreBreakdown({ breakdown = [], mustHave, scoring, score, title = "How the score was built", id = "bd-h", children }) {
  if (!breakdown.length) return null;
  const earned = breakdown.reduce((s, b) => s + b.points, 0);
  const possible = breakdown.reduce((s, b) => s + b.weight, 0);
  const rows = [...breakdown].sort((a, b) => (a.priority === b.priority ? 0 : a.priority === "must" ? -1 : 1));
  return (
    <section className="tile breakdown-tile" aria-labelledby={id}>
      <div className="tile-head">
        <div>
          <h2 id={id}>{title}</h2>
          <p className="muted">{formula(scoring)}</p>
        </div>
        {mustHave && <span className="must-sum">{mustLine(mustHave)}</span>}
      </div>
      {children}
      <div className="table-scroll">
        <table className="rubric">
          <caption className="sr-only">Score breakdown, one row per requirement</caption>
          <thead>
            <tr>
              <th scope="col">Requirement</th>
              <th scope="col">Status</th>
              <th scope="col">Evidence from the CV</th>
              <th scope="col" className="num">Points</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id} className={`is-${b.status}`}>
                <th scope="row">
                  <span className="rb-skill">{b.skill}</span>
                  <span className={`tag ${b.priority === "must" ? "must" : "nice"}`}>{b.priority === "must" ? "Must" : "Nice"}</span>
                </th>
                <td><span className={`tag ${STATUS[b.status]?.cls || "neutral"}`}>{STATUS[b.status]?.label || b.status}</span></td>
                <td className="rb-evidence">
                  <div>
                    {b.evidence ? <q>{b.evidence}</q> : null}
                    {b.note && <span className="muted small">{b.note}</span>}
                  </div>
                </td>
                <td className="num"><b>{fmt(b.points)}</b><span className="muted"> / {b.weight}</span></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={3}>Total {score != null && <span className="muted">· {fmt(earned)} ÷ {possible} = {score}/100</span>}</th>
              <td className="num"><b>{fmt(earned)}</b><span className="muted"> / {possible}</span></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

/** The lines the guard removed, listed so a person can judge them. */
export function Findings({ report }) {
  if (!report?.findings?.length && !report?.hiddenChars) return null;
  return (
    <ul className="findings">
      {(report.findings || []).map((f, i) => (
        <li key={i}>
          <span className="f-line">Line {f.line}</span>
          <span className="f-label">{f.label}</span>
          <q>{f.excerpt}</q>
        </li>
      ))}
      {report.hiddenChars > 0 && (
        <li><span className="f-line">Hidden</span><span className="f-label">{report.hiddenChars} invisible character{report.hiddenChars === 1 ? "" : "s"} removed</span></li>
      )}
    </ul>
  );
}

/**
 * Banner for prompt-injection attempts. `items` = [{ who, report }] where report is the server's
 * { flagged, summary, findings, hiddenChars }. Flags never change a score; they are reported, not hidden.
 */
export function SecurityNotice({ items = [], title }) {
  const flagged = items.filter((x) => x.report?.flagged);
  if (!flagged.length) return null;
  return (
    <section className="tile sec-tile" role="alert">
      <div className="sec-head">
        <span className="sec-icon" aria-hidden="true"><Icon name="shield" size={20} /></span>
        <div className="grow">
          <h3>{title || "Lines aimed at the AI were found and removed"}</h3>
          <p>The score was worked out without them. A flag never changes a score; it is shown here so a person can judge it.</p>
        </div>
      </div>
      {flagged.map(({ who, report }) => (
        <details key={who} className="sec-item" open={flagged.length === 1}>
          <summary><b>{who}</b>: {report.summary}</summary>
          <Findings report={report} />
        </details>
      ))}
    </section>
  );
}
