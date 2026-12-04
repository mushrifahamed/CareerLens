import Icon from "../components/Icon.jsx";

export default function Home({ onPick }) {
  return (
    <div className="board home">
      <section className="row-tiles">
        <div className="tile hero-tile">
          <h1>Know the gap.<br />Close the gap.</h1>
          <p className="lede">
            One AI engine for both sides of hiring. Every match and every gap comes with a quote from the CV or job description that you can check.
          </p>
          <div className="row gap-s wrap">
            <button className="btn primary lg" onClick={() => onPick("applicant")}>I'm applying</button>
            <button className="btn ink lg" onClick={() => onPick("recruiter")}>I'm hiring</button>
          </div>
        </div>

        <figure className="example" aria-label="Example result, sample data">
          <div className="tile ink-tile example-score">
            <span className="ex-label">Example match · sample data</span>
            <span className="ex-num">68<span>/100</span></span>
            <span className="ex-sub">Good foundation · 3 required gaps</span>
          </div>
          <div className="tile example-have">
            <span className="mark have"><Icon name="check" size={13} /> Have</span>
            <strong>Python</strong>
            <span className="ex-quote">“Built a Flask inventory API…”</span>
          </div>
          <div className="tile gap-tile example-gap">
            <span className="mark gap"><Icon name="x" size={13} /> Missing</span>
            <strong>Docker</strong>
            <span className="ex-quote">JD: “containerise services…”</span>
          </div>
        </figure>
      </section>

      <section className="row-tiles">
        <button className="tile ws-tile" onClick={() => onPick("applicant")}>
          <span className="ws-icon"><Icon name="user" size={26} /></span>
          <h2>Applicant</h2>
          <p>Match score, what you have and haven't with quotes, and a roadmap for 4 weeks, 3 months or 6 months.</p>
          <span className="ws-go">Analyse my CV <Icon name="arrowRight" size={16} /></span>
        </button>
        <button className="tile ink-tile ws-tile" onClick={() => onPick("recruiter")}>
          <span className="ws-icon"><Icon name="users" size={26} /></span>
          <h2>Recruiter</h2>
          <p>Candidates side by side against one role, a recommendation with a runner-up, and a skill graph that shows the gaps.</p>
          <span className="ws-go">Compare candidates <Icon name="arrowRight" size={16} /></span>
        </button>
        <div className="tile engine-tile">
          <h2>One engine, two views</h2>
          <ol className="engine-steps">
            <li><span className="step-n ink">1</span>The recruiter's role sets the required skills.</li>
            <li><span className="step-n accent">2</span>The engine matches and cites, with strict schemas and an automatic retry.</li>
            <li><span className="step-n gap">3</span>Both sides see the same gaps.</li>
          </ol>
          <p className="fine"><Icon name="shield" size={14} /> Scoring ignores name, gender, age and photos.</p>
        </div>
      </section>
    </div>
  );
}
