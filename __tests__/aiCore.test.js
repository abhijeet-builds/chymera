const { 
  getModel, buildSystemPrompt, buildDocumentContext,
  buildMessageHistory, buildGeminiHistory, buildUserMessageParts,
} = require('../lib/aiCore');

describe('getModel', () => {
  test('coding → llama-3.3-70b-versatile', () => expect(getModel('coding')).toBe('llama-3.3-70b-versatile'));
  test('reasoning → qwen-qwq-32b-preview', () => expect(getModel('reasoning')).toBe('qwen-qwq-32b-preview'));
  test('chitchat → llama-3.3-70b-versatile', () => expect(getModel('chitchat')).toBe('llama-3.3-70b-versatile'));
  test('creative → gemini-2.5-flash', () => expect(getModel('creative')).toBe('gemini-2.5-flash'));
  test('search → llama-3.3-70b-versatile', () => expect(getModel('search')).toBe('llama-3.3-70b-versatile'));
  test('factual → llama-3.3-70b-versatile', () => expect(getModel('factual')).toBe('llama-3.3-70b-versatile'));
  test('general → gemini-2.5-flash', () => expect(getModel('general')).toBe('gemini-2.5-flash'));
  test('unknown type → gemini-2.5-flash (default)', () => expect(getModel('unknown')).toBe('gemini-2.5-flash'));
});

describe('buildSystemPrompt', () => {
  const base = 'You are Chymera.';

  test('contains base prompt', () => {
    const result = buildSystemPrompt(base, 'general', '', '');
    expect(result).toContain('You are Chymera.');
  });

  test('chitchat — no tools section', () => {
    const result = buildSystemPrompt(base, 'chitchat', '', '');
    expect(result).not.toContain('[TOOLS]');
  });

  test('creative — no tools section', () => {
    const result = buildSystemPrompt(base, 'creative', '', '');
    expect(result).not.toContain('[TOOLS]');
  });

  test('factual — Wikipedia tool is MANDATORY', () => {
    const result = buildSystemPrompt(base, 'factual', '', '');
    expect(result).toContain('search_wikipedia');
    expect(result).toContain('You MUST call search_wikipedia');
  });

  test('coding — tools section exists', () => {
    const result = buildSystemPrompt(base, 'coding', '', '');
    expect(result).toContain('[TOOLS]');
  });

  test('memory context injected with correct label', () => {
    const result = buildSystemPrompt(base, 'general', 'User likes React', '');
    expect(result).toContain('[USER CONTEXT');
    expect(result).toContain('User likes React');
    expect(result).not.toContain('Background context');
  });

  test('search context injected with strict citation instruction', () => {
    const result = buildSystemPrompt(base, 'general', '', 'Article about AI');
    expect(result).toContain('[LIVE SEARCH RESULTS');
    expect(result).toContain('Cite sources as [1], [2]');
    expect(result).toContain('Article about AI');
  });

  test('contains Hindi language instruction', () => {
    const result = buildSystemPrompt(base, 'general', '', '');
    expect(result).toContain('Respond in the same language');
  });

  test('contains only-current-message instruction', () => {
    const result = buildSystemPrompt(base, 'general', '', '');
    expect(result).toContain('Only answer the user\'s current message');
  });
});

describe('buildDocumentContext', () => {
  test('empty array returns empty string', () => {
    expect(buildDocumentContext([])).toBe('');
  });

  test('single document builds context string', () => {
    const docs = [{ fileName: 'test.pdf', chunks: ['chunk one', 'chunk two'] }];
    const result = buildDocumentContext(docs);
    expect(result).toContain('test.pdf');
    expect(result).toContain('chunk one');
    expect(result).toContain('chunk two');
  });

  test('multiple documents all included', () => {
    const docs = [
      { fileName: 'a.pdf', chunks: ['chunk a'] },
      { fileName: 'b.pdf', chunks: ['chunk b'] },
    ];
    const result = buildDocumentContext(docs);
    expect(result).toContain('a.pdf');
    expect(result).toContain('b.pdf');
  });

  test('document without fileName uses fallback', () => {
    const docs = [{ chunks: ['some text'] }];
    const result = buildDocumentContext(docs);
    expect(result).toContain('uploaded PDF');
  });

  test('document with empty chunks array skipped', () => {
    const docs = [{ fileName: 'empty.pdf', chunks: [] }];
    const result = buildDocumentContext(docs);
    expect(result).toBe('');
  });
});

describe('buildMessageHistory', () => {
  const systemPrompt = 'You are Chymera.';
  const finalMsg = 'Hello';

  test('first message is always system', () => {
    const result = buildMessageHistory([], systemPrompt, finalMsg);
    expect(result[0].role).toBe('system');
    expect(result[0].content).toBe(systemPrompt);
  });

  test('last message is the user message', () => {
    const result = buildMessageHistory([], systemPrompt, finalMsg);
    expect(result[result.length - 1].role).toBe('user');
    expect(result[result.length - 1].content).toBe(finalMsg);
  });

  test('history is sliced to last 6 messages', () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `msg ${i}`,
    }));
    const result = buildMessageHistory(history, systemPrompt, finalMsg);
    // system + 6 history + 1 user = 8
    expect(result.length).toBe(8);
  });

  test('assistant role mapped correctly', () => {
    const history = [{ role: 'assistant', content: 'hi there' }];
    const result = buildMessageHistory(history, systemPrompt, finalMsg);
    const assistantMsg = result.find(m => m.content === 'hi there');
    expect(assistantMsg.role).toBe('assistant');
  });
});

describe('buildGeminiHistory', () => {
  test('user role maps to user', () => {
    const history = [{ role: 'user', content: 'hello' }];
    const result = buildGeminiHistory(history);
    expect(result[0].role).toBe('user');
    expect(result[0].parts[0].text).toBe('hello');
  });

  test('assistant role maps to model', () => {
    const history = [{ role: 'assistant', content: 'hi' }];
    // first non-user message gets shifted
    const result = buildGeminiHistory(history);
    expect(result.length).toBe(0); // shifted because starts with non-user
  });

  test('starts with user — no shift', () => {
    const history = [
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'hello' },
    ];
    const result = buildGeminiHistory(history);
    expect(result[0].role).toBe('user');
    expect(result[1].role).toBe('model');
  });

  test('empty history returns empty array', () => {
    expect(buildGeminiHistory([])).toEqual([]);
  });
});

describe('buildUserMessageParts', () => {
  test('text only — no images', () => {
    const result = buildUserMessageParts([], 'hello');
    expect(result).toEqual([{ text: 'hello' }]);
  });

  test('image + text included', () => {
    const fakeBase64 = 'data:image/png;base64,abc123';
    const result = buildUserMessageParts([fakeBase64], 'describe this');
    expect(result[0]).toHaveProperty('inlineData');
    expect(result[0].inlineData.mimeType).toBe('image/png');
    expect(result[1]).toEqual({ text: 'describe this' });
  });

  test('malformed base64 skipped gracefully', () => {
    const result = buildUserMessageParts(['not-valid-base64'], 'hello');
    // should not throw, text part still included
    expect(result[result.length - 1]).toEqual({ text: 'hello' });
  });

  test('multiple images all included', () => {
    const images = [
      'data:image/png;base64,abc',
      'data:image/jpeg;base64,def',
    ];
    const result = buildUserMessageParts(images, 'compare these');
    expect(result.length).toBe(3); // 2 images + 1 text
  });
});
