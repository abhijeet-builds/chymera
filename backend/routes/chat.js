const express = require("express");
const router = express.Router();
const Groq = require("groq-sdk");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const multer = require("multer");
const { tavily } = require("@tavily/core");
const { MemoryClient } = require("mem0ai");
const { classifyQuery } = require("../utils/classifier");
const baseSystemPrompt = require("../utils/systemPrompt");
const {
  nextGroqKey, nextGeminiKey,
  getModel, buildSystemPrompt,
  runMemoryRecall, runWebSearch,
  buildDocumentContext, buildMessageHistory,
  buildGeminiHistory, buildUserMessageParts,
  runGroqStream, executeToolCalls,
  runGeminiStream, saveMemory,
} = require("../lib/aiCore");

const upload = multer();

router.post("/", async (req, res) => {
  // Lazy Initialization of Clients
  let groq, tavilyClient, memory;
  const groqKey = nextGroqKey();
  try { if (groqKey) groq = new Groq({ apiKey: groqKey }); } catch (e) {}
  try { if (process.env.TAVILY_API_KEY) tavilyClient = tavily({ apiKey: process.env.TAVILY_API_KEY }); } catch (e) {}
  try { if (process.env.MEM0_API_KEY) memory = new MemoryClient({ apiKey: process.env.MEM0_API_KEY }); } catch (e) {}

  try {
    const { message, documentContexts = [], imagesBase64 = [] } = req.body;
    const userId = req.user?.id || req.user?.email || 'guest';
    const history = Array.isArray(req.body.history)
      ? req.body.history
      : req.body.history
        ? JSON.parse(req.body.history)
        : [];

    if (!message) {
      return res.status(400).json({ error: "Message required" });
    }

    const queryType = classifyQuery(message || '');
    const modelId = req.body.modelId || getModel(queryType);

    const memoryContext = await runMemoryRecall(memory, message, userId, queryType, documentContexts);
    const { searchContext, searchSources } = await runWebSearch(tavilyClient, message, queryType);
    
    const docContextStr = buildDocumentContext(documentContexts);
    const finalUserMessage = docContextStr
      ? `[ATTACHED DOCUMENTS]\n${docContextStr}\nUser Question: ${message}`
      : message;

    const systemPrompt = buildSystemPrompt(baseSystemPrompt, queryType, memoryContext, searchContext);
    const messages = buildMessageHistory(history, systemPrompt, finalUserMessage);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const onToken = (chunk) => res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);

    let finalResponseText = "";
    let toolsUsed = false;

    if (modelId.startsWith("gemini")) {
      const geminiHistory = buildGeminiHistory(history);
      const userParts = buildUserMessageParts(imagesBase64, finalUserMessage);
      finalResponseText = await runGeminiStream(modelId, systemPrompt, geminiHistory, userParts, onToken);
    } else {
      const result = await runGroqStream(new Groq({ apiKey: nextGroqKey() }), modelId, messages, queryType, onToken);
      finalResponseText = result.finalResponseText;
      toolsUsed = result.toolsUsed;
      if (result.toolCalls && result.toolCalls.length > 0) {
        const toolResult = await executeToolCalls(new Groq({ apiKey: nextGroqKey() }), modelId, messages, result.toolCalls, onToken);
        finalResponseText += toolResult.finalResponseText;
      }
    }

    res.write(`data: ${JSON.stringify({ done: true, modelUsed: modelId, queryType, toolsUsed, sources: searchSources })}\n\n`);
    res.end();

    await saveMemory(memory, userId, finalUserMessage, finalResponseText);

  } catch (error) {
    console.error("Error:", error.message);

    if (!res.headersSent) {
       if (error.status === 429 || (error.message && error.message.includes('429'))) {
         return res.status(429).json({ error: `Rate limit reached. Please select a different model.` });
       }
       return res.status(500).json({ error: error.message });
    } else {
       res.write(`data: ${JSON.stringify({ error: error.message || "An unexpected error occurred", done: true })}\n\n`);
       res.end();
    }
  }
});

router.post("/title", async (req, res) => {
  try {
    const { message } = req.body;
    
    let groq;
    try { const titleKey = nextGroqKey(); if (titleKey) groq = new Groq({ apiKey: titleKey }); } catch (e) {}
    if (!groq) return res.status(500).json({ error: "Groq API isn't configured on the server." });

    const response = await groq.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages: [
        {
          role: "system",
          content:
            "Generate a short chat title (max 5 words) from the user message. Return ONLY the title, nothing else. No quotes, no punctuation at end.",
        },
        {
          role: "user",
          content: message,
        },
      ],
      max_tokens: 20,
      temperature: 0.3,
    });

    const title = response.choices[0].message.content.trim();
    return res.json({ title });
  } catch (error) {
    return res.status(500).json({ title: "New conversation" });
  }
});

router.post("/generate-file", async (req, res) => {
  try {
    let groq;
    try {
      const gfKey = nextGroqKey(); if (gfKey) groq = new Groq({ apiKey: gfKey });
    } catch (e) {}
    if (!groq) return res.status(500).json({ error: 'Groq not configured' });

    const { prompt, fileType, fileName } = req.body;

    const response = await groq.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages: [
        {
          role: "system",
          content: `You are a file generator. Generate ${fileType} file content based on the user request. Return ONLY the raw file content — no explanations, no markdown code blocks, no preamble. Just the pure file content ready to save.`,
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      max_tokens: 8192,
      temperature: 0.3,
    });

    const content = response.choices[0].message.content;

    return res.json({
      content,
      fileName: fileName || `nexmind-output.${fileType}`,
      fileType,
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.post("/vision", upload.single("image"), async (req, res) => {
  try {
    let groq;
    try { const visionKey = nextGroqKey(); if (visionKey) groq = new Groq({ apiKey: visionKey }); } catch (e) {}
    if (!groq) return res.status(500).json({ error: 'Groq not configured on the server.' });

    const { message = "Analyze this image" } = req.body;
    const history = Array.isArray(req.body.history)
      ? req.body.history
      : req.body.history
        ? (() => { try { return JSON.parse(req.body.history); } catch { return []; } })()
        : [];
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: "Image is required" });
    }
    const imageBase64 = req.file.buffer.toString("base64");
    const mimeType = req.file.mimetype;

    const historyMessages = history.slice(-6).map((m) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: typeof m.content === "string" ? m.content : "shared an image",
    }));

    const response = await groq.chat.completions.create({
      model: "meta-llama/llama-4-scout-17b-16e-instruct",
      messages: [
        {
          role: "system",
          content: `You are an expert software engineer.
When given an image:
- If it contains CODE -> extract, explain, find bugs, suggest fixes
- If it contains an ERROR -> diagnose and give the exact fix
- If it contains a UI -> describe layout and suggest improvements
- If it contains a DIAGRAM -> explain what it represents
Be technically precise. Never just describe visually.`,
        },
        ...historyMessages,
        {
          role: "user",
          content: [
            {
              type: "text",
              text: message,
            },
            {
              type: "image_url",
              image_url: {
                url: `data:${mimeType};base64,${imageBase64}`,
              },
            },
          ],
        },
      ],
      max_tokens: 2048,
      temperature: 0.3,
    });

    return res.json({
      response: response.choices[0].message.content,
      model: "meta-llama/llama-4-scout-17b-16e-instruct",
    });
  } catch (error) {
    console.error("Vision error:", error.message);
    return res.status(500).json({
      error: "Vision failed",
      details: error.message,
    });
  }
});
router.post('/transcribe', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No audio provided' });
    }

    const groqKey = nextGroqKey();
    if (!groqKey) return res.status(500).json({ error: 'Groq not configured' });

    // The currently installed groq-sdk lacks the .audio endpoint method.
    // Instead of forcing an npm update, we bypass it with standard fetch/FormData.
    const formData = new FormData();
    const audioBlob = new Blob([req.file.buffer], { 
      type: req.file.mimetype || 'audio/webm' 
    });
    
    formData.append('file', audioBlob, 'audio.webm');
    formData.append('model', 'whisper-large-v3-turbo');
    formData.append('response_format', 'json');
    formData.append('language', 'en');

    const groqRes = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${groqKey}`
      },
      body: formData
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      throw new Error(`Groq API error: ${errText}`);
    }

    const transcription = await groqRes.json();

    return res.json({ transcript: transcription.text?.trim() || '' });

  } catch (err) {
    console.error('Transcribe error:', err.message);
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
