export default function Roadmap({ roadmap = [], timeframe }) {
  return (
    <div>
      <h3>🗺 Upskilling roadmap{timeframe ? ` — ${timeframe}` : ""}</h3>
      <div className="timeline">
        {roadmap.map((r, i) => (
          <div className="step" key={i}>
            <div className="dot">{i + 1}</div>
            <div className="card">
              <div className="period">{r.period}</div>
              <h4>{r.focus}</h4>
              <ul>{r.goals.map((g, j) => <li key={j}>{g}</li>)}</ul>
              {r.resources?.length > 0 && (
                <div className="small"><b>Resources:</b> {r.resources.join(" · ")}</div>
              )}
              <div className="outcome">🎯 {r.outcome}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
