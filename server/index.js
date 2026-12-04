import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env") }); // ROOT .env (must run before importing ai.js consumers use env)

const { default: express } = await import("express");
const { default: cors } = await import("cors");
const { OLLAMA_URL, MODEL, aiStats, pingModel } = await import("./ai.js");
if (!OLLAMA_URL) {
  console.error("OLLAMA_URL is not set. Add the company-provided Ollama endpoint to .env in the repo root (see README).");
  process.exit(1);
}
const { default: applicant } = await import("./routes/applicant.js");
const { default: recruiter } = await import("./routes/recruiter.js");
const { default: upload } = await import("./routes/upload.js");

const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" }));

// Liveness: instant. Add ?deep=1 for a real model round-trip (cached 15s) to check the shared endpoint.
app.get("/api/health", async (req, res) => {
  const deep = req.query.deep === "1" || req.query.deep === "true";
  const model = deep ? await pingModel() : undefined;
  const ai = aiStats();
  const degraded = ai.breaker.state !== "closed" || (deep && !model.reachable);
  res.status(degraded ? 503 : 200).json({ ok: !degraded, model: MODEL, ...(deep && { modelCheck: model }), ai });
});
app.use("/api", upload);
app.use("/api/applicant", applicant);
app.use("/api/recruiter", recruiter);
app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

// Serve built client in production
const dist = path.join(__dirname, "..", "client", "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

// Central error handler -> always JSON
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error("[error]", err.message);
  const status = err.status || (err.type === "entity.too.large" ? 413 : 500);
  if (err.retryAfterMs) res.set("Retry-After", String(Math.ceil(err.retryAfterMs / 1000)));
  res.status(status).json({ error: err.message || "Internal error" });
});

const PORT = Number(process.env.PORT) || 5000;
app.listen(PORT, () => console.log(`CareerLens API on http://localhost:${PORT} -> ${MODEL}`));
