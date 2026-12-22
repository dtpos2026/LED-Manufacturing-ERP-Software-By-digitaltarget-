import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Search, Bell, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { call } from '@/lib/api';
import { Star } from 'lucide-react';
import { useTheme } from '@/lib/theme';
import { useShowWarranty, useUiMode, ADVANCED_ROUTES } from '@/lib/prefs';
import ErrorBoundary from './ErrorBoundary';
import { BrandMark, FlowerArt, GeoMark } from './art';
import { NAV_SIMPLE, NAV_VIBRANT, NAV_VIBRANT_DARK, MODULES, PERM, type NavEntry } from './nav';
import { AdminChip, DateBlock, Divider, StatusFooter, TimeBlock } from './shell-parts';
import { usePlan } from '@/lib/plan';
import { useAuth } from '@/lib/auth';
import { useCompany } from '@/lib/company';
import { useBrand } from '@/lib/brand';
import { useLicense } from '@/lib/license';
import type { ThemeConfig } from '@dt/contracts';

const lum = (hex: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex); if (!m) return 0; const v = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
/** The V-mark is drawn in the theme colour; where that is too close to the header/sidebar colour it is lightened so the logo never disappears. */
const markColor = (t: ThemeConfig) => { const a = lum(t.primary) + 0.05, b = lum(t.sidebar) + 0.05, ratio = Math.max(a, b) / Math.min(a, b); return ratio >= 3 ? t.primary : `color-mix(in srgb, ${t.primary} 40%, #ffffff)`; };
/** Brand lock-up. Theme brand (default): exactly as in v1.2 - for names starting with "V" the red V-mark IS the first letter (as in the real VIBRANT logo). "My company": the customer's own logo and name (Settings > Appearance). */
function Brand({ t, size = 60, wordmark = 'text-[34px]', stacked = false, short = false }: { t: ThemeConfig; size?: number; wordmark?: string; stacked?: boolean; short?: boolean }) {
  const br = useBrand();
  if (br.company) {
    const small = br.name.length > 20 ? 0.62 : br.name.length > 14 ? 0.78 : 1;
    return (
      <div className={`flex ${stacked ? 'flex-col items-center text-center' : 'items-center'} gap-2.5 min-w-0`}>
        {br.logo ? <img src={br.logo} alt={br.name} style={{ height: size, maxWidth: size * 2.4 }} className="object-contain rounded-md bg-white/95 p-1" /> : <GeoMark size={size} />}
        <div className="leading-tight min-w-0">
          <div className={`${wordmark} font-black tracking-[.01em]`} style={{ fontSize: `calc(1em * ${small})`, whiteSpace: stacked ? 'normal' : 'nowrap', maxWidth: stacked ? 190 : 340, overflow: 'hidden', textOverflow: 'ellipsis' }} title={br.name}>{br.name}</div>
          <div className="text-[13px] mt-1 opacity-90 whitespace-nowrap overflow-hidden text-ellipsis" style={{ maxWidth: stacked ? 190 : 340 }}>{br.tagline || (short ? 'ERP' : t.appName)}</div></div>
      </div>);
  }
  const vStyle = !t.logoUrl && /^v/i.test(t.brandName);
  const rest = vStyle ? t.brandName.slice(1) : t.brandName;
  return (
    <div className={`flex ${stacked ? 'flex-col items-center text-center' : 'items-center'} gap-2.5`}>
      {t.logoUrl ? <img src={t.logoUrl} alt={t.brandName} style={{ height: size }} className="object-contain" /> : !vStyle && <GeoMark size={size} />}
      {!t.logoUrl && <div className="leading-none">
        <div className="flex items-end">{vStyle && <span className="-mr-[3px] -mb-[3px]"><BrandMark size={size * 0.92} color={markColor(t)} /></span>}
          <span className={`${wordmark} font-black tracking-[.01em] origin-left`} style={{ transform: 'scaleX(.86)', fontStretch: 'condensed' }}>{rest}</span>
          <sup className="text-[11px] ml-[-8px] mb-auto">®</sup></div>
        <div className="text-[13px] mt-1.5 opacity-90 whitespace-nowrap">{short ? t.brandTagline.split('|')[0].trim() : t.brandTagline}</div></div>}
    </div>
  );
}

function SideNav({ groups: all, variant }: { groups: NavEntry[][]; variant: 'block' | 'pill' }) {
  let i = 0; const { can } = useAuth(); const { allows } = useLicense(); const warranty = useShowWarranty(); const { simple } = useUiMode();
  const groups = all.map((g) => g.filter((n) => !(simple && ADVANCED_ROUTES.includes(n.to)) && (warranty || !/^\/(warranty|replacement)/.test(n.to)) && can(PERM[n.to]) && allows(MODULES.find((m) => m.to === n.to)?.module))).filter((g) => g.length);
  return (
    <nav className="flex-1 overflow-y-auto py-2">
      {groups.map((g, gi) => (
        <div key={gi} className={gi > 0 ? 'border-t border-white/15 mt-2 pt-2' : ''}>
          {g.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} style={{ '--i': i++ } as React.CSSProperties}
              className={({ isActive }) => `nav-in flex items-center gap-3.5 text-[14.5px] font-medium transition-colors ${variant === 'block' ? 'px-5 py-[7px]' : 'mx-3 px-4 py-[7px] rounded-xl my-0.5 text-[15px]'} ${isActive ? 'bg-primary text-white font-semibold shadow-lg' : 'text-white hover:bg-white/10'}`}>
              <Icon size={variant === 'block' ? 22 : 21} strokeWidth={2} className="shrink-0" /><span className="leading-tight">{label}</span>
            </NavLink>))}
        </div>))}
    </nav>
  );
}

function SearchBox({ pill }: { pill?: boolean }) {
  const nav = useNavigate(); const { can } = useAuth(); const { allows } = useLicense(); const { simple } = useUiMode();
  const [q, setQ] = useState(''); const [open, setOpen] = useState(false); const [hits, setHits] = useState<{ group: string; label: string; sub: string; to: string }[]>([]); const [cur, setCur] = useState(0);
  const ref = useRef<HTMLInputElement>(null); const box = useRef<HTMLDivElement>(null);
  const pages = useMemo(() => { const s = q.trim().toLowerCase(); if (!s) return []; return MODULES.filter((m) => !(simple && ADVANCED_ROUTES.includes(m.to)) && m.label.toLowerCase().includes(s) && can(PERM[m.to]) && allows(m.module)).slice(0, 5).map((m) => ({ group: 'Go to', label: m.label, sub: 'Open this section', to: m.to })); }, [q, can, allows, simple]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus(); setOpen(true); } };
    const c = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('keydown', k); window.addEventListener('mousedown', c); return () => { window.removeEventListener('keydown', k); window.removeEventListener('mousedown', c); };
  }, []);
  useEffect(() => { const s = q.trim(); if (s.length < 2) { setHits([]); return; } const t = setTimeout(() => { call<typeof hits>('search:all', { q: s }).then((r) => { setHits(r ?? []); setCur(0); }).catch(() => setHits([])); }, 200); return () => clearTimeout(t); }, [q]);
  const all = [...pages, ...hits];
  const go = (r: { to: string }) => { setOpen(false); setQ(''); nav(r.to); };
  return (
    <div ref={box} className="relative w-full max-w-[500px]">
      <label className={`flex items-center gap-3 h-12 px-5 w-full ${pill ? 'rounded-full bg-white text-gray-500' : 'rounded-lg bg-white/5 border border-white/25 text-white/60'}`}>
        <Search size={22} className={pill ? 'text-gray-800' : ''} />
        <input ref={ref} value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); (e.target as HTMLElement).blur(); } else if (e.key === 'ArrowDown') { e.preventDefault(); setCur((c) => Math.min(all.length - 1, c + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setCur((c) => Math.max(0, c - 1)); } else if (e.key === 'Enter' && all[cur]) go(all[cur]); }}
          className={`bg-transparent outline-none flex-1 text-[15px] placeholder:text-inherit ${pill ? 'text-gray-900' : 'text-white'}`} placeholder="Search anything... (Ctrl + K)" /></label>
      {open && q.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-14 z-[70] rounded-xl bg-white text-gray-900 shadow-2xl border border-gray-200 max-h-[420px] overflow-auto py-1.5" style={{ minWidth: 340 }}>
          {all.length === 0 ? <div className="px-4 py-3 text-sm text-gray-500">Nothing found for "{q.trim()}".</div> : all.map((r, i) => (
            <button key={i} onMouseEnter={() => setCur(i)} onClick={() => go(r)} className={`w-full text-left px-4 py-2 flex items-center gap-3 ${i === cur ? 'bg-gray-100' : ''}`}>
              <span className="text-[10px] uppercase tracking-wide font-bold text-gray-400 w-24 shrink-0">{r.group}</span>
              <span className="min-w-0"><span className="block text-sm font-semibold truncate">{r.label}</span><span className="block text-xs text-gray-500 truncate">{r.sub}</span></span></button>))}
        </div>)}
    </div>
  );
}

const Ribbon = ({ text, thin }: { text: string; thin?: boolean }) => (
  <div className={`absolute right-0 bottom-0 ribbon-in flex items-center justify-end pr-7 text-white font-bold italic ${thin ? 'h-[22px] text-[14px]' : 'h-[28px] text-[16px]'}`}
    style={{ width: 640, background: 'var(--primary)', clipPath: 'polygon(36px 0,100% 0,100% 100%,0 100%)' }}>{text}</div>
);

/* ---- Design 1: Vibrant Light ---- */
function VibrantLight({ t }: { t: ThemeConfig }) {
  const plan = usePlan();
  return (
    <div className="flex flex-col h-full" style={{ background: 'var(--bg)' }}>
      <header className="relative h-[88px] shrink-0 flex items-center gap-7 px-8 text-white" style={{ background: 'var(--sidebar)', borderBottom: '3px solid color-mix(in srgb, var(--primary) 85%, transparent)' }}>
        <Brand t={t} /><span className="h-14 w-px bg-white/35" />
        {t.headerSlogan && <span className="text-[22px] whitespace-nowrap">{t.headerSlogan}</span>}
        <div className="flex-1 flex"><SearchBox pill /></div>
        <div className="flex items-center gap-6 pb-3"><DateBlock /><Divider /><TimeBlock /><Divider /><AdminChip /></div>
        <Ribbon text={t.footerText} />
      </header>
      <div className="flex flex-1 min-h-0">
        <aside className="w-[214px] shrink-0 flex flex-col text-white" style={{ background: 'var(--sidebar)' }}>
          <SideNav groups={NAV_VIBRANT} variant="block" />
          <div className="p-3 pt-1">
            <div className="flex justify-center mb-2 scale-90"><Brand t={t} size={38} wordmark="text-[22px]" short /></div>
            {plan && <div className="rounded-lg px-3 py-2 flex items-center gap-3 border border-white/40 pop" style={{ background: 'linear-gradient(135deg, color-mix(in srgb, var(--primary) 70%, black), var(--primary))' }}>
              <Star size={26} className="fill-white text-white shrink-0" /><div className="leading-tight"><div className="text-[13px] font-semibold">{plan.name}</div>{plan.price > 0 && <div className="text-[19px] font-extrabold" style={{ color: '#FFD84D' }}>PKR {Math.round(plan.price / 100).toLocaleString('en-PK')}/-</div>}</div></div>}
          </div>
        </aside>
        <main className="flex-1 overflow-y-auto px-6 py-3" key={useLocation().pathname}><div className="route-fade h-full"><ErrorBoundary><Outlet /></ErrorBoundary></div></main>
      </div>
      <StatusFooter appName={t.appName} footer={t.footerText} />
    </div>
  );
}

/* ---- Design 2: Vibrant Dark ---- */
function VibrantDark({ t }: { t: ThemeConfig }) {
  return (
    <div className="flex flex-col h-full" style={{ background: 'var(--bg)' }}>
      <header className="relative h-[92px] shrink-0 flex items-center gap-8 px-9 text-white" style={{ background: 'var(--sidebar)', borderBottom: '2px solid color-mix(in srgb, var(--primary) 55%, transparent)' }}>
        <Brand t={t} wordmark="text-[36px]" /><span className="h-14 w-px bg-white/35" />
        <div className="flex-1 flex"><SearchBox /></div>
        <div className="flex items-center gap-7 pb-3">
          <button className="relative"><Bell size={30} strokeWidth={1.7} /><span className="absolute -top-1.5 -right-2 h-5 w-5 rounded-full bg-red-600 text-[11px] font-bold grid place-items-center pulse-dot">3</span></button>
          <DateBlock weekday={false} /><AdminChip />
        </div>
        <Ribbon text={t.footerText} thin />
      </header>
      <div className="flex flex-1 min-h-0">
        <aside className="w-[214px] shrink-0 flex flex-col text-white" style={{ background: 'var(--sidebar)' }}>
          <SideNav groups={NAV_VIBRANT_DARK} variant="block" />
          <div className="flex justify-center pb-2"><FlowerArt height={118} /></div>
        </aside>
        <main className="flex-1 overflow-y-auto px-6 py-3" key={useLocation().pathname}><div className="route-fade h-full"><ErrorBoundary><Outlet /></ErrorBoundary></div></main>
      </div>
      <StatusFooter appName={t.appName} footer={t.footerText} />
    </div>
  );
}

/* ---- Design 3: Simple ---- */
function Simple({ t }: { t: ThemeConfig }) {
  const { pathname } = useLocation(); const br = useBrand();
  const m = MODULES.find((x) => x.to === pathname);
  const home = pathname === '/';
  return (
    <div className="flex h-full">
      <aside className="w-[236px] shrink-0 flex flex-col text-white" style={{ background: 'var(--sidebar)' }}>
        <div className="pt-7 pb-5 flex justify-center"><Brand t={t} size={64} wordmark="text-[27px]" stacked /></div>
        <SideNav groups={NAV_SIMPLE} variant="pill" />
        <div className="border-t border-white/15 p-5 flex items-center gap-3">{/^v/i.test(t.brandName) ? <BrandMark size={44} /> : <GeoMark size={40} />}<div className="text-[15px] leading-tight">{t.footerText.replace('Powered by ', 'Powered by\n').split('\n').map((l, i) => <div key={i} className={i ? 'font-semibold' : ''}>{l}</div>)}</div></div>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-[124px] shrink-0 bg-surface flex items-center justify-between px-11" style={{ borderBottom: '2px solid var(--primary)' }}>
          <div><h1 className="text-[40px] font-extrabold leading-tight tracking-tight">{home ? 'Dashboard' : (m?.label ?? 'Dashboard')}</h1>
            <p className="text-[22px] text-muted -mt-0.5">{br.company ? (home ? `Welcome to ${br.name}` : `${br.name} · ${t.appName}`) : (home ? `Welcome to ${t.appName}` : t.appName)}</p></div>
          <div className="flex items-center gap-6"><DateBlock /><Divider /><TimeBlock /><Divider /><AdminChip /></div>
        </header>
        <main className="flex-1 overflow-y-auto p-9" key={pathname}><div className="route-fade h-full"><ErrorBoundary><Outlet /></ErrorBoundary></div></main>
      </div>
    </div>
  );
}

/** The three designs are drawn on a 1600x900 canvas; scale to the real window so proportions never change. */
function useFitZoom() {
  const calc = () => ({ z: Math.min(3, Math.max(0.6, Math.min(window.innerWidth / 1600, window.innerHeight / 900) * getScale())), w: window.innerWidth, h: window.innerHeight });
  const [v, setV] = useState(calc);
  useEffect(() => {
    if (window.erp) return;                       // Electron: main process sets the native zoom factor
    let t: number; const f = () => { clearTimeout(t); t = window.setTimeout(() => setV(calc()), 60); };
    window.addEventListener('resize', f); window.addEventListener('dt-zoom', f); return () => { window.removeEventListener('resize', f); window.removeEventListener('dt-zoom', f); clearTimeout(t); };
  }, []);
  return window.erp ? { z: 1, w: window.innerWidth, h: window.innerHeight } : v;
}

import { getScale } from '@/lib/zoom';
export default function Layout() {
  const { theme } = useTheme();
  const L = theme.dashboardLayout;
  const { z, w, h } = useFitZoom();
  return <div data-layout={L} style={window.erp ? { width: '100%', height: '100%' } : { zoom: z, width: w / z, height: h / z }}>{L === 'simple' ? <Simple t={theme} /> : L === 'vibrant-dark' ? <VibrantDark t={theme} /> : <VibrantLight t={theme} />}</div>;
}
export { Plus };
