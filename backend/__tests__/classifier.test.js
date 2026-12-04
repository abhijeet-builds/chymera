const { classifyQuery } = require('../utils/classifier');

describe('classifyQuery', () => {

  // ── CHITCHAT ──
  test('hello → chitchat', () => expect(classifyQuery('hello')).toBe('chitchat'));
  test('hi → chitchat', () => expect(classifyQuery('hi')).toBe('chitchat'));
  test('how are you → chitchat', () => expect(classifyQuery('how are you')).toBe('chitchat'));
  test('thanks → chitchat', () => expect(classifyQuery('thanks')).toBe('chitchat'));
  test('good morning → chitchat', () => expect(classifyQuery('good morning')).toBe('chitchat'));
  test('bye → chitchat', () => expect(classifyQuery('bye')).toBe('chitchat'));
  test('who are you → chitchat', () => expect(classifyQuery('who are you')).toBe('chitchat'));
  test('what can you do → chitchat', () => expect(classifyQuery('what can you do')).toBe('chitchat'));

  // ── CODING ──
  test('fix this bug in my code → coding', () => expect(classifyQuery('fix this bug in my code')).toBe('coding'));
  test('write a function to sort array → coding', () => expect(classifyQuery('write a function to sort array')).toBe('coding'));
  test('how to implement jwt in node → coding', () => expect(classifyQuery('how to implement jwt in node')).toBe('coding'));
  test('debug my react component → coding', () => expect(classifyQuery('debug my react component')).toBe('coding'));
  test('python class example → coding', () => expect(classifyQuery('python class example')).toBe('coding'));
  test('sql query to join tables → coding', () => expect(classifyQuery('sql query to join tables')).toBe('coding'));
  test('docker deployment steps → coding', () => expect(classifyQuery('docker deployment steps')).toBe('coding'));

  // ── REASONING ──
  test('calculate compound interest → reasoning', () => expect(classifyQuery('calculate compound interest')).toBe('reasoning'));
  test('pros and cons of microservices → reasoning', () => expect(classifyQuery('pros and cons of microservices')).toBe('reasoning'));
  test('compare react vs vue → reasoning', () => expect(classifyQuery('compare react vs vue')).toBe('reasoning'));
  test('solve this equation x+5=10 → reasoning', () => expect(classifyQuery('solve this equation x+5=10')).toBe('reasoning'));

  // ── CREATIVE ──
  test('write me a poem → creative', () => expect(classifyQuery('write me a poem')).toBe('creative'));
  test('write a story about a dragon → creative', () => expect(classifyQuery('write a story about a dragon')).toBe('creative'));
  test('brainstorm ideas for my app → creative', () => expect(classifyQuery('brainstorm ideas for my app')).toBe('creative'));
  test('write a blog post about AI → creative', () => expect(classifyQuery('write a blog post about AI')).toBe('creative'));

  // ── SEARCH ──
  test('latest IPL score → search', () => expect(classifyQuery('latest IPL score')).toBe('search'));
  test('bitcoin price today → search', () => expect(classifyQuery('bitcoin price today')).toBe('search'));
  test('latest news about AI → search', () => expect(classifyQuery('latest news about AI')).toBe('search'));
  test('weather in Mumbai → search', () => expect(classifyQuery('weather in Mumbai')).toBe('search'));
  test('who won the match → search', () => expect(classifyQuery('who won the match')).toBe('search'));
  test('what happened in 2025 AI → search', () => expect(classifyQuery('what happened in 2025 AI')).toBe('search'));

  // ── FACTUAL ──
  test('what is machine learning → factual', () => expect(classifyQuery('what is machine learning')).toBe('factual'));
  test('who is Elon Musk → factual', () => expect(classifyQuery('who is Elon Musk')).toBe('factual'));
  test('explain quantum computing → factual', () => expect(classifyQuery('explain quantum computing')).toBe('factual'));
  test('history of the internet → factual', () => expect(classifyQuery('history of the internet')).toBe('factual'));
  test('how does DNS work → factual', () => expect(classifyQuery('how does DNS work')).toBe('factual'));

  // ── GENERAL ──
  test('tell me something interesting → general', () => expect(classifyQuery('tell me something interesting')).toBe('general'));
  test('empty string → general', () => expect(classifyQuery('')).toBe('general'));

  // ── CRITICAL: these must NOT be chitchat or search ──
  test('"what is your current version" must NOT trigger search', () => {
    const result = classifyQuery("what is your current version");
    expect(result).not.toBe('search');
  });
  test('"tell me about today\'s plan" must NOT trigger search', () => {
    const result = classifyQuery("tell me about today's plan");
    expect(result).not.toBe('search');
  });
  test('"help me understand this code" should be coding not chitchat', () => {
    const result = classifyQuery("help me understand this code");
    expect(result).toBe('coding');
  });
});
