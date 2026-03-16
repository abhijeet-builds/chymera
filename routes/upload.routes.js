const express = require('express');
const multer = require('multer');
const router = express.Router();
const { handlePdfUpload } = require('../controllers/upload.controller');

// In-memory storage — no disk writes (Railway ephemeral FS)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB max
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'), false);
    }
  },
});

// POST /upload  — accepts a single PDF (field name: "pdf")
router.post('/', upload.single('pdf'), handlePdfUpload);

module.exports = router;
