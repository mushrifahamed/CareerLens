const color = (s) => (s >= 75 ? "#16a34a" : s >= 50 ? "#f59e0b" : "#dc2626");

export default function CandidateRanking({ result }) {
  const { candidates, comparison, failures = [] } = result;
  return (
    <div>
      <div className="card recommend">
        <h3>🏆 Recommended: {comparison.recommended}</h3>
        <p>{comparison.reasoning}</p>
        {comparison.runnerUp && comparison.runnerUp !== "None" && (
          <p className="small"><b>🥈 Runner-up:</b> {comparison.runnerUp}</p>
        )}
        <p className="small"><b>What would change the decision:</b> {comparison.whatWouldChangeDecision}</p>
      </div>
      {failures.map((f, i) => (
        <div key={i} className="errorbox"><div>⚠ {f.name} could not be evaluated: {f.error}</div></div>
      ))}
      {candidates.map((c, i) => {
        const isRec = c.name === comparison.recommended;
        return (
          <div key={c.name} className={`card cand ${isRec ? "rec" : ""}`}>
            <div className="row between">
              <h4>#{i + 1} {c.name} {isRec && <span className="badge high">recommended</span>}</h4>
              <b style={{ color: color(c.score) }}>{c.score}/100</b>
            </div>
            <div className="bar"><div style={{ width: `${c.score}%`, background: color(c.score) }} /></div>
            <p className="small">{c.summary}</p>
            <div className="two-col">
              <div>
                <b className="small">Strengths (with evidence)</b>
                {c.strengths.map((s, j) => (
                  <div key={j} className="item"><b>{s.skill}</b><div className="quote">“{s.evidence}”</div></div>
                ))}
              </div>
              <div>
                <b className="small">Gaps</b>
                <ul>{c.gaps.map((g, j) => <li key={j}>{g}</li>)}</ul>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
