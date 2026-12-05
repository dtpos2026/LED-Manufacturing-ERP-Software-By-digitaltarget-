import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { ADMIN_ROLES, type AdminRole } from '@dt/contracts';
import { auth } from './firebase';
import { logActivity } from './lib/log';

interface Ctx { user: User | null; role: AdminRole | null; loading: boolean; signIn: (email: string, pw: string) => Promise<void>; logout: () => Promise<void> }
const C = createContext<Ctx>(null!);
export const useAuth = () => useContext(C);

export const can = {
  manageCompanies: (r: AdminRole | null) => r === 'superAdmin' || r === 'admin',
  manageThemes: (r: AdminRole | null) => r === 'superAdmin',
  viewLogs: (r: AdminRole | null) => r === 'superAdmin' || r === 'admin',
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<AdminRole | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => onAuthStateChanged(auth, async (u) => {
    setUser(u);
    if (u) { const t = await u.getIdTokenResult(true); const r = t.claims.role as string | undefined; setRole(ADMIN_ROLES.includes(r as AdminRole) ? (r as AdminRole) : null); }
    else setRole(null);
    setLoading(false);
  }), []);
  const value: Ctx = {
    user, role, loading,
    signIn: async (email, pw) => { const cred = await signInWithEmailAndPassword(auth, email, pw); const t = await cred.user.getIdTokenResult(true); if (t.claims.role) await logActivity('admin.login', { email }); },
    logout: () => signOut(auth),
  };
  return <C.Provider value={value}>{children}</C.Provider>;
}
