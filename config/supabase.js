const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error(
    'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment variables.'
  );
  process.exit(1);
}

// Service-role client — bypasses RLS, used only on the backend
const supabase = createClient(supabaseUrl, supabaseServiceKey);

module.exports = supabase;
