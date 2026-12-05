import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './auth';
import Shell from './components/Shell';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Companies from './pages/Companies';
import Themes from './pages/Themes';
import Soon from './pages/Soon';

function Gate() {
  const { user, role, loading, logout } = useAuth();
  if (loading) return <div className="h-full grid place-items-center text-muted">Loading…</div>;
  if (!user) return <Login />;
  if (!role) return (<div className="h-full grid place-items-center p-6"><div className="card p-10 max-w-md text-center"><ShieldAlert size={40} className="mx-auto text-orange-500" /><h1 className="text-xl font-bold mt-3">No access</h1>
    <p className="text-sm text-muted mt-2">{user.email} is not an authorised Digital Target staff account. Ask a Super Admin to assign you a role.</p><button onClick={logout} className="btn btn-primary mt-5">Sign out</button></div></div>);
  return (<Routes><Route element={<Shell />}>
    <Route index element={<Dashboard />} /><Route path="companies" element={<Companies />} /><Route path="themes" element={<Themes />} />
    {['licenses', 'devices', 'modules', 'billing', 'support', 'activity', 'admins', 'settings'].map((p) => <Route key={p} path={p} element={<Soon />} />)}
    <Route path="*" element={<Navigate to="/" replace />} /></Route></Routes>);
}
export default function App() { return <AuthProvider><BrowserRouter><Gate /></BrowserRouter></AuthProvider>; }
