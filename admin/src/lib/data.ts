import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/supabase';

const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
export const camelize = <T = Record<string, unknown>>(r: Record<string, unknown>): T => Object.fromEntries(Object.entries(r).map(([k, v]) => [camel(k), v])) as T;
export const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** Table-specific tweaks so every page sees the same field names it always used. */
const ADAPT: Record<string, (r: any) => any> = {
  companies: (r) => ({ ...r, companyId: r.id, archived: r.status === 'archived' }),
  themes: (r) => ({ ...r, id: r.companyId }),
  admins: (r) => ({ ...r, id: r.uid }),
  support_tickets: (r) => ({ ...r, company: r.companyName, companyId: null }),
  app_devices: (r) => ({ ...r, id: r.deviceId, company: r.companyName, lng: r.lon }),
};
export interface LiveOpts { order?: string; asc?: boolean; limit?: number; eq?: [string, string]; enabled?: boolean }

/** Live table subscription: loads the rows, then reloads whenever anything in the table changes (Supabase Realtime). */
export function useLive<T = Record<string, any>>(table: string, o: LiveOpts = {}): { rows: (T & { id: string })[]; loading: boolean; error: string } {
  const [rows, setRows] = useState<(T & { id: string })[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const enabled = o.enabled !== false, key = JSON.stringify([table, o]);
  useEffect(() => {
    if (!enabled) { setRows([]); setLoading(false); return; }
    let dead = false;
    const load = async () => {
      let q = supabase.from(table).select('*'); if (o.eq) q = q.eq(o.eq[0], o.eq[1]); if (o.order) q = q.order(o.order, { ascending: !!o.asc }); if (o.limit) q = q.limit(o.limit);
      const { data, error: er } = await q; if (dead) return;
      if (er) setError(er.message); else { setError(''); setRows((data ?? []).map((r) => { const c = camelize<any>(r); return ADAPT[table] ? ADAPT[table](c) : c; })); } setLoading(false);
    };
    void load();
    const ch = supabase.channel(`live-${key}-${Math.random().toString(36).slice(2)}`).on('postgres_changes', { event: '*', schema: 'public', table }, () => { clearTimeout(timer.current); timer.current = setTimeout(() => void load(), 250); }).subscribe();
    return () => { dead = true; clearTimeout(timer.current); void supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { rows, loading, error };
}
export const tsMs = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' ? Number(v) || 0 : 0);
export const ago = (ms: number) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`; };

/** A computer counts as online if it talked to the server in the last 12 minutes (the software checks in about every 5). */
export const isOnline = (ms: number) => ms > 0 && Date.now() - ms < 12 * 60_000;
