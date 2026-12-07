import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { call } from './api';

export interface LicenseInfo { enforced: boolean; state: string; message: string; plan?: string; expiresAt?: number | null; daysLeft?: number | null; modules: string[] | null; deviceId: string; themeVersion: number; offline: boolean }
interface Ctx { info: LicenseInfo | null; allows: (module?: string) => boolean; recheck: () => Promise<void>; activate: (key: string) => Promise<void>; backupOnly: boolean; setBackupOnly: (v: boolean) => void }
const LicCtx = createContext<Ctx>(null!);
export const useLicense = () => useContext(LicCtx);
export const THEME_EVENT = 'dt-theme-changed';

/** Polls the local licence state (cheap; the main process syncs with the cloud every few minutes) and tells the theme to reload when Super Admin pushed a new one. */
export function LicenseProvider({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<LicenseInfo | null>(null); const [backupOnly, setBackupOnly] = useState(false); const themeV = useRef<number | null>(null);
  const read = useCallback(async (cmd: 'license:status' | 'license:refresh' = 'license:status') => {
    try { const i = await call<LicenseInfo>(cmd); if (!i) return; setInfo(i); if (themeV.current != null && i.themeVersion !== themeV.current) window.dispatchEvent(new Event(THEME_EVENT)); themeV.current = i.themeVersion; }
    catch { setInfo((p) => p ?? { enforced: false, state: 'disabled', message: '', modules: null, deviceId: '', themeVersion: 0, offline: false }); }
  }, []);
  useEffect(() => { void read(); const t = setInterval(() => void read(), 30_000); return () => clearInterval(t); }, [read]);
  // Live push from Super Admin: re-read at once (the main process already fetched the new licence / modules / theme).
  useEffect(() => window.erp?.onChanged?.((e) => { if (e.kind === 'support') window.dispatchEvent(new Event('dt-support-changed')); else void read(); }), [read]);
  const value: Ctx = {
    info, backupOnly, setBackupOnly,
    allows: (m) => !m || !info?.enforced || info.modules == null || info.modules.includes(m),
    recheck: () => read('license:refresh'),
    activate: async (key) => { const i = await call<LicenseInfo>('license:activate', { key }); setInfo(i); themeV.current = i.themeVersion; window.dispatchEvent(new Event(THEME_EVENT)); },
  };
  return <LicCtx.Provider value={value}>{children}</LicCtx.Provider>;
}
