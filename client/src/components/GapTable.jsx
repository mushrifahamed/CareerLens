export default function GapTable({ matches = [], gaps = [] }) {
  return (
    <div className="two-col">
      <div className="card good">
        <h3>✅ What You Have ({matches.length})</h3>
        {matches.length === 0 && <div className="muted">No matching skills found.</div>}
        {matches.map((m, i) => (
          <div key={i} className="item">
            <b>{m.skill}</b>
            <div className="quote">“{m.evidence}”</div>
          </div>
        ))}
      </div>
      <div className="card bad">
        <h3>❌ What You Haven't ({gaps.length})</h3>
        {gaps.length === 0 && <div className="muted">No gaps found. Nice!</div>}
        {gaps.map((g, i) => (
          <div key={i} className="item">
            <b>{g.skill}</b> <span className={`badge ${g.importance}`}>{g.importance}</span>
            <div className="small">{g.reason}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
