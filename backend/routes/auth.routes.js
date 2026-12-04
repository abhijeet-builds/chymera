/**
 * Auth routes — thin wrappers around Supabase Auth.
 *
 * All actual session management lives in Supabase; these routes
 * let the frontend call sign-up / sign-in through our own API
 * so we can later add server-side logic (e.g., creating a
 * default chat row on sign-up).
 */
const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');

// POST /auth/signup  — body: { email, password }
router.post('/signup', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true, // auto-confirm for development
    });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.status(201).json({
      message: 'Account created successfully',
      userId: data.user.id,
    });
  } catch (err) {
    console.error('Signup error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/login  — body: { email, password }
router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      return res.status(401).json({ error: error.message });
    }

    return res.json({
      session: data.session,
      user: data.user,
    });
  } catch (err) {
    console.error('Login error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /auth/me  — returns the current user (requires valid token)
const requireAuth = require('../middleware/auth.middleware');

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

module.exports = router;
