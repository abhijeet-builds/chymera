# Frontend Handoff: Backend Status

This file summarizes the backend features currently implemented so the frontend can be updated accordingly.

## Backend directory
- Entry point: `server.js`
- Chat routes: `routes/chat.js`
- Utilities: `utils/classifier.js`, `utils/tools.js`

## Base URL
- API base: `http://localhost:8080`

## Endpoint: POST /chat
- Purpose: Text chat with memory, optional web search, and streaming responses.
- Content-Type: `application/json`
- Request body:
  - `message` (string, required)
  - `userId` (string, optional, default: "abhijeet")
  - `history` (array or JSON string, optional)

### History format
- `history` is an array of messages with shape:
  - `{ role: "user" | "assistant", content: string }`
- For JSON requests, `history` can be a real array.
- If sent as a string, backend will parse it as JSON.

### Streaming behavior (SSE)
- The backend uses Server-Sent Events (SSE) and streams tokens.
- Response headers:
  - `Content-Type: text/event-stream`
  - `Cache-Control: no-cache`
  - `Connection: keep-alive`

### SSE payloads
- Token event: `data: {"token":"..."}`
- Final event:
  - `data: {"done":true,"model":"...","queryType":"...","searchUsed":true|false}`
- Error event:
  - `data: {"error":"..."}`

### Notes for frontend
- Use `EventSource` or `fetch` with streaming to handle SSE.
- Accumulate tokens to build the final assistant message.
- When `done: true` arrives, finalize the message and stop listening.

## Endpoint: POST /chat/vision
- Purpose: Send image + text for analysis.
- Content-Type: `multipart/form-data`
- Form fields:
  - `image` (file, required)
  - `message` (string, optional, default: "Analyze this image")
  - `history` (JSON string, optional)

### History rules (vision)
- `history` must be a JSON string when sent via `multipart/form-data`.
- Backend parses it with `JSON.parse` and uses last 6 messages.
- Images are only accepted in the latest message; prior history is text-only.

### Vision response (JSON)
- `response` (string)
- `model` (string)

### Error responses
- Missing image: HTTP 400 `{ "error": "Image is required" }`
- Other errors: HTTP 500 `{ "error": "Vision failed", "details": "..." }`

## Models
- Chat: model chosen by query type (coding or general -> `llama-3.3-70b-versatile`, reasoning -> `qwen-qwq-32b`).
- Vision: `meta-llama/llama-4-scout-17b-16e-instruct`.

## Quick Frontend Checklist
- Add SSE handling for `/chat` streaming tokens.
- Send `history` as an array for JSON requests.
- Send `history` as `JSON.stringify(history)` for `/chat/vision` (multipart).
- For vision, send image under key `image` and optional `message` text.
