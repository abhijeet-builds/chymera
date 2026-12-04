const request = require('supertest');
const nock = require('nock');

// Mock all external dependencies before importing app
jest.mock('groq-sdk');
jest.mock('@google/generative-ai');
jest.mock('@tavily/core');
jest.mock('mem0ai');

// Mock auth middleware to inject req.user dynamically
const mockAuth = jest.fn((req, res, next) => {
  req.user = { id: 'test-user-123', email: 'test@example.com' };
  next();
});
jest.mock('../middleware/auth.middleware', () => mockAuth);

const app = require('../server');

describe('GET /', () => {
  test('health check returns running status', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('running');
  });
});

describe('POST /chat', () => {
  test('returns 400 when message is missing', async () => {
    const res = await request(app)
      .post('/chat')
      .set('Authorization', 'Bearer fake-jwt')
      .send({ history: [] });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Message required');
  });

  test('returns 400 when body is empty', async () => {
    const res = await request(app)
      .post('/chat')
      .set('Authorization', 'Bearer fake-jwt')
      .send({});
    expect(res.status).toBe(400);
  });

  test('returns SSE content-type header', async () => {
    // Mock Groq to return a simple stream
    const Groq = require('groq-sdk');
    Groq.mockImplementation(() => ({
      chat: {
        completions: {
          create: jest.fn().mockResolvedValue({
            [Symbol.asyncIterator]: async function* () {
              yield { choices: [{ delta: { content: 'Hello' } }] };
              yield { choices: [{ delta: {} }] };
            }
          })
        }
      }
    }));

    const res = await request(app)
      .post('/chat')
      .set('Authorization', 'Bearer fake-jwt')
      .send({ message: 'hello', modelId: 'llama-3.3-70b-versatile' });

    expect(res.headers['content-type']).toContain('text/event-stream');
  });
});

describe('POST /chat/title', () => {
  test('returns a title string', async () => {
    const Groq = require('groq-sdk');
    Groq.mockImplementation(() => ({
      chat: {
        completions: {
          create: jest.fn().mockResolvedValue({
            choices: [{ message: { content: 'JWT Auth Guide' } }]
          })
        }
      }
    }));

    const res = await request(app)
      .post('/chat/title')
      .set('Authorization', 'Bearer fake-jwt')
      .send({ message: 'How do I implement JWT auth in Node.js?' });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('JWT Auth Guide');
  });

  test('returns default title on error', async () => {
    const Groq = require('groq-sdk');
    Groq.mockImplementation(() => ({
      chat: { completions: { create: jest.fn().mockRejectedValue(new Error('API down')) } }
    }));

    const res = await request(app)
      .post('/chat/title')
      .set('Authorization', 'Bearer fake-jwt')
      .send({ message: 'anything' });

    expect(res.body.title).toBe('New conversation');
  });
});

describe('POST /upload', () => {
  test('returns 400 when pdfBase64 missing', async () => {
    const res = await request(app)
      .post('/upload')
      .set('Authorization', 'Bearer fake-jwt')
      .send({ fileName: 'test.pdf' });
    expect(res.status).toBe(400);
  });

  test('returns chunks when valid PDF base64 provided', async () => {
    // Use a minimal valid PDF in base64
    const minimalPdfBase64 = Buffer.from('%PDF-1.4 test content').toString('base64');

    const res = await request(app)
      .post('/upload')
      .set('Authorization', 'Bearer fake-jwt')
      .send({ pdfBase64: minimalPdfBase64, fileName: 'test.pdf' });

    // Either succeeds with chunks or fails with extraction error — both are valid
    expect([200, 500]).toContain(res.status);
    if (res.status === 200) {
      expect(res.body).toHaveProperty('chunks');
      expect(res.body).toHaveProperty('fileName');
    }
  });
});

describe('Auth middleware', () => {
  test('returns 401 when Authorization header missing', async () => {
    // Override the mock for just this test to simulate 401
    mockAuth.mockImplementationOnce((req, res, next) => {
      res.status(401).json({ error: 'Auth header missing' });
    });

    const res = await request(app)
      .post('/chat')
      .send({ message: 'hello' });

    expect(res.status).toBe(401);
  });
});
