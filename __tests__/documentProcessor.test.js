const { processDocument } = require('../utils/documentProcessor');

describe('processDocument', () => {
  test('throws on empty buffer', async () => {
    await expect(processDocument(Buffer.from(''))).rejects.toThrow();
  });

  test('throws on non-PDF buffer', async () => {
    const notPdf = Buffer.from('this is not a pdf file');
    await expect(processDocument(notPdf)).rejects.toThrow();
  });

  test('returns correct shape on valid PDF', async () => {
    // Skip if no real PDF available — mark as todo
    // To run for real: place a test.pdf in __tests__/fixtures/
    const fs = require('fs');
    const path = require('path');
    const fixturePath = path.join(__dirname, 'fixtures', 'test.pdf');

    if (!fs.existsSync(fixturePath)) {
      console.warn('Skipping PDF test — place a test.pdf in __tests__/fixtures/');
      return;
    }

    const buffer = fs.readFileSync(fixturePath);
    const result = await processDocument(buffer);

    expect(result).toHaveProperty('text');
    expect(result).toHaveProperty('chunks');
    expect(result).toHaveProperty('pageCount');
    expect(Array.isArray(result.chunks)).toBe(true);
    expect(result.chunks.length).toBeGreaterThan(0);
    expect(result.pageCount).toBeGreaterThan(0);
  });
});
