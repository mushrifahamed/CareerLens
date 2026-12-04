import { useRef, useState } from "react";
import { parseCv } from "../api.js";

/** Paste text OR upload a PDF/txt (parsed server-side). */
export default function UploadBox({ label, value, onChange, rows = 8, onFileName }) {
  const ref = useRef();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      const { text } = await parseCv(file);
      onChange(text);
      onFileName?.(file.name);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }

  return (
    <div className="uploadbox">
      <div className="row between">
        <label>{label}</label>
        <button className="link" type="button" onClick={() => ref.current.click()} disabled={busy}>
          {busy ? "Reading..." : "Upload PDF / .txt"}
        </button>
        <input ref={ref} type="file" accept=".pdf,.txt,.md" hidden onChange={onFile} />
      </div>
      <textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Paste text here..." />
      {err && <div className="small error">{err}</div>}
    </div>
  );
}
