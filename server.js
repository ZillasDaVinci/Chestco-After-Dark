// server.ts
import dotenv from "dotenv";
import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var app = express();
var PORT = Number(process.env.PORT) || 3e3;
app.set("trust proxy", 1);
app.use(express.json({ limit: "6mb" }));
function createRateLimiter(maxRequests, windowMs) {
  const hits = /* @__PURE__ */ new Map();
  return (req, res, next) => {
    const ip = (req.ip || req.socket.remoteAddress || "unknown").slice(0, 64);
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({
        error: "Rate limit reached \u2014 please wait a moment before sending another request."
      });
      return;
    }
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 1500) {
      for (const [k, v] of hits) {
        if (!v.some((t) => now - t < windowMs)) hits.delete(k);
      }
    }
    next();
  };
}
var archivistLimiter = createRateLimiter(20, 6e4);
var adminAiLimiter = createRateLimiter(12, 6e4);
var ttsLimiter = createRateLimiter(12, 6e4);
var allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS || "https://chestcoafterdark.com,https://www.chestcoafterdark.com,https://zillasdavinci.github.io").split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean)
);
app.use("/api", (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin.replace(/\/+$/, ""))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
}
var ALLOWED_TTS_VOICES = /* @__PURE__ */ new Set(["Charon", "Kore", "Fenrir", "Puck", "Zephyr"]);
var cachedAudioAi = null;
var cachedAudioKey;
function getAudioGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  if (!cachedAudioAi || cachedAudioKey !== apiKey) {
    cachedAudioKey = apiKey;
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } }
    });
  }
  return cachedAudioAi;
}
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "chestco-after-dark",
    aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY")
  });
});
var WORKER_ORIGIN = (process.env.CLOUDFLARE_WORKER_URL || "https://chestco-ai-archivist.zillaswheelsndeals.workers.dev").trim().replace(/\/+$/, "");
var ALLOWED_WORKER_PATHS = /* @__PURE__ */ new Set([
  "/api/health",
  "/api/analytics",
  "/api/visitor-intelligence",
  "/api/visitor-intelligence/summary",
  "/api/installations",
  "/api/installations/summary",
  "/api/google/search",
  "/api/google/start"
]);
app.all("/api/worker/*", async (req, res) => {
  const targetPath = req.path.replace(/^\/api\/worker/, "");
  if (!ALLOWED_WORKER_PATHS.has(targetPath)) {
    res.status(404).json({ error: "Worker endpoint not allowlisted." });
    return;
  }
  if (!["GET", "POST"].includes(req.method)) {
    res.status(405).json({ error: "Method not allowed." });
    return;
  }
  const reqOrigin = req.headers.origin;
  const reqHost = (req.headers["x-forwarded-host"] || req.headers.host || "").toString().split(",")[0].trim();
  if (reqOrigin) {
    try {
      const originHost = new URL(reqOrigin).host;
      if (!reqHost || originHost !== reqHost) {
        res.status(403).json({ error: "Cross-origin proxy request denied." });
        return;
      }
    } catch {
      res.status(403).json({ error: "Invalid origin header." });
      return;
    }
  }
  const queryIndex = req.originalUrl.indexOf("?");
  const search = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : "";
  const upstreamUrl = `${WORKER_ORIGIN}${targetPath}${search}`;
  const upstreamHeaders = {
    Origin: "https://chestcoafterdark.com",
    Accept: "application/json"
  };
  if (typeof req.headers.authorization === "string" && req.headers.authorization.trim()) {
    upstreamHeaders.Authorization = req.headers.authorization.trim();
  }
  let body;
  if (req.method === "POST") {
    body = JSON.stringify(req.body ?? {});
    if (Buffer.byteLength(body, "utf8") > 65536) {
      res.status(413).json({ error: "Payload too large." });
      return;
    }
    upstreamHeaders["Content-Type"] = "application/json";
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2e4);
  try {
    const upstream = await fetch(upstreamUrl, {
      method: req.method,
      headers: upstreamHeaders,
      body,
      signal: controller.signal
    });
    const text = await upstream.text();
    const contentType = upstream.headers.get("content-type") || "application/json; charset=utf-8";
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", contentType);
    res.status(upstream.status).send(text);
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    res.status(isAbort ? 504 : 502).json({
      error: isAbort ? "Upstream Cloudflare Worker timed out." : "Unable to reach Cloudflare Worker."
    });
  } finally {
    clearTimeout(timeout);
  }
});
app.post("/api/archivist", archivistLimiter, async (req, res) => {
  try {
    const { question, archiveContext, allowWebGrounding, history } = req.body ?? {};
    if (typeof question !== "string" || question.trim().length < 2 || question.trim().length > 1e3) {
      res.status(400).json({ error: "Please enter a concise research question (2\u20131000 characters)." });
      return;
    }
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: "The Archivist AI service is not yet configured. Please set GEMINI_API_KEY in Settings > Secrets."
      });
      return;
    }
    const safeContext = typeof archiveContext === "string" ? archiveContext.slice(0, 14e3) : "";
    const safeHistory = Array.isArray(history) ? history.slice(-6).filter(
      (m) => Boolean(m) && (m.role === "user" || m.role === "assistant") && typeof m.text === "string"
    ).map((m) => `${m.role === "user" ? "User" : "The Archivist"}: ${m.text.slice(0, 600)}`).join("\n") : "";
    const systemInstruction = `You are THE ARCHIVIST, the research assistant for Chestco. After Dark \u2014 a documented historical and paranormal research archive dedicated exclusively to Chester County, Pennsylvania.

NON-NEGOTIABLE RULES:
1. NEVER fabricate stories, eyewitness accounts, quotations, dates, documents, or URLs.
2. NEVER present paranormal claims as scientifically proven facts. Always distinguish documented historical fact, published folklore, attributed reports, disputed claims, debunked legends, and unknown information.
3. Prioritize and cite exact case file numbers (e.g., CADA-0001) and source titles provided in the APPROVED ARCHIVE RECORDS below.
4. If the archive does not contain enough verified information to answer a question, explicitly state that clearly rather than guessing.
5. Maintain a measured, scholarly, concise documentary tone. Use clean short sections and bullet points with zero sensationalism.
6. Only include locations connected to Chester County, Pennsylvania (note boundary caveats like Brandywine/Valley Forge clearly).`;
    const promptParts = [
      safeContext ? `APPROVED ARCHIVE RECORDS:
${safeContext}` : "",
      safeHistory ? `RECENT CONVERSATION:
${safeHistory}` : "",
      `RESEARCH QUESTION:
${question.trim()}`
    ].filter(Boolean);
    const prompt = promptParts.join("\n\n");
    const useSearch = Boolean(allowWebGrounding);
    const candidateModels = useSearch ? ["gemini-helium"] : ["gemini-3.5-flash-lite", "gemini-helium"];
    let interaction = null;
    let lastError = null;
    for (const model of candidateModels) {
      try {
        interaction = await ai.interactions.create({
          model,
          input: prompt,
          system_instruction: systemInstruction,
          ...useSearch ? { tools: [{ type: "google_search" }] } : {},
          store: false
        });
        break;
      } catch (err) {
        lastError = err;
        console.warn(`Archivist model ${model} failed, trying fallback:`, err);
      }
    }
    if (!interaction) {
      throw lastError instanceof Error ? lastError : new Error("All AI models failed to respond.");
    }
    const citations = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === "model_output") {
        for (const block of step.content ?? []) {
          if (block.type === "text") {
            for (const ann of block.annotations ?? []) {
              if (ann.type === "url_citation" && ann.url && /^https?:\/\//i.test(ann.url)) {
                if (!citations.some((c) => c.url === ann.url)) {
                  citations.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }
    }
    res.json({
      answer: interaction.output_text || "The archive could not generate a verified response for this inquiry.",
      citations,
      groundedWithWeb: useSearch && citations.length > 0
    });
  } catch (err) {
    console.error("Archivist error:", err);
    const message = err instanceof Error ? err.message : "Unexpected server error.";
    res.status(500).json({ error: `The Archivist encountered an error: ${message}` });
  }
});
app.post("/api/admin/research", adminAiLimiter, async (req, res) => {
  try {
    const { candidateName, municipality, notes } = req.body ?? {};
    if (typeof candidateName !== "string" || candidateName.trim().length < 2 || candidateName.trim().length > 200) {
      res.status(400).json({ error: "Candidate location or legend name is required." });
      return;
    }
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: "GEMINI_API_KEY is required in Settings > Secrets to run grounded historical research."
      });
      return;
    }
    const safeMunicipality = typeof municipality === "string" ? municipality.trim().slice(0, 120) : "Chester County";
    const safeNotes = typeof notes === "string" ? notes.trim().slice(0, 1e3) : "";
    const systemInstruction = `You are a historical research analyst preparing an UNPUBLISHED research draft for the Chestco. After Dark archive (Chester County, Pennsylvania ONLY).
Verify whether the subject is genuinely inside or historically tied to Chester County, PA.
Separate:
- Documented Historical Facts
- Published Folklore / Earliest Known Sources
- Reported Paranormal Claims (attributed only)
- Alternative / Debunking Explanations
- Missing Citations & Research Flags (e.g., private property caution, county boundary overlap, uncertain dates, lack of primary archival record, copyright restrictions).
NEVER invent citations, URLs, or paranormal accounts. If no credible folklore exists, explicitly note that.`;
    const prompt = `Research candidate: "${candidateName.trim()}"
Municipality (Chester County, PA): ${safeMunicipality}
Researcher notes: ${safeNotes || "None"}

Provide a concise, source-grounded editorial dossier draft plus a bulleted list of verification flags for administrator review.`;
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      system_instruction: systemInstruction,
      tools: [{ type: "google_search" }],
      store: false
    });
    const citations = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === "model_output") {
        for (const block of step.content ?? []) {
          if (block.type === "text") {
            for (const ann of block.annotations ?? []) {
              if (ann.type === "url_citation" && ann.url && /^https?:\/\//i.test(ann.url)) {
                if (!citations.some((c) => c.url === ann.url)) {
                  citations.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }
    }
    const draftText = interaction.output_text || "";
    const autoFlags = [];
    if (citations.length === 0) autoFlags.push("Missing verifiable web citations \u2014 manual archival lookup required");
    if (citations.length < 2) autoFlags.push("Single source only \u2014 seek independent corroboration before publishing");
    if (/private|residential|trespass/i.test(draftText)) autoFlags.push("Access caution \u2014 verify public vs. private property status");
    if (/montgomery|delaware county|berks|lancaster/i.test(draftText)) autoFlags.push("County boundary review \u2014 confirm Chester County connection");
    if (/copyright|subscription|paywall/i.test(draftText)) autoFlags.push("Possible copyright restriction \u2014 cite without reproducing full text");
    if (/unverified|unclear|unknown|no evidence/i.test(draftText)) autoFlags.push("Contains uncertain/unknown claims \u2014 mark clearly in Fact vs. Folklore");
    res.json({
      draftSummary: draftText,
      citations,
      flags: autoFlags,
      stage: "Source Review"
    });
  } catch (err) {
    console.error("Admin research error:", err);
    const message = err instanceof Error ? err.message : "Unexpected research error.";
    res.status(500).json({ error: `Research pipeline failed: ${message}` });
  }
});
app.post("/api/admin/script", adminAiLimiter, async (req, res) => {
  try {
    const { caseFile, duration } = req.body ?? {};
    if (!caseFile || typeof caseFile.title !== "string") {
      res.status(400).json({ error: "Valid case file data is required." });
      return;
    }
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: "GEMINI_API_KEY is required in Settings > Secrets to generate scripts."
      });
      return;
    }
    const targetSeconds = duration === 120 ? 120 : 60;
    const context = JSON.stringify({
      caseNumber: caseFile.caseNumber,
      title: caseFile.title,
      municipality: caseFile.municipality,
      category: caseFile.category,
      historicalFacts: caseFile.factVsFolklore?.historicalFact,
      documentedFolklore: caseFile.factVsFolklore?.documentedFolklore,
      reportedExperience: caseFile.factVsFolklore?.reportedExperience,
      alternativeExplanations: caseFile.alternativeExplanations,
      sources: (caseFile.sources || []).map((s) => ({
        title: s.title,
        author: s.author,
        publisher: s.publisher
      }))
    });
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Create a source-grounded ${targetSeconds}-second TikTok script for @chestcoafterdark based ONLY on this approved archive case file:
${context}

Return:
1. Hook (first 3 seconds)
2. Narration Script (marked with estimated timestamps, calm atmospheric documentary tone)
3. On-Screen Source Citations Checklist
4. TikTok Caption & Hashtags (including #ChestcoAfterDark #ChesterCountyPA)
5. Respectful reminder regarding private property / public access if applicable.

NEVER add fictional details or unverified claims not present in the case file.`,
      system_instruction: "You are the lead documentary scriptwriter for @chestcoafterdark (Chestco. After Dark). Write grounded, respectful, cinematic historical scripts that clearly distinguish history from folklore.",
      store: false
    });
    res.json({
      script: interaction.output_text || "",
      duration: targetSeconds
    });
  } catch (err) {
    console.error("Script generator error:", err);
    const message = err instanceof Error ? err.message : "Unexpected script generation error.";
    res.status(500).json({ error: `Script generator failed: ${message}` });
  }
});
app.post("/api/admin/ocr", adminAiLimiter, async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body ?? {};
    if (typeof imageBase64 !== "string" || typeof mimeType !== "string" || !/^image\/(png|jpeg|webp|gif)$/i.test(mimeType)) {
      res.status(400).json({ error: "Valid base64 image (PNG, JPEG, WebP, or GIF) is required." });
      return;
    }
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: "GEMINI_API_KEY is required in Settings > Secrets for OCR transcription."
      });
      return;
    }
    const cleaned = imageBase64.replace(/^data:[^;]+;base64,/, "");
    if (cleaned.length > 5e6) {
      res.status(400).json({ error: "Image is too large (max ~3.5MB)." });
      return;
    }
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: [
        { type: "image", mime_type: mimeType, data: cleaned },
        {
          type: "text",
          text: "Transcribe all visible historical text from this archival document scan accurately. Mark illegible words as [illegible]. Do not guess missing dates or fabricate unreadable names."
        }
      ],
      store: false
    });
    res.json({
      transcription: interaction.output_text || "",
      disclaimer: "Machine-generated OCR transcription \u2014 verify against original archival scan."
    });
  } catch (err) {
    console.error("OCR error:", err);
    const message = err instanceof Error ? err.message : "Unexpected OCR error.";
    res.status(500).json({ error: `OCR failed: ${message}` });
  }
});
app.post("/api/tts", ttsLimiter, async (req, res) => {
  try {
    const { text, voice } = req.body ?? {};
    if (typeof text !== "string" || text.trim().length < 2) {
      res.status(400).json({ error: "Please provide text to narrate." });
      return;
    }
    const audioAi = getAudioGeminiClient();
    if (!audioAi) {
      res.status(503).json({
        error: "AI narration requires GEMINI_API_KEY configured in Settings > Secrets."
      });
      return;
    }
    const selectedVoice = typeof voice === "string" && ALLOWED_TTS_VOICES.has(voice) ? voice : "Charon";
    const cleanedText = text.replace(/[#*_`>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 3200);
    const interaction = await audioAi.interactions.create({
      model: "gemini-3.8-flash-lite-tts",
      input: [
        {
          type: "text",
          text: cleanedText,
          annotations: [
            {
              type: "speech_metadata",
              style: "Calm, measured, authoritative historical documentary narrator with subtle atmospheric gravity."
            }
          ]
        }
      ],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: [
          {
            language: "en-US",
            voice: selectedVoice
          }
        ]
      },
      store: false
    });
    const audioBase64 = interaction.output_audio?.data;
    if (!audioBase64) {
      res.status(502).json({ error: "Voice service returned no audio stream." });
      return;
    }
    res.json({
      audioBase64,
      mimeType: "audio/wav",
      voice: selectedVoice,
      truncated: text.trim().length > 3200
    });
  } catch (err) {
    console.error("TTS error:", err);
    const message = err instanceof Error ? err.message : "Unexpected narration error.";
    res.status(500).json({ error: `Narration failed: ${message}` });
  }
});
async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      const indexFile = path.resolve(distPath, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build output not found. Run npm run build.");
      }
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Chestco. After Dark server listening on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
