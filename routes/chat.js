const express = require("express");
const router = express.Router();
const Groq = require("groq-sdk");
const multer = require("multer");
const { tavily } = require("@tavily/core");
const { MemoryClient } = require("mem0ai");
const { classifyQuery } = require("../utils/classifier");

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const tavilyClient = tavily({ apiKey: process.env.TAVILY_API_KEY });
const memory = new MemoryClient({ apiKey: process.env.MEM0_API_KEY });
const upload = multer();

// Model selection based on task
function getModel(type) {
  switch (type) {
    case "coding":
      return "llama-3.3-70b-versatile";
    case "reasoning":
      return "qwen-qwq-32b";
    default:
      return "llama-3.3-70b-versatile";
  }
}
router.post("/", async (req, res) => {
  try {
    const { message, userId = "abhijeet", history = [] } = req.body;

    if (!message) {
      return res.status(400).json({ error: "Message is required" });
    }

    // Step 1 — Classify the query
    const queryType = classifyQuery(message);
    console.log(`Query type: ${queryType}`);

    // Step 2 — Recall memory
    let memoryContext = "";
    try {
      const memories = await memory.search(message, {
        user_id: userId,
        limit: 3,
      });
      if (memories.length > 0) {
        memoryContext = memories.map((m) => m.memory).join("\n");
        console.log("Memory recalled:", memoryContext);
      }
    } catch (err) {
      console.log("Memory recall skipped:", err.message);
    }

    // Step 3 — Web search if needed
    let searchContext = "";
    if (queryType === "search") {
      try {
        const results = await tavilyClient.search(message, {
          maxResults: 3,
        });
        searchContext = results.results
          .map((r) => `${r.title}: ${r.content}`)
          .join("\n\n");
        console.log("Search completed");
      } catch (err) {
        console.log("Search skipped:", err.message);
      }
    }

    // Step 4 — Build system prompt
    const systemPrompt = `
You are an intelligent AI assistant with expertise in software 
engineering, system design, and full stack development.

${memoryContext ? `What you remember about the user:\n${memoryContext}` : ""}
${searchContext ? `Current web search results:\n${searchContext}` : ""}

When answering:
- Think step by step
- Give production quality answers
- Be concise but complete
- For code: always explain what it does
        `.trim();

    // Step 5 — Call Groq
    const model = getModel(queryType);
    console.log(`Using model: ${model}`);

    const messages = [
      { role: "system", content: systemPrompt },
      ...history.slice(-6).map((m) => ({
        role: m.role === "user" ? "user" : "assistant",
        content: m.content,
      })),
      { role: "user", content: message },
    ];

    const response = await groq.chat.completions.create({
      model,
      messages,
      max_tokens: 2048,
      temperature: 0.7,
    });

    const answer = response.choices[0].message.content;

    // Step 6 — Save to memory
    try {
      await memory.add(
        [
          { role: "user", content: message },
          { role: "assistant", content: answer },
        ],
        { user_id: userId },
      );
    } catch (err) {
      console.log("Memory save skipped:", err.message);
    }

    // Step 7 — Return response
    return res.json({
      response: answer,
      model: model,
      queryType: queryType,
      searchUsed: queryType === "search",
    });
  } catch (error) {
    console.error("Error:", error.message);
    return res.status(500).json({
      error: "Something went wrong",
      details: error.message,
    });
  }
});

router.post("/vision", upload.single("image"), async (req, res) => {
  try {
    const { message = "Analyze this image", history = [] } = req.body;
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
