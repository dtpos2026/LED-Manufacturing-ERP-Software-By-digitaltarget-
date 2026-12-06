import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './auth';
import Shell from './components/Shell';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Companies from './pages/Companies';
import CompanyProfile from './pages/CompanyProfile';
import Themes from './pages/Themes';
import Licenses from './pages/Licenses';
import Devices from './pages/Devices';
import LicenseProfile from './pages/LicenseProfile';
import DeviceProfile from './pages/DeviceProfile';
import Locations from './pages/Locations';
import Modules from './pages/Modules';
import Billing from './pages/Billing';
import Support from './pages/Support';
import Activity from './pages/Activity';
import Admins from './pages/Admins';
import Settings from './pages/Settings';

function Gate() {
  const { user, role, loading, logout } = useAuth();
  if (loading) return <div className="h-full grid place-items-center text-muted">Loading…</div>;
  if (!user) return <Login />;
  if (!role) return (<div className="h-full grid place-items-center p-6"><div className="card p-10 max-w-md text-center"><ShieldAlert size={40} className="mx-auto text-orange-500" /><h1 className="text-xl font-bold mt-3">No access</h1>
    <p className="text-sm text-muted mt-2">{user.email} is not an authorised Digital Target staff account. Ask a Super Admin to assign you a role.</p><button onClick={logout} className="btn btn-primary mt-5">Sign out</button></div></div>);
  return (<Routes><Route element={<Shell />}>
    <Route index element={<Dashboard />} /><Route path="companies" element={<Companies />} /><Route path="companies/:id" element={<CompanyProfile />} /><Route path="themes" element={<Themes />} />
    <Route path="licenses" element={<Licenses />} /><Route path="licenses/:id" element={<LicenseProfile />} /><Route path="devices" element={<Devices />} /><Route path="devices/:id" element={<DeviceProfile />} /><Route path="locations" element={<Locations />} /><Route path="modules" element={<Modules />} /><Route path="billing" element={<Billing />} />
    <Route path="support" element={<Support />} /><Route path="activity" element={<Activity />} /><Route path="admins" element={<Admins />} /><Route path="settings" element={<Settings />} />
    <Route path="*" element={<Navigate to="/" replace />} /></Route></Routes>);
}
export default function App() { return <AuthProvider><BrowserRouter><Gate /></BrowserRouter></AuthProvider>; }
