import { Router } from "express";
import { extractRequirements, assessCandidate, buildRoadmap } from "../pipeline.js";
import { toApplicantView, PRIORITY_WEIGHT, STATUS_CREDIT } from "../scoring.js";

const router = Router();
const TIMEFRAMES = ["4 weeks", "3 months", "6 months"];

router.post("/analyze", async (req, res, next) => {
  try {
    const { cvText, jdText, timeframe = "3 months" } = req.body || {};
    if (!cvText?.trim() || !jdText?.trim()) return res.status(400).json({ error: "cvText and jdText are required." });
    if (!TIMEFRAMES.includes(timeframe))
      return res.status(400).json({ error: `timeframe must be one of: ${TIMEFRAMES.join(", ")}` });

    const { roleTitle, requirements, security: jdSecurity } = await extractRequirements(jdText);
    const assessment = await assessCandidate(requirements, cvText);
    const { matches, gaps } = toApplicantView(assessment.breakdown);
    const roadmap = await buildRoadmap({ roleTitle, timeframe, gaps, matches });

    res.json({
      // fields the UI already uses
      matchScore: assessment.score,
      summary: assessment.summary,
      matches,
      gaps,
      roadmap,
      timeframe,
      // new: explainable scoring
      roleTitle,
      requirements,
      breakdown: assessment.breakdown,
      mustHave: assessment.mustHave,
      // new: prompt-injection guard report (lines aimed at the AI are removed before analysis)
      security: { cv: assessment.security, jd: jdSecurity },
      scoring: {
        method: "weighted-rubric",
        weights: PRIORITY_WEIGHT,
        credit: STATUS_CREDIT,
        earned: assessment.earned,
        possible: assessment.possible,
      },
    });
  } catch (e) {
    next(e);
  }
});

export default router;
