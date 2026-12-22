import { useEffect, useState } from 'react';
import { CalendarDays, Clock, ChevronDown, UserRound, LogOut } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { call } from '@/lib/api';

import { useScale, zoomIn, zoomOut, zoomReset, ZOOM_LIMITS } from '@/lib/zoom';
export function useNow() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  return now;
}
const tzName = () => {
  const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return z === 'Asia/Karachi' ? 'PKT' : new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value ?? '';
};

export function DateBlock({ weekday = true, icon = true }: { weekday?: boolean; icon?: boolean }) {
  const n = useNow();
  return (
    <div className="flex items-center gap-3">{icon && <CalendarDays size={30} strokeWidth={1.6} />}
      <div className="leading-tight"><div className="font-semibold text-[17px]">{n.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
        {weekday && <div className="opacity-70 text-sm">{n.toLocaleDateString('en-GB', { weekday: 'long' })}</div>}</div></div>
  );
}
export function TimeBlock() {
  const n = useNow();
  return (
    <div className="flex items-center gap-3"><Clock size={30} strokeWidth={1.6} />
      <div className="leading-tight"><div className="font-semibold text-[17px]">{n.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div><div className="opacity-70 text-sm">({tzName()})</div></div></div>
  );
}
export function AdminChip({ tone = 'primary', name }: { tone?: 'primary' | 'dark'; name?: string }) {
  const { session, signOut } = useAuth(); const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2.5 font-semibold text-[16px]">
        <span className="h-10 w-10 rounded-full grid place-items-center text-white" style={{ background: tone === 'primary' ? 'var(--primary)' : '#222' }}><UserRound size={22} /></span>{name ?? session?.fullName ?? 'User'}<ChevronDown size={16} /></button>
      {open && <div className="absolute right-0 top-12 z-40 card text-ink w-52 py-1 shadow-xl">
        <div className="px-4 py-2 text-xs text-muted border-b border-line">{session?.username} · {session?.role}</div>
        <button onClick={() => void signOut()} className="w-full flex items-center gap-2 px-4 py-2 text-sm hover:bg-black/5"><LogOut size={16} />Sign out</button></div>}
    </div>
  );
}
export const Divider = ({ className = '' }: { className?: string }) => <span className={`h-10 w-px bg-current opacity-25 ${className}`} />;

/** Text size control in the bottom corner: A- / percentage (click to reset) / A+. Also Ctrl +, Ctrl -, Ctrl 0. */
export function ZoomControl() {
  const sc = useScale(); const pct = Math.round(sc * 100);
  const b = 'h-6 min-w-6 px-1.5 rounded border border-current/30 hover:bg-white/15 font-bold disabled:opacity-30';
  return <span className="flex items-center gap-1" title="Text size (Ctrl + / Ctrl - / Ctrl 0)"><button type="button" className={b} aria-label="Smaller text" disabled={sc <= ZOOM_LIMITS.MIN} onClick={zoomOut} style={{ fontSize: 11 }}>A−</button><button type="button" className={b} aria-label="Reset text size" onClick={zoomReset} style={{ minWidth: 48 }}>{pct}%</button><button type="button" className={b} aria-label="Larger text" disabled={sc >= ZOOM_LIMITS.MAX} onClick={zoomIn} style={{ fontSize: 15 }}>A+</button></span>;
}

export function StatusFooter({ appName, footer, dark = true }: { appName: string; footer: string; dark?: boolean }) {
  const [ver, setVer] = useState('');
  useEffect(() => { void call<{ version: string }>('app:info').then((i) => setVer(i.version)).catch(() => undefined); }, []);
  return (
    <footer className={`h-9 shrink-0 flex items-center justify-between px-5 text-[13px] ${dark ? 'bg-[#0B0B0B] text-white' : 'bg-surface text-muted border-t border-line'}`}>
      <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500 pulse-dot" style={{ animationName: 'none' }} />Database: Local (Offline Mode) &nbsp;|&nbsp; Branch: Main Office</span>
      <span className="flex items-center gap-3"><ZoomControl /><span>{appName} &nbsp; v{ver || '1'} &nbsp;|&nbsp; {footer}</span></span>
    </footer>
  );
}
