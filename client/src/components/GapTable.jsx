import { useState } from "react";
import Icon from "./Icon.jsx";
import { quoteFound } from "../api.js";

const ORDER = { high: 0, medium: 1, low: 2 };
export const GAP_TAG = {
  high: { label: "Required", cls: "req" },
  medium: { label: "Important", cls: "imp" },
  low: { label: "Nice to have", cls: "nice" },
};

export default function GapTable({ matches = [], gaps = [], cvText = "" }) {
  const [filter, setFilter] = useState("all");
  const sorted = [...gaps].sort((a, b) => (ORDER[a.importance] ?? 3) - (ORDER[b.importance] ?? 3));
  const shown = filter === "all" ? sorted : sorted.filter((g) => g.importance === filter);
  const levels = ["high", "medium", "low"].filter((l) => gaps.some((g) => g.importance === l));

  return (
    <section className="pair">
      <div className="tile list-tile" aria-labelledby="have-h">
        <h3 id="have-h" className="list-title">
          <span className="badge have"><Icon name="check" size={16} /></span> What you have <span className="n">{matches.length}</span>
        </h3>
        {matches.length === 0 && <p className="muted">No matching skills found yet.</p>}
        {matches.map((m, i) => {
          const ok = !cvText || quoteFound(m.evidence, cvText);
          return (
            <div key={i} className="item">
              <div className="item-top">
                <strong>{m.skill}</strong>
                {!ok && <span className="tag neutral" title="Not found word-for-word in your CV">Paraphrased</span>}
              </div>
              <blockquote className="quote have">“{m.evidence}”<cite>CV</cite></blockquote>
            </div>
          );
        })}
      </div>

      <div className="tile list-tile" aria-labelledby="gap-h">
        <h3 id="gap-h" className="list-title">
          <span className="badge gap"><Icon name="x" size={14} /></span> What you haven't <span className="n">{gaps.length}</span>
        </h3>
        {levels.length > 1 && (
          <div className="filters" role="group" aria-label="Filter gaps by priority">
            {["all", ...levels].map((l) => (
              <button key={l} className={filter === l ? "on" : ""} aria-pressed={filter === l} onClick={() => setFilter(l)}>
                {l === "all" ? `All ${gaps.length}` : `${GAP_TAG[l].label} ${gaps.filter((g) => g.importance === l).length}`}
              </button>
            ))}
          </div>
        )}
        {gaps.length === 0 && <p className="muted">No gaps found. You're a strong fit.</p>}
        {gaps.some((g) => g.status === "partial") && (
          <p className="hint">Partial: your CV shows some of it, so it counts half. The quote says where.</p>
        )}
        {shown.map((g, i) => {
          const partial = g.status === "partial";
          return (
            <div key={i} className={`item item-gap ${partial ? "is-partial" : ""}`}>
              <div className="item-top">
                <strong>{g.skill}</strong>
                <span className="item-tags">
                  {partial && <span className="tag partial" title="Some of this is in your CV; it counts half">Partial</span>}
                  <span className={`tag ${GAP_TAG[g.importance]?.cls || "neutral"}`}>{GAP_TAG[g.importance]?.label || g.importance}</span>
                </span>
              </div>
              {partial && g.evidence && (
                <blockquote className="quote have">“{g.evidence}”<cite>CV, counts half</cite></blockquote>
              )}
              <p className="gap-why">{g.reason}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
