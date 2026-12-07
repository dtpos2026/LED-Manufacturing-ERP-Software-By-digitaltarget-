import { supabase, SUPABASE_URL } from '@/supabase';

export const money = (n: number) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;
export const dateOf = (ms?: number | null) => (ms ? new Date(ms).toLocaleDateString('en-GB') : '-');

/** Calls a staff-only action (Edge Function `admin`). The server checks the signed-in person's role again. Returns plain error messages. */
export async function callFn<T = unknown>(name: string, data: unknown = {}): Promise<T> {
  const { data: s } = await supabase.auth.getSession(); if (!s.session) throw new Error('Please sign in again.');
  let r: Response;
  try { r = await fetch(`${SUPABASE_URL}/functions/v1/admin`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.session.access_token}` }, body: JSON.stringify({ fn: name, data }) }); }
  catch { throw new Error('Cannot reach the server. Check your internet.'); }
  const j = (await r.json().catch(() => ({}))) as { result?: T; error?: { message: string } };
  if (!r.ok || j.error) throw new Error(j.error?.message ?? 'Request failed');
  return j.result as T;
}
