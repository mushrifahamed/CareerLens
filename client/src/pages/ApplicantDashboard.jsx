import { useState } from "react";
import UploadBox from "../components/UploadBox.jsx";
import GapTable from "../components/GapTable.jsx";
import Roadmap from "../components/Roadmap.jsx";
import Loader from "../components/Loader.jsx";
import ErrorBox from "../components/ErrorBox.jsx";
import { analyze } from "../api.js";
import { SAMPLE_CV_SINGLE, SAMPLE_JD } from "../sampleData.js";

export default function ApplicantDashboard() {
  const [cv, setCv] = useState("");
  const [jd, setJd] = useState("");
  const [timeframe, setTimeframe] = useState("3 months");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  async function run() {
    setError("");
    setResult(null);
    if (!cv.trim() || !jd.trim()) return setError("Please provide both your CV and the job description.");
    setLoading(true);
    try {
      setResult(await analyze(cv, jd, timeframe));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="row between">
        <h2>Applicant workspace</h2>
        <button className="secondary" onClick={() => { setCv(SAMPLE_CV_SINGLE); setJd(SAMPLE_JD); }}>
          Load sample data
        </button>
      </div>
      <div className="two-col">
        <UploadBox label="Your CV" value={cv} onChange={setCv} />
        <UploadBox label="Target job description" value={jd} onChange={setJd} />
      </div>
      <div className="row controls">
        <label>Roadmap timeframe</label>
        <select value={timeframe} onChange={(e) => setTimeframe(e.target.value)}>
          <option>4 weeks</option>
          <option>3 months</option>
          <option>6 months</option>
        </select>
        <button onClick={run} disabled={loading}>Analyze my gaps</button>
      </div>

      {loading && <Loader />}
      <ErrorBox message={error} onRetry={cv && jd ? run : null} />

      {result && (
        <div className="results">
          <div className="card">
            <div className="row between">
              <h3>Match score</h3>
              <b className="score">{result.matchScore}%</b>
            </div>
            <div className="bar"><div style={{ width: `${result.matchScore}%` }} /></div>
            <p>{result.summary}</p>
          </div>
          <GapTable matches={result.matches} gaps={result.gaps} />
          <Roadmap roadmap={result.roadmap} timeframe={result.timeframe} />
        </div>
      )}
    </div>
  );
}
