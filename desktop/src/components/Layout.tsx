import { NavLink, Outlet } from 'react-router-dom';
import { Search, CalendarDays, Clock, UserCircle2, ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NAV } from './nav';
import { useTheme } from '@/lib/theme';
import logo from '@/lib/logo.svg';

function Clock12() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t); }, []);
  return (
    <div className="flex items-center gap-5 text-sm">
      <div className="flex items-center gap-2"><CalendarDays size={18} className="text-primary" />
        <div className="leading-tight"><div className="font-semibold">{now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
          <div className="text-muted text-xs">{now.toLocaleDateString('en-GB', { weekday: 'long' })}</div></div></div>
      <div className="h-8 w-px bg-line" />
      <div className="flex items-center gap-2"><Clock size={18} className="text-primary" />
        <div className="font-semibold">{now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div></div>
    </div>
  );
}

export default function Layout() {
  const { theme } = useTheme();
  return (
    <div className="flex h-full">
      <aside className="w-[230px] shrink-0 flex flex-col text-white" style={{ background: 'var(--sidebar)' }}>
        <div className="px-5 pt-6 pb-5 flex flex-col items-center gap-2 border-b border-white/10">
          {theme.logoUrl ? <img src={theme.logoUrl} alt={theme.appName} className="h-12 max-w-[160px] object-contain" /> : <img src={logo} alt="Digital Target" className="h-12 w-12" />}
          <div className="text-center leading-tight">{theme.logoUrl
            ? <div className="font-extrabold tracking-wide text-[13px]">{theme.appName}</div>
            : <><div className="font-extrabold tracking-wide text-[15px]">DIGITAL TARGET</div><div className="text-[10px] tracking-[.18em] text-white/60">SOFTWARE &amp; TECHNOLOGIES</div></>}</div>
        </div>
        <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-1">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'}
              className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14px] font-medium transition ${isActive ? 'bg-primary text-white shadow-md' : 'text-white/75 hover:bg-white/10 hover:text-white'}`}>
              <Icon size={18} strokeWidth={1.9} /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="p-4 border-t border-white/10 text-xs text-white/60">Powered by <b className="text-white">Digital Target</b></div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-[68px] shrink-0 flex items-center gap-6 px-7 bg-surface border-b border-line">
          <div className="min-w-[200px]"><div className="font-bold text-[17px] leading-tight">{theme.appName}</div>
            <div className="text-xs text-muted">Offline mode</div></div>
          <label className="flex-1 max-w-xl flex items-center gap-2 rounded-full border border-line px-4 h-10 bg-app text-sm text-muted">
            <Search size={17} /><input className="bg-transparent outline-none flex-1 text-ink" placeholder="Search anything... (Ctrl + K)" /></label>
          <div className="ml-auto flex items-center gap-6"><Clock12 />
            <div className="h-8 w-px bg-line" />
            <button className="flex items-center gap-2 text-sm font-semibold"><UserCircle2 size={30} className="text-primary" /> Admin <ChevronDown size={15} /></button></div>
        </header>
        <main className="flex-1 overflow-y-auto p-7"><Outlet /></main>
        <footer className="h-9 shrink-0 flex items-center justify-between px-7 text-xs text-muted bg-surface border-t border-line">
          <span><span className="inline-block h-2 w-2 rounded-full bg-emerald-500 mr-2" />Database: Local (Offline Mode) &nbsp;|&nbsp; Branch: Main Office</span>
          <span>{theme.footerText} &nbsp;|&nbsp; v0.1.0</span>
        </footer>
      </div>
    </div>
  );
}
