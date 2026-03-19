function classifyQuery(query) {
    const q = query.toLowerCase();

    if (any(q, ['code', 'bug', 'function', 'debug', 'error',
                 'fix', 'write', 'implement', 'class', 'api',
                 'syntax', 'compile', 'runtime', 'lint', 'deploy',
                 'dockerfile', 'regex', 'algorithm', 'script'])) {
        return 'coding';
    }

    if (any(q, ['calculate', 'solve', 'math', 'equation',
                 'proof', 'formula', 'compute', 'integral',
                 'derivative', 'probability', 'statistics'])) {
        return 'reasoning';
    }

    // Everything else is a factual/general question — use search
    return 'search';
}

function any(text, keywords) {
    return keywords.some(k => text.includes(k));
}

module.exports = { classifyQuery };