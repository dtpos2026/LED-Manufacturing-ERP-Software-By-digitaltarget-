import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ADMIN_ROLES, type AdminRole } from '@dt/contracts';
import { supabase } from './supabase';
import { logActivity } from './lib/log';

interface User { id: string; email: string }
interface Ctx { user: User | null; role: AdminRole | null; loading: boolean; signIn: (email: string, pw: string) => Promise<void>; logout: () => Promise<void> }
const C = createContext<Ctx>(null!);
export const useAuth = () => useContext(C);

export const can = {
  manageCompanies: (r: AdminRole | null) => r === 'superAdmin' || r === 'admin',
  manageThemes: (r: AdminRole | null) => r === 'superAdmin',
  viewLogs: (r: AdminRole | null) => r === 'superAdmin' || r === 'admin',
};

async function roleOf(uid: string): Promise<AdminRole | null> {
  const { data } = await supabase.from('admins').select('role').eq('uid', uid).maybeSingle();
  return ADMIN_ROLES.includes(data?.role as AdminRole) ? (data!.role as AdminRole) : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<AdminRole | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const apply = async (u: { id: string; email?: string } | null) => {
      if (u) { setUser({ id: u.id, email: u.email ?? '' }); setRole(await roleOf(u.id)); } else { setUser(null); setRole(null); }
      setLoading(false);
    };
    void supabase.auth.getSession().then(({ data }) => apply(data.session?.user ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'USER_UPDATED') setTimeout(() => void apply(s?.user ?? null), 0); });
    return () => sub.subscription.unsubscribe();
  }, []);
  const value: Ctx = {
    user, role, loading,
    signIn: async (email, pw) => {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password: pw }); if (error) throw error;
      const r = await roleOf(data.user.id); setRole(r); setUser({ id: data.user.id, email: data.user.email ?? '' }); if (r) await logActivity('admin.login', { email });
    },
    logout: async () => { await supabase.auth.signOut(); },
  };
  return <C.Provider value={value}>{children}</C.Provider>;
}
