import { useEffect, useState } from "react";
import Icon from "./Icon.jsx";

/** Reliability states (canvas: "Reliability states"): LOADING, then SLOW MODEL after `slowAfter` seconds. */
export default function Loader({ title = "Analysing…", stages = ["Working"], onCancel, slowAfter = 25, compact }) {
  const [s, setS] = useState(0);
  const [snooze, setSnooze] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const stage = Math.min(stages.length - 1, Math.floor(s / 4));
  const pct = Math.min(92, Math.round(((stage + 0.5) / stages.length) * 100));
  const slow = s >= slowAfter + snooze;

  if (slow)
    return (
      <div className="tile state state-slow" role="status" aria-live="polite">
        <h3>Still working · {s}s</h3>
        <p>Long CVs can take up to two minutes, and invalid replies are retried automatically. Your inputs are kept, so nothing is lost.</p>
        <div className="state-actions">
          <button className="btn quiet" onClick={() => setSnooze(s - slowAfter + 30)}>Keep waiting</button>
          {onCancel && <button className="btn link" onClick={onCancel}>Cancel</button>}
        </div>
      </div>
    );

  return (
    <div className={`tile state state-loading ${compact ? "compact" : ""}`} role="status" aria-live="polite">
      <div className="row between">
        <h3>{title}</h3>
        <span className="elapsed">{s}s</span>
      </div>
      <ol className="stage-list">
        {stages.map((st, i) => (
          <li key={st} className={i < stage ? "done" : i === stage ? "now" : ""}>
            {i < stage ? (
              <Icon name="check" size={16} />
            ) : i === stage ? (
              <svg width="16" height="16" viewBox="0 0 24 24" className="spin" aria-hidden="true">
                <circle cx="12" cy="12" r="9" fill="none" stroke="#FFB27F" strokeWidth="3" />
                <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="#FF5F00" strokeWidth="3" strokeLinecap="round" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="8" fill="none" stroke="#B4BAC3" strokeWidth="2.5" />
              </svg>
            )}
            {st}
          </li>
        ))}
      </ol>
      <div className="meter"><span style={{ width: `${pct}%` }} /></div>
      {onCancel && <button className="btn link self-start" onClick={onCancel}>Cancel</button>}
    </div>
  );
}
