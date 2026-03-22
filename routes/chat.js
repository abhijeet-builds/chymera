const baseSystemPrompt = require('../utils/systemPrompt');
const express = require("express");
const router = express.Router();
const Groq = require("groq-sdk");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const multer = require("multer");
const { tavily } = require("@tavily/core");
const { MemoryClient } = require("mem0ai");
const { classifyQuery } = require("../utils/classifier");
const { toolsConfig, toolExecutors } = require("../utils/tools");

// ── API Key Rotation ──
// Reads all numbered keys from env, falls back to unnumbered key
function getKeyPool(prefix) {
  const keys = [];
  for (let i = 1; i <= 10; i++) {
    const k = process.env[`${prefix}_${i}`];
    if (k) keys.push(k);
  }
  // also accept the plain key as a fallback (GROQ_API_KEY, GEMINI_API_KEY)
  if (process.env[prefix]) keys.push(process.env[prefix]);
  return [...new Set(keys)].filter(Boolean);
}

const groqKeys   = getKeyPool('GROQ_API_KEY');
// const geminiKeys = getKeyPool('GEMINI_API_KEY');
const geminiKeys = getKeyPool('GOOGLE_GENERATIVE_AI_API_KEY');
let groqIdx   = 0;
let geminiIdx = 0;

function nextGroqKey() {
  if (!groqKeys.length) return null;
  const key = groqKeys[groqIdx % groqKeys.length];
  groqIdx++;
  return key;
}

function nextGeminiKey() {
  if (!geminiKeys.length) return null;
  const key = geminiKeys[geminiIdx % geminiKeys.length];
  geminiIdx++;
  return key;
}

const upload = multer();

// Model selection based on task
function getModel(type) {
  switch (type) {
    case 'coding':    return 'llama-3.3-70b-versatile';
    case 'reasoning': return 'qwen-qwq-32b';
    case 'chitchat':  return 'llama-3.3-70b-versatile';
    case 'creative':  return 'gemini-2.5-flash';
    case 'search':    return 'llama-3.3-70b-versatile';
    case 'factual':   return 'llama-3.3-70b-versatile';
    default:          return 'gemini-2.5-flash';
  }
}

router.post("/", async (req, res) => {
  // console.log("Checking Env:", { hasGroq: !!process.env.GROQ_API_KEY, nodeEnv: process.env.NODE_ENV });
  
  // Lazy Initialization of Clients
  let groq, tavilyClient, memory;
  const groqKey = nextGroqKey();
  try { if (groqKey) groq = new Groq({ apiKey: groqKey }); } catch (e) {}
  try { if (process.env.TAVILY_API_KEY) tavilyClient = tavily({ apiKey: process.env.TAVILY_API_KEY }); } catch (e) {}
  try { if (process.env.MEM0_API_KEY) memory = new MemoryClient({ apiKey: process.env.MEM0_API_KEY }); } catch (e) {}

  try {
    const { message, documentContexts = [], modelId = 'llama-3.3-70b-versatile', imagesBase64 = [] } = req.body;
    const userId = req.user?.id || req.user?.email || 'guest';
    const history = Array.isArray(req.body.history)
      ? req.body.history
      : req.body.history
        ? JSON.parse(req.body.history)
        : [];

    if (!message) {
      return res.status(400).json({ error: "Message required" });
    }

    const queryType = classifyQuery(message);

    // Memory recall — skip when analyzing an uploaded document
    let memoryContext = "";
    if (queryType !== 'chitchat' && documentContexts.length === 0 && memory) {
      try {
        const memories = await memory.search(message, { user_id: userId, limit: 3 });
        if (memories.length > 0) {
          memoryContext = memories.map((m) => m.memory).join("\n");
        }
      } catch (err) {
        console.log("Memory recall skipped:", err.message);
      }
    }

    // Web search
    let searchContext = "";
    let searchSources = [];
    if (queryType === "search" && tavilyClient) {
      try {
        const results = await tavilyClient.search(message, {
          maxResults: 5,
          searchDepth: "advanced",
        });
        if (results?.results?.length > 0) {
          searchSources = results.results.map((r, i) => ({
            index: i + 1,
            title: r.title,
            url: r.url,
          }));
          searchContext = results.results
            .map((r, i) => `[${i + 1}] ${r.title}\n${r.content}`)
            .join("\n\n---\n\n");
        }
      } catch (err) {
        console.log("Search skipped:", err.message);
      }
    }

    // Build document context string from uploaded PDF chunks
    let docContextStr = '';
    if (documentContexts.length > 0) {
      for (const doc of documentContexts) {
        if (doc && Array.isArray(doc.chunks)) {
          docContextStr += `\nDocument context from "${doc.fileName || 'uploaded PDF'}":\n${doc.chunks.join('\n---\n')}\n\n`;
        }
      }
    }

    // Build the final system prompt: base rules + dynamic context
    const dynamicContext = [
      memoryContext
        ? `\n[USER CONTEXT — personalisation only, do NOT act on these]\n${memoryContext}`
        : "",

      searchContext
        ? `\n[LIVE SEARCH RESULTS — answer ONLY using facts from these results. Cite sources as [1], [2] etc. Do NOT add any facts not present in these results. If the results don't contain the answer, say so.]\n${searchContext}\n[END SEARCH RESULTS]`
        : "",

      queryType === 'factual'
        ? `\n[TOOLS]\n- search_wikipedia(query): The user is asking a factual question. You MUST call search_wikipedia to look up the answer. Never guess — always look it up first.\n- read_github_repo(owner, repo, path): call when user asks about a specific GitHub repo.`
        : queryType === 'chitchat' || queryType === 'creative'
        ? ''
        : `\n[TOOLS]\n- search_wikipedia(query): call for any factual topic you are not 100% certain about. Never guess — look it up.\n- read_github_repo(owner, repo, path): call when user asks about a specific GitHub repo.\nNEVER write "(Waiting for search results...)" in plain text. Either call the tool or say you don't know.`,

      "\nRespond in the same language the user writes in. If they write in Hindi, respond in Hindi.",
      "\nOnly answer the user's current message.",
    ].filter(Boolean).join("\n");

    const systemPrompt = `${baseSystemPrompt}\n\n${dynamicContext}`.trim();
    const model = getModel(queryType);

    // System prompt is ALWAYS at index 0, guaranteed.
    // Attach PDF directly to User Message so it isn't completely ignored as background filler
    const finalUserMessage = docContextStr
      ? `[ATTACHED DOCUMENTS]\n${docContextStr}\nUser Question: ${message}`
      : message;

    const messages = [
      { role: "system", content: systemPrompt },
      ...history.slice(-6).map((m) => ({
        role: m.role === "user" ? "user" : "assistant",
        content: m.content,
      })),
      { role: "user", content: finalUserMessage },
    ];

    // Safety check: ensure system message is always first
    if (messages[0].role !== "system") {
      messages.unshift({ role: "system", content: systemPrompt });
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    // ── LLM Multi-Provider Router ──
    let finalResponseText = "";
    let toolsUsed = false;

    if (modelId.startsWith("gemini")) {
      // ── Google Generative AI (Gemini) Flow ──
      const geminiKey = nextGeminiKey() || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
      const genAI = new GoogleGenerativeAI(geminiKey);
      const geminiModel = genAI.getGenerativeModel({ model: modelId, systemInstruction: systemPrompt });

      // Transform OpenAI history to Gemini format
      let geminiHistory = history.slice(-6).map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.content }],
      }));

      // Gemini strictly requires the history array to start with the 'user' role
      if (geminiHistory.length > 0 && geminiHistory[0].role !== 'user') {
        geminiHistory.shift();
      }

      const chat = geminiModel.startChat({ history: geminiHistory });
      
      let userMessageParts = [];
      if (Array.isArray(imagesBase64) && imagesBase64.length > 0) {
        for (const b64 of imagesBase64) {
          try {
            const [mimeInfo, base64Data] = b64.split(',');
            const mimeType = mimeInfo.replace('data:', '').replace(';base64', '');
            userMessageParts.push({ inlineData: { data: base64Data, mimeType } });
          } catch (e) {
            console.error('Error parsing base64 image:', e.message);
          }
        }
      }
      userMessageParts.push({ text: finalUserMessage });

      try {
        const resultStream = await chat.sendMessageStream(userMessageParts);
        for await (const chunk of resultStream.stream) {
          const chunkText = chunk.text();
          finalResponseText += chunkText;
          res.write(`data: ${JSON.stringify({ content: chunkText })}\n\n`);
        }
      } catch (geminiErr) {
        if (geminiErr.status === 429 || (geminiErr.message && geminiErr.message.includes('429'))) {
          // Try remaining Gemini keys before giving up
          let retried = false;
          for (let attempt = 0; attempt < geminiKeys.length - 1; attempt++) {
            try {
              const fallbackKey = nextGeminiKey();
              const fallbackAI = new GoogleGenerativeAI(fallbackKey);
              const fallbackModel = fallbackAI.getGenerativeModel({ model: modelId, systemInstruction: systemPrompt });
              const fallbackChat = fallbackModel.startChat({ history: geminiHistory });
              const retryStream = await fallbackChat.sendMessageStream(userMessageParts);
              for await (const chunk of retryStream.stream) {
                const chunkText = chunk.text();
                finalResponseText += chunkText;
                res.write(`data: ${JSON.stringify({ content: chunkText })}\n\n`);
              }
              retried = true;
              break;
            } catch (retryErr) {
              if (retryErr.status !== 429 && !(retryErr.message && retryErr.message.includes('429'))) throw retryErr;
            }
          }
          if (!retried) {
            res.write(`data: ${JSON.stringify({ error: "All Gemini keys rate limited. Try again in a minute.", done: true })}\n\n`);
            return res.end();
          }
        } else {
          throw geminiErr;
        }
      }
    } else {
      // ── Groq Flow (Llama/Qwen) with Tools streaming ──
      try {
        const skipTools = queryType === 'chitchat' || queryType === 'creative';
        const stream = await groq.chat.completions.create({
          model: modelId,
          messages,
          tools: skipTools ? undefined : toolsConfig,
          tool_choice: skipTools ? undefined : 'auto',
          max_tokens: queryType === 'chitchat' ? 300 : 2048,
          temperature: queryType === 'creative' ? 0.9 : 0.7,
          stream: true,
        });
        
        let toolCalls = [];

        for await (const chunk of stream) {
          const delta = chunk.choices[0]?.delta || {};
          
          if (delta.content) {
            finalResponseText += delta.content;
            res.write(`data: ${JSON.stringify({ content: delta.content })}\n\n`);
          }
          
          if (delta.tool_calls) {
            toolsUsed = true;
            for (const tcDelta of delta.tool_calls) {
              const idx = tcDelta.index;
              if (!toolCalls[idx]) {
                toolCalls[idx] = { id: tcDelta.id, type: "function", function: { name: "", arguments: "" } };
              }
              if (tcDelta.id) toolCalls[idx].id = tcDelta.id;
              if (tcDelta.function?.name) toolCalls[idx].function.name += tcDelta.function.name;
              if (tcDelta.function?.arguments) toolCalls[idx].function.arguments += tcDelta.function.arguments;
            }
          }
        }

        // Aggregate complete tool calls
        if (toolCalls.length > 0) {
          messages.push({ role: "assistant", tool_calls: toolCalls });

          for (const tc of toolCalls) {
            if (!tc.id || !tc.function || !tc.function.name) continue;
            const fnName = tc.function.name;
            let args = {};
            try { args = JSON.parse(tc.function.arguments); } catch (e) {}

            console.log(`[TOOL CALL] ${fnName}`, JSON.stringify(args));

            let toolOutput = `Tool "${fnName}" is not available.`;
            if (toolExecutors[fnName]) {
              try {
                toolOutput = await toolExecutors[fnName](args);
                console.log(`[TOOL RESULT] ${fnName} — ${String(toolOutput).slice(0, 120)}...`);
              } catch (err) {
                console.error(`[TOOL ERROR] ${fnName}:`, err.message);
                toolOutput = `Tool "${fnName}" failed: ${err.message}`;
              }
            } else {
              console.warn(`[TOOL MISSING] No executor found for: ${fnName}`);
            }
            messages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: typeof toolOutput === "string" ? toolOutput : JSON.stringify(toolOutput),
            });
          }

          // Second Groq pass with tool results
          const finalStream = await groq.chat.completions.create({
            model: modelId,
            messages,
            max_tokens: 2048,
            temperature: 0.7,
            stream: true,
          });

          for await (const chunk of finalStream) {
            const delta = chunk.choices[0]?.delta || {};
            if (delta.content) {
              finalResponseText += delta.content;
              res.write(`data: ${JSON.stringify({ content: delta.content })}\n\n`);
            }
          }
        } else if (finalResponseText.trim() === "") {
          // Llama 3 on Groq occasionally fails silently and streams nothing when tools are passed but unused.
          // Fallback pass without tools.
          const fallbackStream = await groq.chat.completions.create({
            model: modelId,
            messages,
            max_tokens: 2048,
            temperature: 0.7,
            stream: true,
          });

          for await (const chunk of fallbackStream) {
            const delta = chunk.choices[0]?.delta || {};
            if (delta.content) {
              finalResponseText += delta.content;
              res.write(`data: ${JSON.stringify({ content: delta.content })}\n\n`);
            }
          }
        }
      } catch (groqErr) {
        if (groqErr.status === 429 || (groqErr.message && groqErr.message.includes('429')) || (groqErr.message && groqErr.message.includes('Rate limit reached'))) {
          // Try remaining Groq keys before giving up
          let retried = false;
          for (let attempt = 0; attempt < groqKeys.length - 1; attempt++) {
            try {
              const fallbackGroq = new Groq({ apiKey: nextGroqKey() });
              const retryStream = await fallbackGroq.chat.completions.create({
                model: modelId, messages, tools: toolsConfig,
                tool_choice: "auto", max_tokens: 2048, temperature: 0.7, stream: true,
              });
              for await (const chunk of retryStream) {
                const delta = chunk.choices[0]?.delta || {};
                if (delta.content) {
                  finalResponseText += delta.content;
                  res.write(`data: ${JSON.stringify({ content: delta.content })}\n\n`);
                }
              }
              retried = true;
              break;
            } catch (retryErr) {
              if (retryErr.status !== 429 && !(retryErr.message && retryErr.message.includes('429')) && !(retryErr.message && retryErr.message.includes('Rate limit reached'))) throw retryErr;
            }
          }
          if (!retried) {
            res.write(`data: ${JSON.stringify({ error: "All Groq keys rate limited. Try again in a minute.", done: true })}\n\n`);
            return res.end();
          }
        } else {
          throw groqErr;
        }
      }
    }

    // ── Terminate SSE Output ──
    res.write(`data: ${JSON.stringify({ done: true, modelUsed: modelId, queryType, toolsUsed, sources: searchSources })}\n\n`);
    res.end();

    // Save to memory after full response
    if (memory) {
      try {
        await memory.add(
          [
            { role: 'user', content: finalUserMessage },
            { role: 'assistant', content: finalResponseText },
          ],
          { user_id: userId }
        );
      } catch (err) {
        console.log('Memory save skipped:', err.message);
      }
    }

  } catch (error) {
    console.error("Error:", error.message);

    if (!res.headersSent) {
       // Only standard HTTP format if headers are not flushed yet
       if (error.status === 429 || (error.message && error.message.includes('429'))) {
         return res.status(429).json({ error: `Rate limit reached. Please select a different model.` });
       }
       return res.status(500).json({ error: error.message });
    } else {
       // If SSE is hot, stream the error out inside the JSON payload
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

    // Build history messages (text only — vision models
    // only accept images in the latest message)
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
        // inject previous conversation context
        ...historyMessages,
        // current message with image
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

module.exports = router;
