describe('key rotation', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
    Object.keys(process.env).forEach(key => {
      if (key.includes('GROQ_API_KEY') || key.includes('GOOGLE_GENERATIVE_AI_API_KEY')) {
        delete process.env[key];
      }
    });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  test('cycles through multiple keys round-robin', () => {
    process.env.GROQ_API_KEY_1 = 'key-1';
    process.env.GROQ_API_KEY_2 = 'key-2';
    process.env.GROQ_API_KEY_3 = 'key-3';
    delete process.env.GROQ_API_KEY;

    const { nextGroqKey } = require('../lib/aiCore');
    const calls = [nextGroqKey(), nextGroqKey(), nextGroqKey(), nextGroqKey()];
    // Should cycle: key-1, key-2, key-3, key-1
    expect(calls[0]).toBe('key-1');
    expect(calls[1]).toBe('key-2');
    expect(calls[2]).toBe('key-3');
    expect(calls[3]).toBe('key-1');
  });

  test('falls back to plain GROQ_API_KEY if no numbered keys', () => {
    delete process.env.GROQ_API_KEY_1;
    delete process.env.GROQ_API_KEY_2;
    process.env.GROQ_API_KEY = 'plain-key';

    const { nextGroqKey } = require('../lib/aiCore');
    expect(nextGroqKey()).toBe('plain-key');
  });

  test('returns null when no keys configured', () => {
    delete process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY_1;

    const { nextGroqKey } = require('../lib/aiCore');
    expect(nextGroqKey()).toBeNull();
  });

  test('deduplicates if same key added twice', () => {
    process.env.GROQ_API_KEY_1 = 'same-key';
    process.env.GROQ_API_KEY = 'same-key';

    const { groqKeys } = require('../lib/aiCore');
    expect(groqKeys.length).toBe(1);
  });

  test('uses GOOGLE_GENERATIVE_AI_API_KEY prefix for Gemini', () => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY_1 = 'gemini-key-1';
    process.env.GOOGLE_GENERATIVE_AI_API_KEY_2 = 'gemini-key-2';

    const { nextGeminiKey } = require('../lib/aiCore');
    expect(nextGeminiKey()).toBe('gemini-key-1');
    expect(nextGeminiKey()).toBe('gemini-key-2');
  });
});
