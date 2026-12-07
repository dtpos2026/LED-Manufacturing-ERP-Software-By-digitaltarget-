import { useEffect, useState } from 'react';
import { call } from './api';
/** Company preferences that change what the screens show. Settings → Company → "Show warranty" flips it without a restart. */
export function useShowWarranty(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => { const load = () => void call<{ showWarranty?: boolean }>('settings:get').then((s) => setOn(s.showWarranty !== false)).catch(() => undefined); load(); window.addEventListener('dt-prefs-changed', load); return () => window.removeEventListener('dt-prefs-changed', load); }, []);
  return on;
}
