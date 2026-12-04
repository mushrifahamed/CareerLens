import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import { initials } from "./CandidateRanking.jsx";

/*
 * Skill map (B1 Storm). A computed layout, not a physics simulation: candidates in one column,
 * one requirement per row grouped into category bands, and a who-has-it dot column per candidate.
 * Nothing can overlap and the map looks the same every time. Built from the /graph response:
 * requirement {priority, coverage, missing}, candidate {score, flagged}, has-edges {strength}, extra skills.
 */

// matte black carries "has", deepened safety orange carries "missing"; category hues are dots and tints only
const INK = "#141416";
const INK2 = "#3A3B3F";
const MUTED = "#55585E";
const LINE = "#C9CED5";
const LINE2 = "#B4BAC3";
const ACC = "#FF5F00";
const GAP = "#D14E00";
const GAP_INK = "#A63E00";
const GAP_SOFT = "#FFE8D9";
const DANGER = "#B42318";
const CAT_COLORS = ["#3D6CC4", "#1F8A70", "#8A4FB8", "#687A1E", "#0E8BB0", "#B8437A", "#B58900", "#5C6470"];

const idOf = (x) => (typeof x === "object" ? x.id : x);
const low = (s) => String(s || "").trim().toLowerCase();
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Which required skills each candidate has (shared by the map, the table, the ranking cards and the CSV). */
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

/* ---------- text measuring for pill widths (one shared canvas) ---------- */
let measureCtx;
function textWidth(text, weight = 600, px = 13) {
  measureCtx ||= document.createElement("canvas").getContext("2d");
  measureCtx.font = `${weight} ${px}px Inter, system-ui, sans-serif`;
  return measureCtx.measureText(text).width;
}

/* ---------- model: categories, requirements, candidates, extra skills ---------- */
function buildModel(graph, cov) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const catOfReq = {};
  const catOfSkill = {};
  for (const e of graph.edges) {
    const s = idOf(e.source), t = idOf(e.target);
    if (e.relation === "requires") catOfReq[t] = byId.get(s)?.label;
    if (e.relation === "related_to") {
      // server: skill -> domain; older shape: requirement -> domain
      if (byId.get(s)?.type === "requirement") catOfReq[s] = byId.get(t)?.label;
      else catOfSkill[s] = byId.get(t)?.label;
    }
  }
  const cands = cov.candidates.map((c) => ({ ...c, short: initials(c.label) }));
  const reqs = cov.requirements.map((r) => {
    const n = cands.filter((c) => cov.hasReq(c.id, r.id)).length;
    return { ...r, priority: r.priority === "nice" ? "nice" : "must", cat: catOfReq[r.id] || "General", n };
  });
  const cats = [];
  for (const r of reqs) if (!cats.includes(r.cat)) cats.push(r.cat);
  const color = Object.fromEntries(cats.map((c, i) => [c, CAT_COLORS[i % CAT_COLORS.length]]));
  const extras = graph.nodes
    .filter((n) => n.type === "skill")
    .map((s) => ({
      ...s,
      cat: catOfSkill[s.id],
      owners: graph.edges.filter((e) => e.relation === "has" && idOf(e.target) === s.id).map((e) => idOf(e.source)),
    }));
  return { cands, reqs, cats, color, extras };
}

/* ---------- layout: fixed rows, so labels never collide ---------- */
const CAND_X = 186;
const PX = 330;
const DOT_STEP = 28;
function buildLayout(model) {
  const { cands, reqs, cats, extras } = model;
  const N = cands.length;
  const widths = Object.fromEntries(reqs.map((r) => [r.id, Math.min(270, Math.ceil(textWidth(clip(r.label, 32), r.priority === "must" ? 750 : 500)) + 46)]));
  const pillMax = Math.max(140, ...Object.values(widths));
  const dot0 = PX + pillMax + 40;
  const W = Math.max(760, dot0 + N * DOT_STEP + 40);
  const top = 34;
  const rows = {};
  const bands = [];
  let y = top;
  for (const cat of cats) {
    const y0 = y;
    y += 18;
    for (const r of reqs.filter((x) => x.cat === cat)) {
      rows[r.id] = { x: PX, y: y + 17, w: widths[r.id] };
      y += 38;
    }
    bands.push({ cat, y0, y1: y + 4 });
    y += 10;
  }
  // extra skills ("also brings"), wrapped
  const extraPos = {};
  let ey = y + 6;
  if (extras.length) {
    let x = PX;
    ey += 16;
    for (const s of extras) {
      const w = Math.ceil(textWidth(clip(s.label, 24), 500, 12)) + 26;
      if (x + w > W - 20) (x = PX), (ey += 32);
      extraPos[s.id] = { x, y: ey + 12, w };
      x += w + 8;
    }
    ey += 40;
  }
  const rowsTop = top + 30;
  const rowsBottom = Math.max(rowsTop, y - 30);
  const step = N > 1 ? Math.max(76, (rowsBottom - rowsTop) / (N - 1)) : 0;
  const candPos = {};
  cands.forEach((c, k) => (candPos[c.id] = { x: CAND_X, y: N > 1 ? rowsTop + k * step : (rowsTop + rowsBottom) / 2 }));
  const H = Math.max(ey, N > 1 ? rowsTop + (N - 1) * step + 60 : 0, 260);
  const dotX = (k) => dot0 + k * DOT_STEP;
  return { W, H, rows, bands, extraPos, candPos, dotX, top, countX: dot0 + N * DOT_STEP - 6 };
}

const curve = (x1, y1, x2, y2) => {
  const mx = x1 + (x2 - x1) * 0.55;
  return `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`;
};

const STATUS_LABEL = { met: "Has it", partial: "Partly", null: "Missing" };

/**
 * Skill map for the /api/recruiter/graph response. Guards the shapes the API can return
 * (no requirements, no assessed candidates, some CVs failed) before drawing anything.
 */
export default function SkillGraph({ graph, ...rest }) {
  const cov = useMemo(() => coverage(graph), [graph]);
  const failures = graph?.failures || [];
  const empty = !cov ? "none" : !cov.requirements.length ? "reqs" : !cov.candidates.length ? "cands" : "";
  if (empty) {
    return (
      <section className="tile sm" aria-labelledby="graph-h">
        <div className="sm-head"><div><h2 id="graph-h">Skill map</h2></div></div>
        <div className="sm-empty" role="status">
          <span className="sm-empty-icon" aria-hidden="true"><Icon name="graph" size={26} /></span>
          <h3>{empty === "reqs" ? "No requirements to map" : "No candidates to map"}</h3>
          <p className="muted">
            {empty === "reqs"
              ? "The AI found no skill requirements in this job description. Add the skills and experience the role needs, then analyse again."
              : "None of the CVs could be assessed, so there is nothing to place on the map. Check that each CV has readable text, then analyse again."}
          </p>
        </div>
        <FailureNote failures={failures} />
      </section>
    );
  }
  return <SkillMap graph={graph} cov={cov} failures={failures} {...rest} />;
}

/** CVs the server could not assess are left off the map; say so rather than drop them silently. */
function FailureNote({ failures }) {
  if (!failures.length) return null;
  return (
    <div className="sm-note" role="note">
      <Icon name="alert" size={18} />
      <div>
        <b>{failures.length} CV{failures.length === 1 ? " isn't" : "s aren't"} on the map</b>
        <span className="muted"> because the assessment failed: </span>
        {failures.map((f, i) => (
          <span key={f.name}>{i > 0 && ", "}<b>{f.name}</b>{f.error && <span className="muted"> ({f.error})</span>}</span>
        ))}
        <span className="muted">. Run the analysis again to retry them.</span>
      </div>
    </div>
  );
}

function SkillMap({ graph, cov, failures, recommended, candidates: ranked = [], roleTitle }) {
  const model = useMemo(() => buildModel(graph, cov), [graph, cov]);
  const L = useMemo(() => buildLayout(model), [model]);
  const { cands, reqs, cats, color, extras } = model;
  const N = cands.length;

  // on a phone the map would be tiny; open on the table there, the map is one tap away
  const [view, setView] = useState(() => (window.innerWidth < 720 ? "table" : "map"));
  const [focus, setFocus] = useState("all");
  const [pin, setPin] = useState(null);
  const [hover, setHover] = useState(null);
  const [query, setQuery] = useState("");
  const [catSel, setCatSel] = useState([]);
  const [showMissing, setShowMissing] = useState(true);

  // open on the recommended candidate, so their gaps are the first thing the map shows
  useEffect(() => {
    const n = recommended && cands.find((c) => low(c.label) === low(recommended));
    setFocus(n ? n.id : "all");
    setPin(null);
  }, [recommended, cov]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- search + category filter ---------- */
  const q = low(query);
  const matches = useMemo(() => (q ? reqs.filter((r) => low(r.label).includes(q) || low(r.cat).includes(q)) : []), [q, reqs]);
  const matchIds = new Set(matches.map((r) => r.id));
  const extraMatches = q ? extras.filter((s) => low(s.label).includes(q)) : [];
  const catOn = (cat) => catSel.length === 0 || catSel.includes(cat);
  const rowDim = (r) => !catOn(r.cat) || (q && !matchIds.has(r.id)) || (pin && pin !== r.id);
  const toggleCat = (cat) => setCatSel((s) => (s.includes(cat) ? s.filter((x) => x !== cat) : [...s, cat]));

  /* ---------- pan + zoom ---------- */
  const box = useRef(null);
  const searchRef = useRef(null);
  const [boxW, setBoxW] = useState(800);
  const [t, setT] = useState({ k: 1, x: 0, y: 0 });
  const [glide, setGlide] = useState(false); // ease the view for buttons and keys; follow the finger exactly when dragging
  const fitK = Math.min(1.1, (boxW - 24) / L.W);
  const boxH = Math.round(L.H * fitK) + 72;
  const place = useCallback((smooth) => (setGlide(smooth), setT({ k: fitK, x: (boxW - L.W * fitK) / 2, y: 60 })), [fitK, boxW, L.W]);
  const fit = useCallback(() => place(true), [place]);
  useLayoutEffect(() => {
    if (view !== "map" || !box.current) return;
    const ro = new ResizeObserver(([e]) => setBoxW(e.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [view]);
  useEffect(() => place(false), [place, model]);
  const zoomAt = useCallback((factor, px, py, smooth = true) => {
    setGlide(smooth);
    setT((v) => {
      const k = Math.min(3, Math.max(0.3, v.k * factor));
      const cx = px ?? boxW / 2, cy = py ?? boxH / 2;
      return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k };
    });
  }, [boxW, boxH]);
  const centerOn = useCallback((mx, my) => (setGlide(true), setT((v) => ({ ...v, x: boxW / 2 - mx * v.k, y: boxH / 2 - my * v.k }))), [boxW, boxH]);

  // ctrl/⌘ + wheel (and trackpad pinch) zooms; a plain wheel keeps scrolling the page
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top, false);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, view]);

  // drag to pan, two fingers to pinch
  const pointers = useRef(new Map());
  const pinch = useRef(null);
  const onPointerDown = (e) => {
    if (e.target.closest("[data-node]") || e.target.closest(".sm-controls")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setGlide(false);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onPointerMove = (e) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = box.current.getBoundingClientRect();
      zoomAt(d / pinch.current, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, false);
      pinch.current = d;
    } else if (pointers.current.size === 1) {
      setT((v) => ({ ...v, x: v.x + e.clientX - prev.x, y: v.y + e.clientY - prev.y }));
    }
  };
  const onPointerUp = (e) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const onMapKey = (e) => {
    if (e.target.closest("[data-node]") && (e.key === "Enter" || e.key === " ")) return;
    const step = 60;
    const pan = (dx, dy) => (setGlide(true), setT((v) => ({ ...v, x: v.x + dx, y: v.y + dy })));
    const keys = {
      "+": () => zoomAt(1.2), "=": () => zoomAt(1.2), "-": () => zoomAt(1 / 1.2), "0": fit,
      ArrowLeft: () => pan(step, 0), ArrowRight: () => pan(-step, 0),
      ArrowUp: () => pan(0, step), ArrowDown: () => pan(0, -step),
      Escape: () => (setPin(null), setQuery("")),
    };
    if (keys[e.key]) (e.preventDefault(), keys[e.key]());
  };

  // "/" jumps to the search box (unless you're typing somewhere)
  useEffect(() => {
    const on = (e) => {
      if (e.key !== "/" || /input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable) return;
      if (!searchRef.current?.offsetParent) return;
      e.preventDefault();
      searchRef.current.focus();
    };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, []);

  const pinReq = (id) => {
    setPin((p) => (p === id ? null : id));
    const r = L.rows[id];
    if (r && view === "map") centerOn(r.x + r.w / 2, r.y);
  };
  const pickFocus = (id) => (setFocus(id), setPin(null));

  /* ---------- derived ---------- */
  const focusCand = cands.find((c) => c.id === focus) || null;
  const evidence = (cand, reqId) => {
    const rc = ranked.find((c) => low(c.name) === low(cand.label));
    const b = rc?.breakdown?.find((x) => `req:${x.id}` === reqId || x.id === reqId);
    return b?.evidence || "";
  };
  const counts = (cid) => {
    let met = 0, part = 0, miss = 0;
    for (const r of reqs) {
      const s = cov.strength(cid, r.id);
      s === "met" ? met++ : s === "partial" ? part++ : miss++;
    }
    return { met, part, miss };
  };
  const teamGaps = [...reqs].filter((r) => r.n < N).sort((a, b) => a.n - b.n || (a.priority === "must" ? -1 : 1)).slice(0, 3);
  const pinned = reqs.find((r) => r.id === pin) || null;
  const tipReq = reqs.find((r) => r.id === hover) || null;

  /* ---------- svg pieces ---------- */
  const edges = [];
  // solid lines draw themselves in (pathLength 1); dashed ones keep their dash pattern and fade in
  const edge = (key, d, cls) => (
    <path key={key} d={d} className={`sm-edge ${cls}`} pathLength={/part|miss|extra/.test(cls) ? undefined : 1} style={{ "--i": edges.length }} />
  );
  for (const c of cands) {
    const cp = L.candPos[c.id];
    const x1 = cp.x + 34;
    for (const r of reqs) {
      const rp = L.rows[r.id];
      const s = cov.strength(c.id, r.id);
      const key = `${c.id}|${r.id}`;
      const d = curve(x1, cp.y, rp.x - 2, rp.y);
      if (pin) {
        if (r.id === pin && s) edges.push(edge(key, d, s === "partial" ? "part" : "has"));
        continue;
      }
      if (!catOn(r.cat) || (q && !matchIds.has(r.id))) continue;
      if (focus === "all") {
        if (s) edges.push(edge(key, d, `soft ${s === "partial" ? "part" : ""}`));
      } else if (c.id === focus) {
        if (s) edges.push(edge(key, d, s === "partial" ? "part" : "has"));
        else if (showMissing) edges.push(edge(key, d, "miss"));
      } else if (s) edges.push(edge(key, d, `faint ${s === "partial" ? "part" : ""}`));
    }
    for (const s of extras) {
      if (!s.owners.includes(c.id) || pin) continue;
      const p = L.extraPos[s.id];
      if (!p || (focus !== c.id && !(q && extraMatches.includes(s)))) continue;
      edges.push(edge(`${c.id}|${s.id}`, curve(x1, L.candPos[c.id].y, p.x - 2, p.y), "extra"));
    }
  }

  const tipStyle = (() => {
    if (!tipReq || view !== "map") return null;
    const r = L.rows[tipReq.id];
    const sx = (r.x + r.w) * t.k + t.x + 14;
    const sy = r.y * t.k + t.y - 30;
    const w = 272;
    const left = sx + w > boxW - 8 ? Math.max(8, r.x * t.k + t.x - w - 14) : sx;
    return { left, top: Math.max(56, Math.min(sy, boxH - 300)) };
  })();

  return (
    <section className="tile sm" aria-labelledby="graph-h">
      <div className="sm-head">
        <div>
          <h2 id="graph-h">Skill map</h2>
          <p className="muted">
            How {N} candidate{N === 1 ? "" : "s"} cover {reqs.length} requirement{reqs.length === 1 ? "" : "s"}
            {roleTitle ? <> for <b className="ink">{roleTitle}</b></> : null}, grouped by category.
          </p>
        </div>
        <div className="seg" role="group" aria-label="View">
          <button aria-pressed={view === "map"} className={view === "map" ? "on" : ""} onClick={() => setView("map")}><Icon name="graph" size={15} /> Skill map</button>
          <button aria-pressed={view === "table"} className={view === "table" ? "on" : ""} onClick={() => setView("table")}><Icon name="grid" size={15} /> Coverage table</button>
        </div>
      </div>

      <FailureNote failures={failures} />

      {/* ---------- toolbar: search, categories, focus ---------- */}
      <div className="sm-tools">
        <div className="sm-search">
          <label className="sm-search-box">
            <Icon name="search" size={16} />
            <span className="sr-only">Search skills</span>
            <input
              ref={searchRef}
              type="search"
              value={query}
              placeholder="Search skills"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches[0]) (pinReq(matches[0].id), setQuery(""));
                if (e.key === "Escape") setQuery("");
              }}
              aria-controls="sm-results"
            />
            {!query && <kbd aria-hidden="true">/</kbd>}
          </label>
          {q && (
            <ul id="sm-results" className="sm-results" role="listbox" aria-label="Matching skills">
              {matches.slice(0, 6).map((r) => (
                <li key={r.id} role="option" aria-selected={pin === r.id}>
                  <button onClick={() => (pinReq(r.id), setQuery(""))}>
                    <span className="sm-dot" style={{ background: color[r.cat] }} />
                    <b>{r.label}</b>
                    <span className="muted small">{r.cat} · {r.n}/{N}</span>
                  </button>
                </li>
              ))}
              {extraMatches.slice(0, 3).map((s) => (
                <li key={s.id} className="sm-res-extra muted small">{s.label} · extra skill, not in the job description</li>
              ))}
              {!matches.length && !extraMatches.length && <li className="muted small sm-res-empty">No skill matches “{query}”</li>}
              {matches.length > 0 && <li className="muted small sm-res-hint">Enter to pin the first match · Esc to clear</li>}
            </ul>
          )}
        </div>
        <div className="sm-chips" role="group" aria-label="Filter by category">
          <button className={`fchip ${catSel.length === 0 ? "on" : ""}`} aria-pressed={catSel.length === 0} onClick={() => setCatSel([])}>
            All <span className="n">{reqs.length}</span>
          </button>
          {cats.map((cat) => (
            <button key={cat} className={`fchip ${catSel.includes(cat) ? "on" : ""}`} aria-pressed={catSel.includes(cat)} onClick={() => toggleCat(cat)}>
              <span className="sm-dot" style={{ background: color[cat] }} />
              {cat} <span className="n">{reqs.filter((r) => r.cat === cat).length}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="sm-focus">
        <span className="sm-label">Focus</span>
        <div className="sm-chips" role="group" aria-label="Focus on a candidate">
          <button className={`fchip ${focus === "all" ? "on" : ""}`} aria-pressed={focus === "all"} onClick={() => pickFocus("all")}>All candidates</button>
          {cands.map((c) => (
            <button key={c.id} className={`fchip ${focus === c.id ? "on" : ""}`} aria-pressed={focus === c.id} onClick={() => pickFocus(c.id)} title={c.label}>
              {c.flagged && <span className="sm-dot" style={{ background: DANGER }} aria-label="flagged" />}
              {clip(c.label, 22)}{c.score != null && <span className="n">{c.score}</span>}
            </button>
          ))}
        </div>
        {view === "map" && focus !== "all" && (
          <label className="check">
            <input type="checkbox" checked={showMissing} onChange={(e) => setShowMissing(e.target.checked)} /> Show missing links
          </label>
        )}
      </div>

      <div className="sm-body">
        {view === "map" ? (
          <div
            ref={box}
            className="sm-map"
            style={{ height: boxH }}
            tabIndex={0}
            aria-label="Skill map. Drag to pan, plus and minus to zoom, 0 to fit."
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onMapKey}
          >
            <span className="sm-hint">Drag to pan · Ctrl + scroll or pinch to zoom · click a skill to pin it</span>
            <div className="sm-controls" role="toolbar" aria-label="Map controls">
              <button aria-label="Zoom out" title="Zoom out (−)" onClick={() => zoomAt(1 / 1.2)}><Icon name="minus" size={17} /></button>
              <span className="sm-zoom" aria-live="polite">{Math.round((t.k / fitK) * 100)}%</span>
              <button aria-label="Zoom in" title="Zoom in (+)" onClick={() => zoomAt(1.2)}><Icon name="plus" size={17} /></button>
              <span className="sm-sep" aria-hidden="true" />
              <button aria-label="Fit to view" title="Fit to view (0)" onClick={fit}><Icon name="fit" size={17} /></button>
              <button aria-label="Reset view" title="Reset filters and view" onClick={() => (fit(), setPin(null), setQuery(""), setCatSel([]))}><Icon name="reset" size={17} /></button>
            </div>

            <svg width="100%" height="100%" className="sm-svg" role="img" aria-label={`Skill map: ${N} candidates, ${reqs.length} requirements`}>
              <defs>
                <pattern id="sm-grid" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.1" fill={LINE} /></pattern>
                <filter id="sm-lift" x="-20%" y="-40%" width="140%" height="200%"><feDropShadow dx="0" dy="4" stdDeviation="5" floodColor={INK} floodOpacity="0.18" /></filter>
              </defs>
              <rect width="100%" height="100%" fill="url(#sm-grid)" />
              <g className={`sm-world ${glide ? "glide" : ""}`} style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.k})` }}>
                {/* who-has-it column headers */}
                {cands.map((c, k) => (
                  <text key={c.id} x={L.dotX(k)} y={L.top - 8} className={`sm-colhead ${focus === c.id ? "on" : ""}`} textAnchor="middle">
                    <title>{c.label}</title>{c.short}
                  </text>
                ))}
                {/* category bands */}
                {L.bands.map((b, i) => (
                  <g key={b.cat} className={`sm-fade sm-band-g ${catOn(b.cat) ? "" : "dim"}`} style={{ "--i": i }}>
                    <rect x={PX - 16} y={b.y0} width={L.W - PX + 6} height={b.y1 - b.y0} rx="16" fill={color[b.cat]} fillOpacity="0.075" />
                    <rect x={PX - 16} y={b.y0 + 10} width="3" height={b.y1 - b.y0 - 20} rx="1.5" fill={color[b.cat]} />
                    <text x={PX} y={b.y0 + 13} className="sm-band">{b.cat.toUpperCase()}</text>
                  </g>
                ))}
                <g key={`${focus}|${pin}|${showMissing}|${catSel.join()}`} className="sm-edges">{edges}</g>
                {/* requirement rows: pill + who-has-it dots */}
                {reqs.map((r, ri) => {
                  const p = L.rows[r.id];
                  const must = r.priority === "must";
                  const lacks = focus !== "all" ? !cov.strength(focus, r.id) : r.n === 0;
                  const ring = pin === r.id || (q && matchIds.has(r.id));
                  return (
                    <g key={r.id} className={`sm-fade ${rowDim(r) ? "dim" : ""}`}>
                     <g className="sm-row" style={{ "--i": ri }}>
                      <g
                        data-node
                        role="button"
                        tabIndex={0}
                        aria-pressed={pin === r.id}
                        aria-label={`${r.label}, ${r.cat}, ${must ? "must-have" : "nice to have"}, ${r.n} of ${N} candidates have it`}
                        className={`sm-pill ${hover === r.id ? "hover" : ""}`}
                        onMouseEnter={() => setHover(r.id)}
                        onMouseLeave={() => setHover((h) => (h === r.id ? null : h))}
                        onFocus={() => setHover(r.id)}
                        onBlur={() => setHover((h) => (h === r.id ? null : h))}
                        onClick={() => pinReq(r.id)}
                        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), pinReq(r.id))}
                      >
                        {ring && <rect className="sm-ring" x={p.x - 5} y={p.y - 20} width={p.w + 10} height="40" rx="20" fill="none" stroke={ACC} strokeWidth="3" />}
                        <rect
                          x={p.x} y={p.y - 15} width={p.w} height="30" rx="15"
                          fill={lacks ? GAP_SOFT : "#fff"}
                          stroke={lacks ? GAP : must ? INK : LINE2}
                          strokeWidth={hover === r.id ? 2.5 : lacks ? 1.5 : must ? 2 : 1.5}
                          strokeDasharray={lacks ? "4 3" : undefined}
                          filter={hover === r.id ? "url(#sm-lift)" : undefined}
                        />
                        <circle cx={p.x + 15} cy={p.y} r="4.5" fill={color[r.cat]} />
                        <text x={p.x + 27} y={p.y + 4.5} className={`sm-pill-text ${must ? "must" : ""} ${lacks ? "lacks" : ""}`}>{clip(r.label, 32)}</text>
                      </g>
                      {cands.map((c, k) => {
                        const s = cov.strength(c.id, r.id);
                        const x = L.dotX(k);
                        return (
                          <g key={c.id} className="sm-dotg" style={{ "--i": ri, "--k": k }}>
                            {focus === c.id && <rect className="sm-colhl" x={x - 13} y={p.y - 13} width="26" height="26" rx="8" fill={ACC} fillOpacity="0.12" />}
                            {s === "met" ? <circle cx={x} cy={p.y} r="7" fill={INK} />
                              : s === "partial" ? <><circle cx={x} cy={p.y} r="6.5" fill="#fff" stroke={INK} strokeWidth="1.8" strokeDasharray="2.5 2" /><path d={`M${x - 7} ${p.y}a7 7 0 0 1 7-7v14a7 7 0 0 1-7-7z`} fill={INK} /></>
                              : <circle cx={x} cy={p.y} r="6" fill={GAP_SOFT} stroke={GAP} strokeWidth="1.5" strokeDasharray="2.5 2" />}
                            <title>{`${c.label}: ${STATUS_LABEL[s]}`}</title>
                          </g>
                        );
                      })}
                      <text x={L.countX + 12} y={p.y + 4} className="sm-count">{r.n}/{N}</text>
                     </g>
                    </g>
                  );
                })}
                {/* extra skills */}
                {extras.length > 0 && (
                  <g className={`sm-fade ${pin || (q && !extraMatches.length) ? "dim" : ""}`}>
                    <text x={PX} y={Math.min(...Object.values(L.extraPos).map((p) => p.y)) - 20} className="sm-band">ALSO BRINGS · NOT IN THE JOB DESCRIPTION</text>
                    {extras.map((s) => {
                      const p = L.extraPos[s.id];
                      const mine = focus !== "all" && s.owners.includes(focus);
                      const hit = q && extraMatches.includes(s);
                      return (
                        <g key={s.id}>
                          <rect x={p.x} y={p.y - 12} width={p.w} height="24" rx="12" fill="#fff" stroke={hit ? ACC : mine ? INK : LINE2} strokeWidth={hit ? 2.5 : 1} strokeDasharray={mine || hit ? undefined : "3 3"} />
                          <text x={p.x + p.w / 2} y={p.y + 4} textAnchor="middle" className={`sm-extra ${mine ? "mine" : ""}`}>{clip(s.label, 24)}</text>
                          <title>{`${s.label}${s.cat ? ` · ${s.cat}` : ""} · ${s.owners.map((o) => cands.find((c) => c.id === o)?.label).filter(Boolean).join(", ")}`}</title>
                        </g>
                      );
                    })}
                  </g>
                )}
                {/* candidates */}
                {cands.map((c, ci) => {
                  const p = L.candPos[c.id];
                  const on = focus === c.id && !pin;
                  const dim = pin ? !cov.strength(c.id, pin) : false;
                  const sc = Math.max(0, Math.min(100, c.score ?? 0));
                  const a = (2 * Math.PI * sc) / 100;
                  return (
                    <g
                      key={c.id}
                      data-node
                      role="button"
                      tabIndex={0}
                      aria-pressed={focus === c.id}
                      aria-label={`${c.label}${c.score != null ? `, score ${c.score}` : ""}${c.flagged ? ", flagged for manipulating the AI" : ""}`}
                      className={`sm-cand sm-fade ${dim ? "dim" : ""}`}
                      style={{ "--i": ci }}
                      onClick={() => pickFocus(focus === c.id ? "all" : c.id)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), pickFocus(focus === c.id ? "all" : c.id))}
                    >
                      <title>{c.label}</title>
                      {on && <circle className="sm-halo" cx={p.x} cy={p.y} r="39" fill={ACC} opacity="0.14" />}
                      <circle cx={p.x} cy={p.y} r="29" fill="none" stroke={LINE} strokeWidth="3.5" />
                      {c.score != null && sc > 0 && (
                        sc >= 100 ? <circle cx={p.x} cy={p.y} r="29" fill="none" stroke={on ? ACC : INK2} strokeWidth="3.5" />
                          : <path className="sm-arc" pathLength="1" d={`M${p.x} ${p.y - 29} A29 29 0 ${sc > 50 ? 1 : 0} 1 ${(p.x + 29 * Math.sin(a)).toFixed(1)} ${(p.y - 29 * Math.cos(a)).toFixed(1)}`} fill="none" stroke={on ? ACC : INK2} strokeWidth="3.5" strokeLinecap="round" />
                      )}
                      <circle cx={p.x} cy={p.y} r="22" fill={INK} stroke={c.flagged ? DANGER : "none"} strokeWidth="3" />
                      <text x={p.x} y={p.y + 4.5} textAnchor="middle" className="sm-ini">{c.short}</text>
                      {c.flagged && (
                        <g transform={`translate(${p.x + 16} ${p.y - 22})`}>
                          <circle r="9" fill={DANGER} stroke="#F6F7F9" strokeWidth="2" />
                          <path d="M-3.5 -1.5v-2l3.5-1.5 3.5 1.5v2c0 2.6-1.6 4-3.5 4.8-1.9-.8-3.5-2.2-3.5-4.8z" fill="#fff" />
                        </g>
                      )}
                      <text x={p.x - 44} y={p.y - 2} textAnchor="end" className={`sm-cand-name ${on ? "on" : ""}`}>{clip(c.label, 18)}</text>
                      <text x={p.x - 44} y={p.y + 15} textAnchor="end" className={`sm-cand-sub ${c.flagged ? "flag" : ""}`}>
                        {c.score != null ? `Score ${c.score}` : ""}{c.flagged ? " · Flagged" : (() => { const n = counts(c.id); return ` · ${n.met}/${reqs.length}`; })()}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>

            {tipReq && tipStyle && <SkillCard key={tipReq.id} req={tipReq} cands={cands} cov={cov} color={color} N={N} evidence={evidence} style={tipStyle} floating pinned={pin === tipReq.id} />}
          </div>
        ) : (
          <div className="table-scroll sm-table">
            <table className="matrix">
              <caption className="sr-only">Requirements covered by each candidate</caption>
              <thead>
                <tr>
                  <th scope="col">Requirement</th>
                  {cands.map((c) => <th key={c.id} scope="col" title={c.label}>{clip(c.label, 16)}</th>)}
                  <th scope="col">Covered by</th>
                </tr>
              </thead>
              <tbody>
                {reqs.filter((r) => catOn(r.cat) && (!q || matchIds.has(r.id))).map((r) => {
                  const part = cands.filter((c) => cov.strength(c.id, r.id) === "partial").length;
                  return (
                    <tr key={r.id} className={`${r.n === 0 ? "row-missing" : ""} ${pin === r.id ? "row-pin" : ""}`} onClick={() => pinReq(r.id)}>
                      <th scope="row">
                        <span className="sm-dot" style={{ background: color[r.cat] }} /> {r.label}
                        {r.priority === "nice" && <span className="muted small"> · nice</span>}
                      </th>
                      {cands.map((c) => {
                        const s = cov.strength(c.id, r.id);
                        return s === "met" ? <td key={c.id} className="yes"><Icon name="check" size={16} label="has" /></td>
                          : s === "partial" ? <td key={c.id} className="part"><Icon name="minus" size={16} label="partly" /></td>
                          : <td key={c.id} className="no"><Icon name="x" size={16} label="missing" /></td>;
                      })}
                      <td className="small">{r.n} of {N}{part > 0 && ` (${part} partly)`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ---------- side panel ---------- */}
        <aside className="sm-panel" aria-label="Details">
          {pinned ? (
            <SkillCard key={pinned.id} req={pinned} cands={cands} cov={cov} color={color} N={N} evidence={evidence} pinned onClose={() => setPin(null)} />
          ) : focusCand ? (
            (() => {
              const n = counts(focusCand.id);
              const missing = reqs.filter((r) => !cov.strength(focusCand.id, r.id));
              const also = extras.filter((s) => s.owners.includes(focusCand.id));
              return (
                <>
                  <div className="sm-focus-card" key={`fc-${focusCand.id}`}>
                    <div className="row between">
                      <span className="sm-eyebrow">In focus</span>
                      {low(focusCand.label) === low(recommended) && <span className="pill win">Recommended</span>}
                      {focusCand.flagged && <span className="flag-badge"><Icon name="shield" size={13} /> Flagged</span>}
                    </div>
                    <div className="sm-fc-name">
                      <h3>{focusCand.label}</h3>
                      {focusCand.score != null && <span><b className="sm-count-up">{focusCand.score}</b>/100</span>}
                    </div>
                    <div className="sm-fc-stats">
                      <div><b>{n.met}</b><span>has it</span></div>
                      <div><b>{n.part}</b><span>partly</span></div>
                      <div className="miss"><b>{n.miss}</b><span>missing</span></div>
                    </div>
                  </div>
                  <div className="sm-card" key={`miss-${focusCand.id}`}>
                    <h3>{missing.length ? `Missing for ${focusCand.label}` : `${focusCand.label} covers every requirement`}</h3>
                    {missing.length > 0 && (
                      <div className="sm-chiplist">
                        {missing.map((r, i) => (
                          <button key={r.id} className="sm-gapchip" style={{ "--i": i }} onClick={() => pinReq(r.id)}>
                            <span className="sm-dot" style={{ background: color[r.cat] }} />{r.label}{r.priority === "nice" ? " · nice" : ""}
                          </button>
                        ))}
                      </div>
                    )}
                    {also.length > 0 && <p className="also"><span className="muted">Also brings:</span> {also.map((s) => s.label).join(", ")}</p>}
                  </div>
                  <TeamGaps gaps={teamGaps} N={N} onPick={pinReq} />
                </>
              );
            })()
          ) : (
            <>
              <div className="sm-card">
                <h3>All candidates</h3>
                <p className="muted small">Pick a candidate to see their gaps, or click a skill to see who has it.</p>
              </div>
              <TeamGaps gaps={teamGaps} N={N} onPick={pinReq} />
            </>
          )}
        </aside>
      </div>

      {/* ---------- legend ---------- */}
      <div className="sm-legend">
        <div>
          <span className="sm-eyebrow">Category</span>
          <div>{cats.map((cat) => <span key={cat}><span className="sm-dot" style={{ background: color[cat] }} />{cat}</span>)}</div>
        </div>
        <div>
          <span className="sm-eyebrow">Proficiency</span>
          <div>
            <span><svg width="30" height="8" aria-hidden="true"><line x1="1" y1="4" x2="29" y2="4" stroke={INK} strokeWidth="2.5" strokeLinecap="round" /></svg>Has it</span>
            <span><svg width="30" height="8" aria-hidden="true"><line x1="1" y1="4" x2="29" y2="4" stroke={INK} strokeWidth="2" strokeDasharray="2 4" strokeLinecap="round" /></svg>Partly, counts half</span>
            <span><svg width="30" height="8" aria-hidden="true"><line x1="1" y1="4" x2="29" y2="4" stroke={GAP} strokeWidth="2" strokeDasharray="6 5" /></svg>Missing</span>
          </div>
        </div>
        <div>
          <span className="sm-eyebrow">Priority</span>
          <div>
            <span><i className="sm-key must" />Must-have</span>
            <span><i className="sm-key nice" />Nice to have</span>
            <span><i className="sm-key gap" />{focus === "all" ? "No candidate has it" : "Missing for focus"}</span>
          </div>
        </div>
        <div>
          <span className="sm-eyebrow">Nodes</span>
          <div>
            <span><svg width="18" height="18" aria-hidden="true"><circle cx="9" cy="9" r="7.5" fill="none" stroke={LINE} strokeWidth="2" /><path d="M9 1.5 A7.5 7.5 0 0 1 16.5 9" fill="none" stroke={ACC} strokeWidth="2" strokeLinecap="round" /><circle cx="9" cy="9" r="5" fill={INK} /></svg>Candidate, ring = score</span>
            {cands.some((c) => c.flagged) && <span><svg width="18" height="18" aria-hidden="true"><circle cx="9" cy="9" r="6.5" fill={INK} stroke={DANGER} strokeWidth="2.5" /></svg>Flagged CV</span>}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Skill detail: used as the hover card on the map and as the pinned card in the side panel. */
function SkillCard({ req, cands, cov, color, N, evidence, style, floating, pinned, onClose }) {
  const quote = cands.map((c) => (cov.strength(c.id, req.id) ? { c, e: evidence(c, req.id) } : null)).find((x) => x?.e);
  const met = cands.filter((c) => cov.strength(c.id, req.id) === "met").length;
  const part = req.n - met;
  return (
    <div className={`sm-skill ${floating ? "floating" : "sm-card"}`} style={style} role={floating ? "tooltip" : undefined}>
      <div className="sm-skill-top">
        <span className="sm-dot" style={{ background: color[req.cat] }} />
        <span className="sm-eyebrow">{req.cat}</span>
        <span className="tag must">{req.priority === "must" ? "Must-have" : "Nice to have"}</span>
        {pinned && !onClose && <span className="sm-pinned"><Icon name="pin" size={12} /> Pinned</span>}
        {onClose && (
          <button className="btn icon-btn sm-close" aria-label="Unpin skill" onClick={onClose}><Icon name="x" size={16} /></button>
        )}
      </div>
      <h3>{req.label}</h3>
      <div className="sm-cover">
        <div className="sm-bar">
          <span style={{ width: `${N ? (met / N) * 100 : 0}%` }} />
          {part > 0 && <span className="part" style={{ width: `${(part / N) * 100}%` }} />}
        </div>
        <b>{met} of {N} {met === 1 ? "has" : "have"} it{part > 0 && <span className="muted"> · {part} partly</span>}</b>
      </div>
      <ul className="sm-who">
        {cands.map((c) => {
          const s = cov.strength(c.id, req.id);
          return (
            <li key={c.id} className={s === "met" ? "ok" : s === "partial" ? "part" : "no"}>
              <span className="ck" aria-hidden="true"><Icon name={s === "met" ? "check" : s === "partial" ? "minus" : "x"} size={11} /></span>
              <span className="grow">{c.label}</span>
              <span className="st">{STATUS_LABEL[s]}</span>
            </li>
          );
        })}
      </ul>
      {quote && <blockquote className="sm-quote">“{quote.e}”<cite>{quote.c.label}</cite></blockquote>}
    </div>
  );
}

function TeamGaps({ gaps, N, onPick }) {
  if (!gaps.length) return null;
  return (
    <div className="sm-card">
      <h3>Team gaps</h3>
      <ul className="sm-gaps">
        {gaps.map((r) => (
          <li key={r.id}>
            <button onClick={() => onPick(r.id)}>
              <span className="row between"><b>{r.label}</b><span className="gapn">{N - r.n} of {N} lack it</span></span>
              <span className="sm-bar"><span style={{ width: `${(r.n / N) * 100}%` }} /></span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
