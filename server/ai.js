// All AI traffic goes through the company-provided Ollama endpoint (gemma4:26b).
// No API keys are used or stored anywhere.
export const OLLAMA_URL = (process.env.OLLAMA_URL || "https://ollama.tools-treinetic.xyz").replace(/\/$/, "");
export const MODEL = process.env.OLLAMA_MODEL || "gemma4:26b";
const TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 120000;
// gemma4 is a "thinking" model. With thinking ON, long hidden reasoning can eat the token budget and
// return EMPTY content (done_reason "length") and is 3-5x slower. Default OFF; set AI_THINK=true to enable.
const THINK = String(process.env.AI_THINK || "false").toLowerCase() === "true";

export class AIError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = "AIError";
    this.status = status;
  }
}

async function callOllama(body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODEL, stream: false, think: THINK, ...body }),
      signal: ctrl.signal,
    });
    if (!r.ok) {
      const t = await r.text().catch(() => "");
      throw new AIError(`AI endpoint returned ${r.status}. ${t.slice(0, 200)}`);
    }
    const data = await r.json();
    return data?.message?.content ?? "";
  } catch (e) {
    if (e instanceof AIError) throw e;
    if (e.name === "AbortError")
      throw new AIError(`AI model timed out after ${TIMEOUT_MS / 1000}s. Try again or use shorter input.`, 504);
    throw new AIError(`Could not reach AI endpoint (${e.cause?.code || e.message}). Check Wi-Fi / OLLAMA_URL.`, 503);
  } finally {
    clearTimeout(timer);
  }
}

/** Free-text chat. messages = [{role, content}] */
export async function chat(messages) {
  return callOllama({ messages });
}

function validate(obj, schema, path = "result") {
  if (schema.type === "object") {
    if (obj === null || typeof obj !== "object" || Array.isArray(obj)) return `${path} must be an object`;
    for (const key of schema.required || []) {
      if (!(key in obj)) return `${path}.${key} is missing`;
    }
    for (const [k, sub] of Object.entries(schema.properties || {})) {
      if (k in obj) {
        const err = validate(obj[k], sub, `${path}.${k}`);
        if (err) return err;
      }
    }
  } else if (schema.type === "array") {
    if (!Array.isArray(obj)) return `${path} must be an array`;
    for (let i = 0; i < obj.length; i++) {
      const err = schema.items ? validate(obj[i], schema.items, `${path}[${i}]`) : null;
      if (err) return err;
    }
  } else if (schema.type === "string") {
    if (typeof obj !== "string") return `${path} must be a string`;
  } else if (schema.type === "number" || schema.type === "integer") {
    if (typeof obj !== "number" || Number.isNaN(obj)) return `${path} must be a number`;
  }
  return null;
}

function parseLoose(text) {
  try {
    return JSON.parse(text);
  } catch {
    // strip markdown fences / surrounding prose
    const m = text.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error("no JSON found");
  }
}

/**
 * Structured output. The JSON schema is sent in `format` (enforced by Ollama),
 * then validated server-side. ONE retry on parse/validation failure.
 */
export async function askJSON(system, user, schema) {
  let lastErr = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const retryNote =
      attempt === 2
        ? `\n\nYour previous reply was invalid (${lastErr}). Reply again with ONLY valid JSON matching the schema.`
        : "";
    const content = await callOllama({
      format: schema,
      options: { temperature: 0.2, num_predict: 6144 },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user + retryNote },
      ],
    });
    try {
      const obj = parseLoose(content);
      const err = validate(obj, schema);
      if (!err) return obj;
      lastErr = err;
    } catch (e) {
      lastErr = `invalid JSON: ${e.message}`;
    }
    console.warn(`[ai] attempt ${attempt} failed: ${lastErr}`);
  }
  throw new AIError(`AI returned malformed output twice (${lastErr}). Please retry.`, 502);
}
