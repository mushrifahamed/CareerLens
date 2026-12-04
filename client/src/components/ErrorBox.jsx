import { useEffect, useState } from "react";
import Icon from "./Icon.jsx";

/** Seconds left before a retry is worth it (from the server's Retry-After). */
function useCountdown(seconds, key) {
  const [left, setLeft] = useState(seconds || 0);
  useEffect(() => {
    setLeft(seconds || 0);
    if (!seconds) return;
    const t0 = Date.now();
    const t = setInterval(() => {
      const l = Math.max(0, seconds - Math.floor((Date.now() - t0) / 1000));
      setLeft(l);
      if (!l) clearInterval(t);
    }, 250);
    return () => clearInterval(t);
  }, [seconds, key]);
  return left;
}

/** The text of an error held in state: a plain string (validation) or an Error from api.js. */
export const errorText = (e) => (typeof e === "string" ? e : e?.message || "");

/** Reliability state: ERROR. Plain-language message, nothing lost, clear next steps. */
export default function ErrorBox({ error, onRetry, onPasteText }) {
  const message = errorText(error);
  const wait = useCountdown(error?.retryAfter, error);
  if (!message) return null;
  const offline = /reach the server/i.test(message);
  const busy = error?.status === 503 || error?.status === 429;
  return (
    <div className="tile state state-error" role="alert">
      <h3>{offline ? "We can't reach the AI engine" : busy ? "The AI engine is busy right now" : "We couldn't finish the analysis"}</h3>
      <p>
        {message.replace(/[.\s]*$/, "").replace(/([^?!])$/, "$1.")} {offline || busy ? "Nothing was lost." : "We retried once automatically; nothing was lost."}
        {offline && <> Start the server, or switch on <b>Demo data</b> in the header to preview with sample results.</>}
        {busy && wait > 0 && <> It asked us to wait {wait}s before trying again.</>}
      </p>
      <div className="state-actions">
        {onRetry && (
          <button className="btn danger" onClick={onRetry} disabled={wait > 0}>
            <Icon name="refresh" size={16} /> {wait > 0 ? <span className="tnum">Retry in {wait}s</span> : "Try again"}
          </button>
        )}
        {onPasteText && (
          <button className="btn danger-outline" onClick={onPasteText}>
            Paste text instead
          </button>
        )}
      </div>
    </div>
  );
}

/** Reliability state: VERIFIED RESULT, shown as a small badge on each result. */
export function VerifiedBadge({ found, total, source = "the source" }) {
  const all = found === total;
  return (
    <span className={`verified ${all ? "ok" : "partial"}`} title="Each quote is checked against the original text in your browser">
      <Icon name={all ? "shield" : "alert"} size={14} />
      Schema-valid · {found} of {total} quotes found in {source}
    </span>
  );
}
