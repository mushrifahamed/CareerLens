import { Router } from "express";
import multer from "multer";
import { PDFParse } from "pdf-parse"; // v2 API (pdfjs 5). v1 breaks on newer Node versions

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });
const router = Router();

router.post("/parse-cv", upload.single("file"), async (req, res) => {
  const f = req.file;
  if (!f) return res.status(400).json({ error: "No file uploaded (field name must be 'file')." });
  const name = f.originalname.toLowerCase();
  try {
    let text = "";
    if (name.endsWith(".pdf") || f.mimetype === "application/pdf") {
      const parser = new PDFParse({ data: new Uint8Array(f.buffer) });
      try {
        text = (await parser.getText()).text || "";
      } finally {
        await parser.destroy().catch(() => {});
      }
      text = text.replace(/^-- \d+ of \d+ --$/gm, ""); // drop page markers
    } else if (name.endsWith(".txt") || name.endsWith(".md") || f.mimetype.startsWith("text/")) {
      text = f.buffer.toString("utf8");
    } else {
      return res.status(415).json({ error: "Unsupported file type. Upload a PDF or .txt file, or paste the text." });
    }
    text = text.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (text.length < 30) {
      return res.status(422).json({
        error: "Could not extract text. The PDF may be scanned/image-only. Please paste the CV text instead.",
      });
    }
    res.json({ text, chars: text.length, filename: f.originalname });
  } catch (e) {
    res.status(422).json({ error: `Could not read this file (${e.message}). Try another file or paste the text.` });
  }
});

export default router;
