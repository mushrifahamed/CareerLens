// Fictional sample data for quick demos.
export const SAMPLE_JD = `Junior Full Stack Engineer - Treinetic Labs
We are looking for a Full Stack Engineer to build compliance dashboards.
Requirements:
- 2+ years experience with React and modern JavaScript/TypeScript
- Solid Node.js and Express REST API development
- Experience with SQL databases (PostgreSQL preferred)
- Docker and CI/CD (GitHub Actions) experience
- Basic cloud knowledge (AWS or Azure)
- Unit/integration testing (Jest)
Nice to have: experience integrating LLM APIs, Python scripting.`;

export const SAMPLE_CVS = [
  {
    name: "Candidate A",
    cvText: `Software Engineer, 3 years experience.
Skills: React, TypeScript, Node.js, Express, PostgreSQL, Docker, Jest.
Experience:
- Built a React + TypeScript admin dashboard used by 2,000 users at ShopFlow.
- Designed REST APIs with Node.js and Express backed by PostgreSQL.
- Containerised services with Docker and wrote Jest unit tests.
Projects: Invoice tracker (React, Express, PostgreSQL).
Education: BSc Computer Science.`,
  },
  {
    name: "Candidate B",
    cvText: `Backend Developer, 4 years experience.
Skills: Python, Django, PostgreSQL, AWS (EC2, S3), Docker, GitHub Actions, pytest.
Experience:
- Developed Django REST services for a logistics platform on AWS.
- Set up CI/CD pipelines with GitHub Actions and Docker deployments.
- Wrote a Python script integrating the OpenAI API to summarise support tickets.
Basic HTML/CSS; limited JavaScript exposure.
Education: BSc Information Systems.`,
  },
  {
    name: "Candidate C",
    cvText: `Recent graduate, internship 6 months.
Skills: HTML, CSS, JavaScript, React basics, Git.
Experience:
- Intern at WebWorks: built landing pages using React and CSS.
- Final-year project: a to-do app with React and local storage.
No backend or database experience yet. Currently learning Node.js.
Education: BSc Software Engineering.`,
  },
];

export const SAMPLE_CV_SINGLE = SAMPLE_CVS[2].cvText;
