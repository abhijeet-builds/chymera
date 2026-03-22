require('dotenv').config();
const express = require('express');
const cors = require('cors');
const chatRouter = require('./routes/chat');
const authRouter = require('./routes/auth.routes');
const uploadRouter = require('./routes/upload.routes');
const requireAuth = require('./middleware/auth.middleware');

const app = express();
const PORT = process.env.PORT || 8080;

// Middleware
app.use(cors({
  origin: [
    'http://localhost:3000',
    'https://chymera.netlify.app',
    'https://chymera.vercel.app'
  ],
  credentials: true,
  methods: ['GET', 'POST'],
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Routes
app.use('/auth', authRouter);              // public â€” login / signup
app.use('/chat', requireAuth, chatRouter); // protected â€” requires JWT
app.use('/upload', requireAuth, uploadRouter); // protected â€” PDF upload

// Health check
app.get('/', (req, res) => {
    res.json({
        status: 'running',
        message: 'AI Assistant API is live',
        endpoints: {
            chat: 'POST /chat',
            health: 'GET /'
        }
    });
});

// Start server
if (require.main === module) {
  app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`Health check: http://localhost:${PORT}`);
      console.log(`Chat endpoint: http://localhost:${PORT}/chat`);
  });
}

module.exports = app;

