import { useId, useRef, useState } from "react";
import { parseCv } from "../api.js";
import Icon from "./Icon.jsx";

/** Paste text, click to upload, or drag & drop a PDF/.txt file. Shows a file card once a file is read. */
export default function UploadBox({ label, value, onChange, rows = 7, onFileName, hint, foot, hideLabel }) {
  const id = useId();
  const ref = useRef();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [drag, setDrag] = useState(false);
  const [fileName, setFileName] = useState("");

  async function handle(file) {
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      const { text } = await parseCv(file);
      onChange(text);
      setFileName(file.name);
      onFileName?.(file.name);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }

  const words = value.trim() ? value.trim().split(/\s+/).length : 0;

  return (
    <div
      className={`field uploadbox ${drag ? "drag" : ""}`}
      onDragOver={(e) => (e.preventDefault(), setDrag(true))}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        handle(e.dataTransfer.files?.[0]);
      }}
    >
      <div className="row between">
        <label htmlFor={id} className={`field-label ${hideLabel ? "sr-only" : ""}`}>{label}</label>
        {!fileName && (
          <button className="btn link sm" type="button" onClick={() => ref.current.click()} disabled={busy}>
            <Icon name="upload" size={14} /> {busy ? "Reading…" : "Upload file"}
          </button>
        )}
      </div>
      <input ref={ref} type="file" accept=".pdf,.txt,.md" hidden onChange={(e) => handle(e.target.files?.[0])} />

      {fileName && (
        <div className="filecard">
          <Icon name="file" size={22} />
          <div className="grow">
            <span className="fc-name">{fileName}</span>
            <span className="fc-meta">{words} words · text extracted</span>
          </div>
          <button className="btn outline sm" type="button" onClick={() => ref.current.click()} disabled={busy}>
            {busy ? "Reading…" : "Replace"}
          </button>
        </div>
      )}

      <div className="ub-body">
        <textarea id={id} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder={hint || "Paste text here, or drop a PDF / .txt file…"} />
        {drag && <div className="ub-drop">Drop to upload</div>}
      </div>
      <div className="ub-foot">
        <span>{foot || `${words} words`}</span>
        {value && (
          <button className="btn link sm" type="button" onClick={() => (onChange(""), setFileName(""))}>
            Clear
          </button>
        )}
      </div>
      {err && <div className="field-error" role="alert"><Icon name="alert" size={14} /> {err}</div>}
    </div>
  );
}
