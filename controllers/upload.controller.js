const { processDocument } = require('../utils/documentProcessor');

/**
 * POST /upload
 * Accepts a single PDF file (field name: "pdf"), extracts text,
 * chunks it, and returns the chunks to the frontend.
 */
async function handlePdfUpload(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    if (req.file.mimetype !== 'application/pdf') {
      return res.status(400).json({ error: 'Only PDF files are supported' });
    }

    const { chunks, pageCount } = await processDocument(req.file.buffer);

    return res.json({
      fileName: req.file.originalname,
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
