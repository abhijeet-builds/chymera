const express = require('express');
const router = express.Router();
const { handlePdfUpload } = require('../controllers/upload.controller');

// POST /upload  — accepts JSON with base64 PDF
router.post('/', handlePdfUpload);

module.exports = router;
