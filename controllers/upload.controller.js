const { processDocument } = require('../utils/documentProcessor');

/**
 * POST /upload
 * Accepts a single PDF file (field name: "pdf"), extracts text,
 * chunks it, and returns the chunks to the frontend.
 */
async function handlePdfUpload(req, res) {
  try {
    const { pdfBase64, fileName } = req.body;
    if (!pdfBase64) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const fileBuffer = Buffer.from(pdfBase64, 'base64');
    
    if (fileBuffer.byteLength > 20 * 1024 * 1024) {
      return res.status(400).json({ error: 'File exceeds 20MB limit' });
    }

    const { chunks, pageCount } = await processDocument(fileBuffer);

    return res.json({
      fileName: fileName || 'document.pdf',
      pageCount,
      chunkCount: chunks.length,
      chunks,
    });
  } catch (err) {
    console.error('PDF upload error:', err.message);
    return res.status(500).json({
      error: 'Failed to process PDF',
      details: err.message,
    });
  }
}

module.exports = { handlePdfUpload };
