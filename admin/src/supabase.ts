import { createClient } from '@supabase/supabase-js';

// Public web identifiers (the URL and the publishable/anon key). They are NOT secrets: every table is locked by Row Level Security
// and the staff-only actions run inside the `admin` Edge Function, which checks the signed-in person's role.
const e = import.meta.env;
// Built-in fallback so a build made without admin/.env.local still talks to the right project (same public values as cloud.config.json).
export const SUPABASE_URL: string = e.VITE_SUPABASE_URL || 'https://uxudgunabtlugubnswkj.supabase.co';
const KEY: string = e.VITE_SUPABASE_ANON_KEY || 'sb_publishable_o5rjISygC-LZd9dwmCkCBA_KRikFKvA';
export const supabase = createClient(SUPABASE_URL || 'http://localhost', KEY, { auth: { persistSession: true, autoRefreshToken: true } });
export const configured = !!SUPABASE_URL && !!KEY;
