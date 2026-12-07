import { supabase } from '@/supabase';

/** Activity trail written by the panel itself (the database only accepts rows stamped with the signed-in staff member's id). */
export async function logActivity(action: string, details: Record<string, unknown> = {}, companyId: string | null = null) {
  const { data } = await supabase.auth.getSession(); const u = data.session?.user; if (!u) return;
  const { error } = await supabase.from('activity_logs').insert({ action, details, company_id: companyId, admin_id: u.id, admin_email: u.email, created_at: Date.now() });
  if (error) console.warn('activity log failed', error.message);
}
