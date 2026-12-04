import { useState } from "react";
import ApplicantDashboard from "./pages/ApplicantDashboard.jsx";
import RecruiterDashboard from "./pages/RecruiterDashboard.jsx";

export default function App() {
  const [role, setRole] = useState("applicant");
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">Career<span>Lens</span></div>
        <nav className="tabs">
          <button className={role === "applicant" ? "tab active" : "tab"} onClick={() => setRole("applicant")}>
            Applicant
          </button>
          <button className={role === "recruiter" ? "tab active" : "tab"} onClick={() => setRole("recruiter")}>
            Recruiter
          </button>
        </nav>
      </header>
      <main>
        {/* both stay mounted so switching tabs doesn't lose work */}
        <div hidden={role !== "applicant"}><ApplicantDashboard /></div>
        <div hidden={role !== "recruiter"}><RecruiterDashboard /></div>
      </main>
    </div>
  );
}
