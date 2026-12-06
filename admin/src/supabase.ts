import { createClient } from '@supabase/supabase-js';

// Public web identifiers (the URL and the publishable/anon key). They are NOT secrets: every table is locked by Row Level Security
// and the staff-only actions run inside the `admin` Edge Function, which checks the signed-in person's role.
const e = import.meta.env;
export const SUPABASE_URL: string = e.VITE_SUPABASE_URL ?? '';
export const supabase = createClient(SUPABASE_URL || 'http://localhost', e.VITE_SUPABASE_ANON_KEY ?? 'missing', { auth: { persistSession: true, autoRefreshToken: true } });
export const configured = !!SUPABASE_URL && !!e.VITE_SUPABASE_ANON_KEY;
