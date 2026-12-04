import { Router } from "express";
import multer from "multer";
import { PDFParse } from "pdf-parse"; // v2 API (pdfjs 5). v1 breaks on newer Node versions

const MAX_MB = 8;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } });
const router = Router();

/** Turn multer's errors (file too big, wrong field, too many files) into clear 4xx answers instead of a 500. */
function receiveFile(req, res, next) {
  upload.single("file")(req, res, (err) => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE")
      return res.status(413).json({ error: `File is larger than ${MAX_MB} MB. Upload a smaller PDF, or paste the CV text.` });
    if (err instanceof multer.MulterError)
      return res.status(400).json({ error: `Upload one file in the 'file' field (${err.message}).` });
    next(err);
  });
}

router.post("/parse-cv", receiveFile, async (req, res) => {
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
      const isPdf = name.endsWith(".pdf") || f.mimetype === "application/pdf";
      return res.status(422).json({
        error: isPdf
          ? "Could not extract text. The PDF may be scanned/image-only. Please paste the CV text instead."
          : "The file is empty or too short to be a CV. Please check the file or paste the text.",
      });
    }
    res.json({ text, chars: text.length, filename: f.originalname });
  } catch (e) {
    res.status(422).json({ error: `Could not read this file (${e.message}). Try another file or paste the text.` });
  }
});

export default router;
