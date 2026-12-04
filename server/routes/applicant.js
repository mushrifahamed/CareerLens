import { Router } from "express";
import { askJSON } from "../ai.js";
import { analyzeSchema } from "../schemas.js";
import { ANALYZE_SYSTEM } from "../prompts.js";

const router = Router();
const TIMEFRAMES = ["4 weeks", "3 months", "6 months"];
const clamp = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

router.post("/analyze", async (req, res, next) => {
  try {
    const { cvText, jdText, timeframe = "3 months" } = req.body || {};
    if (!cvText?.trim() || !jdText?.trim()) return res.status(400).json({ error: "cvText and jdText are required." });
    if (!TIMEFRAMES.includes(timeframe))
      return res.status(400).json({ error: `timeframe must be one of: ${TIMEFRAMES.join(", ")}` });

    const user = `TIMEFRAME: ${timeframe}\n\n=== JOB DESCRIPTION ===\n${jdText.slice(0, 8000)}\n\n=== CV ===\n${cvText.slice(0, 12000)}`;
    const out = await askJSON(ANALYZE_SYSTEM, user, analyzeSchema);
    out.matchScore = clamp(out.matchScore);
    out.timeframe = timeframe;
    res.json(out);
  } catch (e) {
    next(e);
  }
});

export default router;
