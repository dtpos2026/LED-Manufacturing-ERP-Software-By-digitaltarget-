import { useEffect, useState } from 'react';
import { call } from './api';

export interface CompanyInfo { name: string; logo: string; tagline: string }
let cache: CompanyInfo | null = null;
const listeners = new Set<(c: CompanyInfo) => void>();
const pull = () => call<any>('settings:get').then((s) => { cache = { name: s?.name ?? '', logo: s?.logo ?? '', tagline: s?.tagline ?? '' }; document.title = `${cache.name || 'LED'} ERP powered by Digital Target`; listeners.forEach((l) => l(cache!)); }).catch(() => undefined);
/** Tells every header/login/receipt that the company name or logo changed (call after saving Company settings). */
export const companyChanged = () => void pull();
/** The customer's own company name and logo, shown in the header and on the sign-in screen (Digital Target stays as "Powered by"). */
export function useCompany(): CompanyInfo {
  const [c, set] = useState<CompanyInfo>(cache ?? { name: '', logo: '', tagline: '' });
  useEffect(() => { listeners.add(set); if (!cache) void pull(); else set(cache); return () => { listeners.delete(set); }; }, []);
  return c;
}
