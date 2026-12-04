async function request(url, options = {}) {
  let res;
  try {
    res = await fetch(url, options);
  } catch {
    throw new Error("Cannot reach the server. Is `npm run dev` running?");
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON response */
  }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

const post = (url, body) =>
  request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const analyze = (cvText, jdText, timeframe) => post("/api/applicant/analyze", { cvText, jdText, timeframe });
export const evaluate = (jdText, candidates) => post("/api/recruiter/evaluate", { jdText, candidates });
export const buildGraph = (jdText, candidates) => post("/api/recruiter/graph", { jdText, candidates });
export const parseCv = (file) => {
  const fd = new FormData();
  fd.append("file", file);
  return request("/api/parse-cv", { method: "POST", body: fd });
};
