import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import Layout from '@/components/Layout';
import Dashboard from '@/pages/Dashboard';
import Settings from '@/pages/Settings';
import Login from '@/pages/Login';
import FirstSetup from '@/pages/FirstSetup';
import Parties from '@/pages/Parties';
import Items from '@/pages/Items';
import Warehouses from '@/pages/Warehouses';
import Purchases from '@/pages/Purchases';
import Production from '@/pages/Production';
import Sales from '@/pages/Sales';
import Returns from '@/pages/Returns';
import Warranty from '@/pages/Warranty';
import Accounts from '@/pages/Accounts';
import Expenses from '@/pages/Expenses';
import Reports from '@/pages/Reports';
import Pos from '@/pages/Pos';
import Support from '@/pages/Support';
import Whatsapp from '@/pages/Whatsapp';
import { ThemeProvider } from '@/lib/theme';
import { AuthProvider, useAuth } from '@/lib/auth';
import { ToastProvider, useToast } from '@/components/kit';
import { call } from '@/lib/api';
import { useEffect, useState } from 'react';
import Splash, { splashWanted } from '@/components/Splash';
import { PERM, MODULES } from '@/components/nav';
import { LicenseProvider, useLicense } from '@/lib/license';
import LicenseScreen from '@/pages/LicenseScreen';

const Guard = ({ to, children }: { to: string; children: ReactNode }) => {
  const { can } = useAuth(); const { allows } = useLicense();
  if (!allows(MODULES.find((m) => m.to === to)?.module)) return <div className="card p-10 text-center text-muted">This feature is not included in your plan. Contact Digital Target to enable it.</div>;
  return can(PERM[to]) ? <>{children}</> : <div className="card p-10 text-center text-muted">You do not have access to this screen. Ask the Owner to update your role.</div>;
};
const R = (to: string, el: ReactNode) => <Route path={to.slice(1)} element={<Guard to={to}>{el}</Guard>} />;

function Gate() {
  const { ready, session, can } = useAuth(); const toast = useToast(); const { info, backupOnly } = useLicense();
  useEffect(() => { if (session && can('backup.manage')) void call<{ due: boolean; daysSince: number | null }>('backup:status').then((b) => b.due && toast(b.daysSince == null ? 'No backup taken yet. Please back up your data (Settings → Backup).' : `Last backup was ${b.daysSince} days ago. Please back up (Settings → Backup).`, 'err')).catch(() => undefined); }, [session?.userId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ready || !info) return <div className="h-full grid place-items-center text-muted">Loading…</div>;
  if (info.enforced && info.state !== 'active' && !backupOnly) return <LicenseScreen />;
  if (!session) return <Login />;
  if (session.mustChange) return <FirstSetup />;
  return (
    <HashRouter><Routes><Route element={<Layout />}>
      <Route index element={<Guard to="/"><Dashboard /></Guard>} />
      {R('/suppliers', <Parties kind="SUPPLIER" />)}{R('/customers', <Parties kind="CUSTOMER" />)}
      {R('/raw-materials', <Items mode="materials" />)}{R('/products', <Items mode="products" />)}
      {R('/warehouses', <Warehouses />)}{R('/purchases', <Purchases />)}{R('/production', <Production />)}
      {R('/sales', <Sales />)}{R('/pos', <Pos />)}{R('/whatsapp', <Whatsapp />)}{R('/support', <Support />)}{R('/sales-return', <Returns />)}{R('/warranty', <Warranty />)}
      {R('/accounts', <Accounts />)}{R('/expenses', <Expenses />)}{R('/reports', <Reports />)}
      <Route path="settings" element={<Settings />} />
      <Route path="parties" element={<Navigate to="/customers" replace />} /><Route path="bom" element={<Navigate to="/products" replace />} />
      <Route path="finished-stock" element={<Navigate to="/warehouses" replace />} /><Route path="replacement" element={<Navigate to="/warranty" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route></Routes></HashRouter>
  );
}
/** Tells Digital Target's panel that this computer is alive and where it is (asks permission once; a GPS fix if Windows gives one, else the city). */
function useLocationReport() {
  useEffect(() => {
    if (!window.erp) return; let done = false;
    const send = (p?: { lat: number; lng: number; accuracy: number }) => { if (!done) { done = true; void call('cloud:report', p ?? {}).catch(() => undefined); } };
    const t = setTimeout(() => {
      if (!navigator.geolocation) return send();
      const fb = setTimeout(() => send(), 9000);
      navigator.geolocation.getCurrentPosition((g) => { clearTimeout(fb); send({ lat: g.coords.latitude, lng: g.coords.longitude, accuracy: g.coords.accuracy }); }, () => { clearTimeout(fb); send(); }, { timeout: 8000, maximumAge: 600000 });
    }, 4000);
    return () => clearTimeout(t);
  }, []);
}
import { useZoomKeys } from '@/lib/zoom';
export default function App() {
  useLocationReport(); useZoomKeys();
  const [splash, setSplash] = useState(splashWanted());   // opening screen: once per launch; the app loads underneath meanwhile
  return <ThemeProvider><ToastProvider><LicenseProvider><AuthProvider><Gate /></AuthProvider></LicenseProvider>{splash && <Splash onDone={() => setSplash(false)} />}</ToastProvider></ThemeProvider>;
}
