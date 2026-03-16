const { createClient } = require('@supabase/supabase-js');

// Use the anon key here — we only need to *verify* the user's JWT,
// not perform privileged operations.
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

/**
 * Express middleware that verifies a Supabase JWT.
 *
 * Expects:  Authorization: Bearer <access_token>
 * Attaches: req.user  (the Supabase auth user object)
 */
async function requireAuth(req, res, next) {
  const header = req.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or malformed authorization header' });
  }

  const token = header.split(' ')[1];

  try {
    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data?.user) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    // Attach the verified user to the request
    req.user = data.user;
    next();
  } catch (err) {
    console.error('Auth middleware error:', err.message);
    return res.status(500).json({ error: 'Authentication service error' });
  }
}

module.exports = requireAuth;
