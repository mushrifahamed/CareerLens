import { useMemo, useRef, useEffect, useState } from "react";
import ForceGraph2D from "react-force-graph-2d";
import Icon from "./Icon.jsx";
import { initials } from "./CandidateRanking.jsx";

// B1 Storm: matte black carries "has", safety orange (deepened for contrast) carries "missing"
const INK = "#141416";
const EMERALD = "#141416";
const ORANGE = "#D14E00";
const MUTED = "#55585E";
const DANGER = "#B42318"; // error red, used only for CVs flagged for manipulating the AI
const idOf = (x) => (typeof x === "object" ? x.id : x);

/** Which required skills each candidate has (shared by the graph, matrix, ranking table and summary chips). */
export function coverage(graph) {
  if (!graph) return null;
  // "has" edges carry strength "met" or "partial"
  const has = new Map(graph.edges.filter((e) => e.relation === "has").map((e) => [`${idOf(e.source)}|${idOf(e.target)}`, e.strength || "met"]));
  const candidates = graph.nodes.filter((n) => n.type === "candidate");
  const requirements = graph.nodes.filter((n) => n.type === "requirement");
  const hasReq = (cid, rid) => has.has(`${cid}|${rid}`);
  const strength = (cid, rid) => has.get(`${cid}|${rid}`) || null;
  return { candidates, requirements, hasReq, strength };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export default function SkillGraph({ graph, recommended }) {
  const wrap = useRef();
  const fg = useRef();
  const [width, setWidth] = useState(800);
  // on a phone the graph has to shrink to fit; open on the table there, the graph is one tap away
  const [view, setView] = useState(() => (window.innerWidth < 720 ? "table" : "graph"));
  const [focus, setFocus] = useState("all");
  const [showMissing, setShowMissing] = useState(true);
  const cov = useMemo(() => coverage(graph), [graph]);
  const N = cov.candidates.length;
  const { candidates, requirements, hasReq, strength } = cov;
  const anyPartial = graph.edges.some((e) => e.strength === "partial");
  const anyFlagged = candidates.some((c) => c.flagged);

  // open on the recommended candidate, so their gaps are the first thing the graph shows
  useEffect(() => {
    const n = recommended && candidates.find((c) => c.label.trim().toLowerCase() === recommended.trim().toLowerCase());
    setFocus(n ? n.id : "all");
  }, [recommended, cov]); // eslint-disable-line react-hooks/exhaustive-deps

  const data = useMemo(() => {
    const owned = new Set(graph.edges.filter((e) => e.relation === "has").map((e) => idOf(e.target)));
    const links = graph.edges.map((e) => ({ ...e, source: idOf(e.source), target: idOf(e.target) }));
    for (const c of candidates) for (const r of requirements) if (!hasReq(c.id, r.id)) links.push({ source: c.id, target: r.id, relation: "missing" });
    return { nodes: graph.nodes.map((n) => ({ ...n, missing: n.type === "requirement" && !owned.has(n.id) })), links };
  }, [graph, cov]); // eslint-disable-line react-hooks/exhaustive-deps

  // "missing" links are drawn but must not pull the layout
  useEffect(() => {
    const deg = {};
    for (const l of data.links)
      if (l.relation !== "missing") {
        deg[l.source] = (deg[l.source] || 0) + 1;
        deg[l.target] = (deg[l.target] || 0) + 1;
      }
    fg.current?.d3Force("link")?.strength((l) => (l.relation === "missing" ? 0 : 1 / Math.min(deg[idOf(l.source)] || 1, deg[idOf(l.target)] || 1)));
    // cap the repulsion range so loose chains (a candidate's extra skills and their domain) don't drift off
    fg.current?.d3Force("charge")?.strength(-480).distanceMax?.(320);
    // keep requirement pills from sitting on top of each other (simple pairwise collide, no extra package)
    let nodes = [];
    const collide = (alpha) => {
      for (let i = 0; i < nodes.length; i++)
        for (let j = i + 1; j < nodes.length; j++) {
          const p = nodes[i], q = nodes[j];
          const min = (p.type === "requirement" ? 60 : 24) + (q.type === "requirement" ? 60 : 24);
          const dx = q.x - p.x, dy = (q.y - p.y) * 2, d = Math.hypot(dx, dy) || 1;
          if (d < min) {
            const k = ((min - d) / d) * Math.max(alpha, 0.2) * 0.6;
            p.vx -= dx * k; p.vy -= (dy / 2) * k; q.vx += dx * k; q.vy += (dy / 2) * k;
          }
        }
    };
    collide.initialize = (n) => (nodes = n);
    fg.current?.d3Force("collide", collide);
    // weak pull to the centre; zoom-to-fit frames every node, so one outlier would shrink the whole graph
    let all = [];
    const gravity = (alpha) => {
      for (const n of all) {
        n.vx -= n.x * 0.06 * alpha;
        n.vy -= n.y * 0.09 * alpha;
      }
    };
    gravity.initialize = (n) => (all = n);
    fg.current?.d3Force("gravity", gravity);
    fg.current?.d3Force("link")?.distance((l) => (l.relation === "has" || l.relation === "requires" ? 70 : 45));
    fg.current?.d3ReheatSimulation();
  }, [data, view]);

  useEffect(() => {
    const update = () => wrap.current && setWidth(wrap.current.clientWidth);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [view]);


  useEffect(() => {
    const t = setTimeout(() => fg.current?.zoomToFit(300, 64), 150);
    return () => clearTimeout(t);
  }, [width]);

  const related = useMemo(() => {
    if (focus === "all") return null;
    const s = new Set([focus]);
    for (const l of data.links) if (idOf(l.source) === focus) s.add(idOf(l.target));
    return s;
  }, [focus, data]);

  const linkVisible = (l) => (l.relation === "missing" ? showMissing && (focus === "all" || idOf(l.source) === focus) : true);
  const active = (l) => !related || idOf(l.source) === focus;

  // summary chips under the graph: most-missing and best-covered requirements
  const counts = requirements
    .map((r) => ({ r, n: candidates.filter((c) => hasReq(c.id, r.id)).length }))
    .sort((a, b) => a.n - b.n);

  const summary = counts.filter((x) => x.n < N).slice(0, 3);

  return (
    <section className="tile graph-tile" aria-labelledby="graph-h">
      <div className="tile-head">
        <h2 id="graph-h">Skill Knowledge Graph</h2>
        <div className="legend">
          <span><svg width="28" height="8" aria-hidden="true"><line x1="0" y1="4" x2="28" y2="4" stroke={EMERALD} strokeWidth="2.5" /></svg>Has skill</span>
          {anyPartial && <span><svg width="28" height="8" aria-hidden="true"><line x1="0" y1="4" x2="28" y2="4" stroke={EMERALD} strokeWidth="2" strokeDasharray="2 3" /></svg>Partly</span>}
          <span><svg width="28" height="8" aria-hidden="true"><line x1="0" y1="4" x2="28" y2="4" stroke={ORANGE} strokeWidth="2" strokeDasharray="5 4" /></svg>Missing required skill</span>
          <span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="6" fill={INK} /></svg>Candidate</span>
          <span><svg width="22" height="14" aria-hidden="true"><rect x="1" y="1" width="20" height="12" rx="6" fill="#fff" stroke={INK} strokeWidth="2.5" /></svg>Must-have</span>
          <span><svg width="22" height="14" aria-hidden="true"><rect x="1" y="1" width="20" height="12" rx="6" fill="#fff" stroke={INK} strokeWidth="1" /></svg>Nice to have</span>
          {anyFlagged && <span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill={INK} stroke={DANGER} strokeWidth="2.5" /></svg>Flagged CV</span>}
        </div>
      </div>

      <div className="graph-toolbar">
        <div className="seg" role="group" aria-label="Graph view">
          <button aria-pressed={view === "graph"} className={view === "graph" ? "on" : ""} onClick={() => setView("graph")}><Icon name="graph" size={14} /> Graph</button>
          <button aria-pressed={view === "matrix"} className={view === "matrix" ? "on" : ""} onClick={() => setView("matrix")}><Icon name="grid" size={14} /> Coverage table</button>
        </div>
        {view === "graph" && (
          <div className="row gap-s wrap">
            <div className="focus-chips" role="group" aria-label="Focus on a candidate">
              <button className={`fchip ${focus === "all" ? "on" : ""}`} aria-pressed={focus === "all"} onClick={() => setFocus("all")}>All</button>
              {candidates.map((c) => (
                <button key={c.id} className={`fchip ${focus === c.id ? "on" : ""}`} aria-pressed={focus === c.id} onClick={() => setFocus(c.id)}>{c.label}</button>
              ))}
            </div>
            <label className="check">
              <input type="checkbox" checked={showMissing} onChange={(e) => setShowMissing(e.target.checked)} /> Show missing links
            </label>
          </div>
        )}
      </div>

      {view === "graph" ? (
        <div ref={wrap} className="graphwrap">
          <ForceGraph2D
            ref={fg}
            width={width}
            height={480}
            graphData={data}
            backgroundColor="rgba(0,0,0,0)"
            cooldownTicks={140}
            onEngineStop={() => fg.current?.zoomToFit(400, 64)}
            nodeLabel={(n) =>
              n.type === "candidate"
                ? `${n.label}${n.score != null ? ` · ${n.score}/100` : ""}${n.flagged ? " · flagged: lines aimed at the AI were removed" : ""}`
                : n.type === "requirement"
                  ? `${n.label} · ${n.priority === "nice" ? "nice to have" : "must-have"} · ${n.coverage ?? candidates.filter((c) => hasReq(c.id, n.id)).length} of ${N} candidate${N === 1 ? "" : "s"} ${(n.coverage ?? 0) === 1 ? "has" : "have"} this`
                  : `${n.label} · ${n.type}`
            }
            onNodeClick={(n) => n.type === "candidate" && setFocus((f) => (f === n.id ? "all" : n.id))}
            linkVisibility={linkVisible}
            linkColor={(l) => (!active(l) ? "rgba(180,186,195,.35)" : l.relation === "missing" ? ORANGE : l.relation === "has" ? EMERALD : "#B4BAC3")}
            linkWidth={(l) => (l.relation === "has" ? (l.strength === "partial" ? 2 : 2.5) : l.relation === "missing" ? 2 : 1)}
            linkLineDash={(l) => (l.relation === "missing" ? [6, 5] : l.strength === "partial" ? [2, 3] : l.relation === "related_to" ? [2, 3] : null)}
            nodeCanvasObject={(node, ctx, scale) => {
              const dim = related && !related.has(node.id);
              ctx.globalAlpha = dim ? 0.15 : 1;
              const font = (px, w = 600) => `${w} ${px / scale}px Inter, system-ui, sans-serif`;
              if (node.type === "candidate") {
                const r = 14;
                ctx.beginPath();
                ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
                ctx.fillStyle = INK;
                ctx.fill();
                if (node.flagged) {
                  ctx.lineWidth = 3;
                  ctx.strokeStyle = DANGER;
                  ctx.stroke();
                }
                if (focus === node.id) {
                  ctx.beginPath();
                  ctx.arc(node.x, node.y, node.flagged ? r + 3.5 : r, 0, 2 * Math.PI);
                  ctx.lineWidth = 4;
                  ctx.strokeStyle = "#FF5F00";
                  ctx.stroke();
                }
                ctx.fillStyle = "#fff";
                ctx.font = `700 ${10}px Inter, sans-serif`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(initials(node.label), node.x, node.y + 0.5);
                ctx.fillStyle = INK;
                ctx.font = font(12, 700);
                ctx.fillText(node.score != null ? `${node.label} · ${node.score}` : node.label, node.x, node.y + r + 9 / scale + 4);
              } else if (node.type === "requirement") {
                const must = node.priority !== "nice";
                ctx.font = must ? font(13, 750) : font(12, 500);
                const w = ctx.measureText(node.label).width + (must ? 20 : 16) / scale;
                const h = (must ? 26 : 22) / scale;
                const gapForFocus = related && !hasReq(focus, node.id);
                roundRect(ctx, node.x - w / 2, node.y - h / 2, w, h, 11 / scale);
                ctx.fillStyle = node.missing || gapForFocus ? "#FFE8D9" : "#fff";
                ctx.fill();
                if (node.missing || gapForFocus) ctx.setLineDash([4 / scale, 3 / scale]);
                ctx.lineWidth = (must ? 2.5 : 1) / scale;
                ctx.strokeStyle = node.missing || gapForFocus ? ORANGE : INK;
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = node.missing || gapForFocus ? "#A63E00" : INK;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(node.label, node.x, node.y + 0.5);
              } else {
                const r = node.type === "domain" ? 4 : 5;
                ctx.beginPath();
                ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
                ctx.fillStyle = node.type === "domain" ? "#9A9EA5" : "#6B6E74";
                ctx.fill();
                ctx.fillStyle = MUTED;
                ctx.font = font(10, node.type === "domain" ? 700 : 500);
                ctx.textAlign = "center";
                ctx.textBaseline = "alphabetic";
                ctx.fillText(node.type === "domain" ? node.label.toUpperCase() : node.label, node.x, node.y + r + 11 / scale);
              }
              ctx.globalAlpha = 1;
            }}
            nodePointerAreaPaint={(node, color, ctx) => {
              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.arc(node.x, node.y, node.type === "requirement" ? 14 : 12, 0, 2 * Math.PI);
              ctx.fill();
            }}
          />
        </div>
      ) : (
        <div className="table-scroll">
          <table className="matrix">
            <caption className="sr-only">Required skills covered by each candidate</caption>
            <thead>
              <tr>
                <th scope="col">Required skill</th>
                {candidates.map((c) => <th key={c.id} scope="col">{c.label}</th>)}
                <th scope="col">Covered by</th>
              </tr>
            </thead>
            <tbody>
              {requirements.map((r) => {
                const n = candidates.filter((c) => hasReq(c.id, r.id)).length;
                const part = candidates.filter((c) => strength(c.id, r.id) === "partial").length;
                return (
                  <tr key={r.id} className={n === 0 ? "row-missing" : ""}>
                    <th scope="row">{r.label}{r.priority === "nice" && <span className="muted small"> · nice</span>}</th>
                    {candidates.map((c) => {
                      const st = strength(c.id, r.id);
                      return st === "met" ? (
                        <td key={c.id} className="yes"><Icon name="check" size={16} label="has" /></td>
                      ) : st === "partial" ? (
                        <td key={c.id} className="part"><Icon name="minus" size={16} label="partly" /></td>
                      ) : (
                        <td key={c.id} className="no"><Icon name="x" size={16} label="missing" /></td>
                      );
                    })}
                    <td className="small">{n} of {N}{part > 0 && ` (${part} partly)`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="graph-summary">
        {summary.map(({ r, n }) => (
          <span key={r.id} className="sum bad"><strong>{r.label}</strong> missing in {N - n} of {N}</span>
        ))}
        {counts.filter((x) => x.n === N).slice(0, 2).map(({ r }) => (
          <span key={r.id} className="sum good"><strong>{r.label}</strong> covered by all {N}</span>
        ))}
      </div>
    </section>
  );
}
