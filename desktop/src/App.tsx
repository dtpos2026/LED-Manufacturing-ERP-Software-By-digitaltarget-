import { HashRouter, Route, Routes } from 'react-router-dom';
import Layout from '@/components/Layout';
import Dashboard from '@/pages/Dashboard';
import Settings from '@/pages/Settings';
import ModulePage from '@/pages/ModulePage';
import { MODULES } from '@/components/nav';
import { ThemeProvider } from '@/lib/theme';

export default function App() {
  return (
    <ThemeProvider><HashRouter><Routes><Route element={<Layout />}>
      <Route index element={<Dashboard />} /><Route path="settings" element={<Settings />} />
      {MODULES.filter((n) => !['/', '/settings'].includes(n.to)).map((n) => <Route key={n.to} path={n.to.slice(1)} element={<ModulePage />} />)}
    </Route></Routes></HashRouter></ThemeProvider>
  );
}
