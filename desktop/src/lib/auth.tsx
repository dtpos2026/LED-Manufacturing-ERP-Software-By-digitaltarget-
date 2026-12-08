import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { call } from './api';

export interface Session { userId: number; username: string; fullName: string; role: string; permissions: string[]; mustChange?: boolean; hasPin?: boolean }
interface Status { session: Session | null; needsSetup: boolean; defaultAccount: boolean; resetAvailable: boolean; owners: string[]; ready: boolean }
interface Ctx extends Status { can: (perm?: string | null) => boolean; signIn: (s: Session) => void; signOut: () => Promise<void>; refresh: () => Promise<void> }
const AuthCtx = createContext<Ctx>(null!);
export const useAuth = () => useContext(AuthCtx);
const PIN_KEY = 'dt-pin-user';
/** Remembers (on this computer only) which user has a PIN, so the sign-in screen can offer the quick PIN pad. */
export const rememberPin = (s: Session) => { try { if (s.hasPin) localStorage.setItem(PIN_KEY, JSON.stringify({ u: s.username, n: s.fullName })); else if (JSON.parse(localStorage.getItem(PIN_KEY) ?? 'null')?.u === s.username) localStorage.removeItem(PIN_KEY); } catch { /* private mode */ } };
export const pinUser = (): { u: string; n: string } | null => { try { return JSON.parse(localStorage.getItem(PIN_KEY) ?? 'null'); } catch { return null; } };
export const forgetPin = () => { try { localStorage.removeItem(PIN_KEY); } catch { /* ignore */ } };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, set] = useState<Status>({ session: null, needsSetup: false, defaultAccount: false, resetAvailable: false, owners: [], ready: false });
  const refresh = useCallback(() => call<Partial<Status>>('auth:status').then((s) => set((p) => ({ ...p, needsSetup: !!s.needsSetup, defaultAccount: !!s.defaultAccount, resetAvailable: !!s.resetAvailable, owners: s.owners ?? [], session: s.session ?? null, ready: true }))).catch(() => set((p) => ({ ...p, ready: true }))), []);
  useEffect(() => { void refresh().then(async () => { try { const s = await call<Session | null>('auth:autoSignIn'); if (s) { rememberPin(s); set((p) => ({ ...p, session: s, needsSetup: false, ready: true })); } } catch { /* normal sign-in */ } }); }, [refresh]);   // right after a restore the restoring person is signed in directly
  const can = (perm?: string | null) => !perm || !!state.session?.permissions.some((p) => p === perm || p === '*');
  const signIn = (s: Session) => { rememberPin(s); set((p) => ({ ...p, session: s, needsSetup: false, ready: true })); };
  return <AuthCtx.Provider value={{ ...state, can, refresh, signIn, signOut: async () => { await call('auth:logout'); set((p) => ({ ...p, session: null })); void refresh(); } }}>{children}</AuthCtx.Provider>;
}
