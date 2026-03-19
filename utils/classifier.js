function classifyQuery(query) {
    const q = query.toLowerCase();

    if (any(q, ['code', 'bug', 'function', 'debug', 'error',
                 'fix', 'write', 'implement', 'class', 'api',
                 'syntax', 'compile', 'runtime', 'regex',
                 'algorithm', 'script', 'dockerfile', 'lint'])) {
        return 'coding';
    }

    if (any(q, ['calculate', 'solve', 'math', 'equation',
                 'proof', 'formula', 'compute', 'integral',
                 'derivative', 'probability', 'statistics'])) {
        return 'reasoning';
    }

    // All other queries — factual, general, conversational — use search
    return 'search';
}

function any(text, keywords) {
    return keywords.some(k => text.includes(k));
}

module.exports = { classifyQuery };