import { NavLink, Outlet } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { LayoutDashboard, Building2, KeyRound, Monitor, Palette, Puzzle, CreditCard, Headphones, History, Users, Settings, Moon, Sun, CalendarDays, Clock, ChevronDown, LogOut, UserRound, MapPin } from 'lucide-react';
import { useAuth } from '@/auth';

export const GeoMark = ({ size = 56 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 64 64" aria-hidden><path fill="#fff" d="M6 6h26v26zM32 6h26v26zM6 32h26v26zM32 32h26v26z" /></svg>);

const NAV = [
  ['/', 'Dashboard', LayoutDashboard], ['/companies', 'Companies', Building2], ['/licenses', 'Licenses', KeyRound], ['/devices', 'Devices', Monitor], ['/locations', 'Locations', MapPin],
  ['/themes', 'Themes & Branding', Palette], ['/modules', 'Modules', Puzzle], ['/billing', 'Billing', CreditCard], ['/support', 'Support', Headphones],
  ['/activity', 'Activity Log', History], ['/admins', 'Admins & Roles', Users], ['/settings', 'Settings', Settings],
] as const;

export function useDark() {
  const [dark, setDark] = useState(() => localStorage.getItem('dt-dark') === '1');
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); localStorage.setItem('dt-dark', dark ? '1' : '0'); }, [dark]);
  return [dark, setDark] as const;
}

export default function Shell() {
  const { user, role, logout } = useAuth();
  const [dark, setDark] = useDark();
  const [now, setNow] = useState(new Date());
  const [menu, setMenu] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t); }, []);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Karachi' ? 'PKT' : 'Local';
  return (
    <div className="flex h-full">
      <aside className="w-[236px] shrink-0 flex flex-col text-white" style={{ background: 'var(--side)' }}>
        <div className="pt-7 pb-5 flex flex-col items-center gap-1.5 border-b border-white/10 mx-5"><GeoMark size={58} />
          <div className="text-center leading-none"><div className="font-extrabold text-[22px] tracking-wide">DIGITAL</div><div className="font-extrabold text-[22px] tracking-wide">TARGET</div></div></div>
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-4 py-2.5 text-[15px] font-medium transition-colors ${isActive ? 'bg-brand text-white shadow-lg' : 'text-white/80 hover:bg-white/10 hover:text-white'}`}>
              <Icon size={20} strokeWidth={1.9} />{label}</NavLink>))}
        </nav>
        <div className="border-t border-white/10 mx-5 py-4 flex items-center gap-3 text-sm"><GeoMark size={32} /><div className="leading-tight text-white/80">Powered by<div className="font-semibold text-white">Digital Target</div></div></div>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-[72px] shrink-0 flex items-center justify-between px-8 text-white" style={{ background: 'var(--brand)' }}>
          <h1 className="text-[26px] font-bold tracking-tight">DT Super Admin</h1>
          <div className="flex items-center gap-6 text-sm">
            <div className="flex items-center gap-2.5"><CalendarDays size={24} strokeWidth={1.5} /><div className="leading-tight"><div className="font-semibold">{now.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })}</div><div className="opacity-75 text-xs">{now.toLocaleDateString('en-GB', { weekday: 'long' })}</div></div></div>
            <span className="h-8 w-px bg-white/30" />
            <div className="flex items-center gap-2.5"><Clock size={24} strokeWidth={1.5} /><div className="leading-tight"><div className="font-semibold">{now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div><div className="opacity-75 text-xs">({tz})</div></div></div>
            <span className="h-8 w-px bg-white/30" />
            <button onClick={() => setDark(!dark)} title="Light / dark" className="h-9 w-9 grid place-items-center rounded-full hover:bg-white/15">{dark ? <Sun size={19} /> : <Moon size={19} />}</button>
            <div className="relative"><button onClick={() => setMenu(!menu)} className="flex items-center gap-2 font-semibold"><span className="h-9 w-9 rounded-full bg-white/20 grid place-items-center"><UserRound size={20} /></span><span className="text-left leading-tight">{user?.displayName ?? user?.email?.split('@')[0]}<div className="text-[11px] font-normal opacity-70">{role}</div></span><ChevronDown size={15} /></button>
              {menu && <div className="absolute right-0 mt-2 card text-ink min-w-[180px] py-1 z-30"><div className="px-4 py-2 text-xs text-muted truncate">{user?.email}</div><button onClick={logout} className="w-full flex items-center gap-2 px-4 py-2 text-sm hover:bg-soft"><LogOut size={16} />Sign out</button></div>}</div>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto px-8 py-7"><Outlet /></main>
        <footer className="h-10 shrink-0 flex items-center justify-between px-8 text-xs text-muted border-t border-line bg-surface"><span>Powered by <b className="text-brand">Digital Target</b></span><span>DT Super Admin Panel &nbsp;|&nbsp; v1.0.0</span></footer>
      </div>
    </div>
  );
}
