import { useEffect, useState } from "react";

export default function Loader({ label = "Working with gemma4:26b..." }) {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="loader">
      <div className="spinner" />
      <div>
        {label} <b>{s}s</b>
        {s > 20 && <div className="muted">Large prompts can take up to ~2 minutes. Hang tight.</div>}
      </div>
    </div>
  );
}
