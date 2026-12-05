import { useEffect, useState } from 'react';
import { call } from './api';

/** Licence plan shown in the sidebar badge. Comes from the signed licence (Super Admin); hidden when unknown. */
export function usePlan() {
  const [plan, setPlan] = useState<{ name: string; price: number } | null>(null);
  useEffect(() => { call<{ plan?: { name: string; price: number } | null }>('settings:get').then((s) => setPlan(s.plan ?? null)).catch(() => undefined); }, []);
  return plan;
}
