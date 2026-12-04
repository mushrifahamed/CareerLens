import { useEffect, useState, useSyncExternalStore } from "react";
import Home from "./pages/Home.jsx";
import ApplicantDashboard from "./pages/ApplicantDashboard.jsx";
import RecruiterDashboard from "./pages/RecruiterDashboard.jsx";
import { Logo } from "./components/Icon.jsx";
import { engine, getHealth } from "./api.js";

/** Model status from /api/health: a real round trip once on load (?deep=1), then a cheap check every 30s. */
function useHealth() {
  const [h, setH] = useState(null);
  useEffect(() => {
    let alive = true;
    let latency = null;
    let retryTimer;
    const poll = async (deep = false) => {
      const r = await getHealth(deep);
      if (r.modelCheck) latency = r.modelCheck.reachable ? r.modelCheck.latencyMs : null;
      if (!alive) return;
      setH({ ...r, latency, at: Date.now() });
      // when the breaker is open, check again as soon as it is due to close
      clearTimeout(retryTimer);
      const wait = r.ai?.breaker?.retryInMs;
      if (r.ai?.breaker?.state !== "closed" && wait > 0) retryTimer = setTimeout(() => poll(), wait + 500);
    };
    poll(true);
    const t = setInterval(() => poll(), 30000);
    return () => ((alive = false), clearInterval(t), clearTimeout(retryTimer));
  }, []);
  return h;
}

function EngineChip() {
  const s = useSyncExternalStore(engine.subscribe, engine.get);
  const h = useHealth();
  const [, tick] = useState(0);
  const paused = h?.ai && h.ai.breaker?.state !== "closed";
  useEffect(() => {
    if (s.state !== "working" && !paused) return;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [s.state, paused]);

  let tone, text;
  if (s.state === "working") {
    const secs = Math.floor((Date.now() - s.startedAt) / 1000);
    tone = "working";
    text = secs > 25 ? `Slow model · ${secs}s` : `Analysing · ${secs}s`;
  } else if (!h) {
    tone = "working";
    text = "Checking the model…";
  } else if (h.offline) {
    tone = "error";
    text = "Server offline";
  } else if (paused) {
    const left = Math.max(0, Math.ceil((h.at + (h.ai.breaker.retryInMs || 0) - Date.now()) / 1000));
    tone = "error";
    text = left ? `Model paused · retrying in ${left}s` : "Model paused · retrying now";
  } else if (h.modelCheck && !h.modelCheck.reachable) {
    tone = "error";
    text = `${h.model || "Model"} unreachable`;
  } else if (h.ai?.limiter?.queued > 0) {
    tone = "busy";
    text = `Busy · ${h.ai.limiter.queued} queued`;
  } else {
    tone = "online";
    text = `${h.model || "Model"} online${h.latency != null ? ` · ${h.latency} ms` : ""}`;
  }
  const tip = [s.state === "error" && s.error && `Last request failed: ${s.error}`, h?.modelCheck?.error].filter(Boolean).join(" · ");
  return (
    <span className={`engine-chip ${tone}`} role="status" aria-live="polite" title={tip || undefined}>
      <span className="led" aria-hidden="true" /> {text}
    </span>
  );
}

const VIEWS = ["home", "applicant", "recruiter"];
const fromHash = () => (VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "home");

export default function App() {
  const [view, setView] = useState(fromHash);
  const [sharedJd, setSharedJd] = useState(null);

  // deep links (#applicant, #recruiter) with a working back button
  useEffect(() => {
    const on = () => setView(fromHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const go = (v) => {
    location.hash = v === "home" ? "" : v;
    setView(v);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="app">
      <a className="skip" href="#main">Skip to content</a>
      <div className="topbar-wrap">
      <header className="topbar">
        <a href="#" className="brand" onClick={(e) => (e.preventDefault(), go("home"))}>
          <Logo size={34} /> <span>CareerLens</span>
        </a>
        <nav className="pillnav" aria-label="Main">
          {[["home", "Home"], ["applicant", "Applicant"], ["recruiter", "Recruiter"]].map(([v, label]) => (
            <a key={v} href={`#${v === "home" ? "" : v}`} className={view === v ? "on" : ""} aria-current={view === v ? "page" : undefined}
              onClick={(e) => (e.preventDefault(), go(v))}>
              {label}
            </a>
          ))}
        </nav>
        <div className="topbar-tools">
          <EngineChip />
        </div>
      </header>
      </div>

      <main id="main">
        {view === "home" && <Home onPick={go} />}
        {/* both stay mounted so switching workspaces doesn't lose work */}
        <div hidden={view !== "applicant"}><ApplicantDashboard incomingJd={sharedJd} /></div>
        <div hidden={view !== "recruiter"}>
          <RecruiterDashboard onSendJd={(text) => (setSharedJd({ text, at: Date.now() }), go("applicant"))} />
        </div>
      </main>

      <footer className="footer no-print">
        <span>CareerLens · one AI engine, two workspaces</span>
        <span>Every match and gap is backed by a quote from the CV or JD.</span>
      </footer>
    </div>
  );
}
