import { useEffect, useState } from "react";
import Icon from "./Icon.jsx";

const isUrl = (s) => /^https?:\/\//i.test(s.trim());
const host = (s) => {
  try {
    return new URL(s).hostname.replace(/^www\./, "");
  } catch {
    return s;
  }
};
const words = (s) => String(s).toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 2);
const RANK = { high: 0, medium: 1, low: 2 };

/** Tag each step by the most important gap it closes, else PORTFOLIO. */
function tagFor(step, gaps) {
  const text = `${step.focus} ${step.goals?.join(" ")}`.toLowerCase();
  const hit = gaps.filter((g) => words(g.skill).some((w) => text.includes(w))).sort((a, b) => RANK[a.importance] - RANK[b.importance])[0];
  if (!hit) return { label: "Portfolio", cls: "port" };
  return { high: { label: "Required", cls: "req" }, medium: { label: "Important", cls: "imp" }, low: { label: "Nice to have", cls: "nice" } }[hit.importance] || { label: "Portfolio", cls: "port" };
}

export default function Roadmap({ roadmap = [], timeframe, gaps = [] }) {
  const [done, setDone] = useState({});
  useEffect(() => setDone({}), [roadmap]);
  const completed = Object.values(done).filter(Boolean).length;
  const weekly = /week/i.test(timeframe || roadmap[0]?.period || "");

  return (
    <section className="tile plan-tile" aria-labelledby="rm-h">
      <div className="tile-head">
        <div>
          <h2 id="rm-h">Your {timeframe} plan</h2>
          <p className="muted">{weekly ? "Week by week." : "Month by month."} Biggest gaps first. Tick steps off as you go.</p>
        </div>
        <div className="row gap-s wrap no-print">
          <span className="count-pill" aria-live="polite">{completed} of {roadmap.length} done</span>
          <button className="btn quiet" onClick={() => window.print()}><Icon name="download" size={16} /> Download PDF</button>
        </div>
      </div>
      <ol className="plan-cols">
        {roadmap.map((r, i) => {
          const tag = tagFor(r, gaps);
          return (
            <li key={i} className={`plan-col bar-${tag.cls} ${done[i] ? "is-done" : ""}`}>
              <div className="item-top">
                <span className="plan-period">{r.period}</span>
                <span className={`tag ${tag.cls}`}>{tag.label}</span>
              </div>
              <strong className="plan-focus">{r.focus}</strong>
              <p className="plan-outcome">{r.outcome}</p>
              {r.goals?.length > 0 && (
                <ul className="plan-goals">{r.goals.map((g, j) => <li key={j}>{g}</li>)}</ul>
              )}
              {r.resources?.length > 0 && (
                <p className="plan-res">
                  Free:{" "}
                  {r.resources.map((res, j) => (
                    <span key={j}>
                      {j > 0 && " · "}
                      {isUrl(res) ? <a href={res} target="_blank" rel="noreferrer">{host(res)}</a> : res}
                    </span>
                  ))}
                </p>
              )}
              <label className="tick no-print">
                <input type="checkbox" checked={!!done[i]} onChange={(e) => setDone((d) => ({ ...d, [i]: e.target.checked }))} />
                Done
              </label>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
