import { useMemo, useRef, useEffect, useState } from "react";
import ForceGraph2D from "react-force-graph-2d";

const COLORS = { candidate: "#2563eb", skill: "#16a34a", requirement: "#f59e0b", domain: "#7c3aed" };

export default function SkillGraph({ graph }) {
  const wrap = useRef();
  const fg = useRef();
  const [width, setWidth] = useState(800);

  useEffect(() => {
    const update = () => wrap.current && setWidth(wrap.current.clientWidth);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const data = useMemo(() => {
    // map: requirement id -> owned by someone? (server flags `missing`, recompute defensively)
    const owned = new Set(graph.edges.filter((e) => e.relation === "has").map((e) => e.target));
    return {
      nodes: graph.nodes.map((n) => ({ ...n, missing: n.type === "requirement" && !owned.has(n.id) })),
      links: graph.edges.map((e) => ({ ...e })),
    };
  }, [graph]);

  useEffect(() => {
    const t = setTimeout(() => fg.current?.zoomToFit(400, 40), 800);
    return () => clearTimeout(t);
  }, [data]);

  return (
    <div>
      <div className="legend">
        {Object.entries(COLORS).map(([k, c]) => (
          <span key={k}><i style={{ background: c }} /> {k}</span>
        ))}
        <span><i className="missing" /> missing requirement (nobody has it)</span>
        <span><i style={{ background: "#16a34a", borderRadius: 0, height: 3 }} /> has</span>
      </div>
      <div ref={wrap} className="graphwrap">
        <ForceGraph2D
          ref={fg}
          width={width}
          height={520}
          graphData={data}
          nodeRelSize={6}
          linkColor={(l) => (l.relation === "has" ? "#16a34a" : "#9ca3af")}
          linkWidth={(l) => (l.relation === "has" ? 2.5 : 1)}
          linkLineDash={(l) => (l.relation === "related_to" ? [4, 3] : null)}
          nodeCanvasObject={(node, ctx, scale) => {
            const r = node.type === "candidate" ? 9 : 6;
            ctx.beginPath();
            ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
            if (node.missing) {
              ctx.fillStyle = "#fee2e2";
              ctx.fill();
              ctx.setLineDash([3, 2]);
              ctx.strokeStyle = "#dc2626";
              ctx.lineWidth = 2;
              ctx.stroke();
              ctx.setLineDash([]);
            } else {
              ctx.fillStyle = COLORS[node.type] || "#6b7280";
              ctx.fill();
            }
            const fs = 11 / scale;
            ctx.font = `${fs}px sans-serif`;
            ctx.textAlign = "center";
            ctx.fillStyle = node.missing ? "#b91c1c" : "#111827";
            ctx.fillText(node.label, node.x, node.y + r + fs);
          }}
          nodePointerAreaPaint={(node, color, ctx) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(node.x, node.y, 10, 0, 2 * Math.PI);
            ctx.fill();
          }}
        />
      </div>
    </div>
  );
}
