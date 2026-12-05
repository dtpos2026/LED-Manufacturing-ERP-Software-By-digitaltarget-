import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, limit, orderBy, query } from 'firebase/firestore';
import { COLLECTIONS, THEME_PRESETS, type ThemeConfig } from '@dt/contracts';
import { Building2, KeyRound, Monitor, Clock, History, Palette, RefreshCw, CheckCircle2, ArrowRight, Check } from 'lucide-react';
import { db } from '@/firebase';
import { can, useAuth } from '@/auth';
import { useLive, tsMs, ago } from '@/lib/data';
import { Empty, Panel, Pill, Title } from '@/components/ui';
import { PRESET_LABELS, publishTheme } from './Themes';

interface Company { id: string; name: string; productName?: string; archived: boolean }
interface Lic { id: string; companyId: string; status: string; expiresAt?: number | null }
interface Dev { id: string; companyId: string; status: string }
interface ThemeRow { id: string; version: number; config: ThemeConfig }
interface Log { id: string; action: string; createdAt: unknown; details?: Record<string, string> }
const LOG_TEXT: Record<string, (l: Log) => string> = {
  'company.created': (l) => `Company created: ${l.details?.name ?? ''}`, 'company.updated': (l) => `Company updated: ${l.details?.name ?? ''}`, 'company.archived': (l) => `Company archived: ${l.details?.name ?? ''}`,
  'theme.updated': (l) => `Theme updated for ${l.details?.company ?? 'a company'} (${PRESET_LABELS[l.details?.preset ?? ''] ?? l.details?.preset})`, 'admin.login': () => 'Admin signed in',
};

function Stat({ label, value, icon: Icon, tone, i }: { label: string; value: number; icon: typeof Building2; tone: string; i: number }) {
  return (<div className="card p-5 flex items-center gap-4 fade-up" style={{ animationDelay: `${i * 70}ms`, borderBottom: `4px solid ${tone}` }}>
    <span className="h-16 w-16 rounded-full grid place-items-center shrink-0" style={{ background: `color-mix(in srgb, ${tone} 18%, transparent)`, color: tone }}><Icon size={30} /></span>
    <div><div className="text-[17px]">{label}</div><div className="text-[40px] font-extrabold leading-none mt-1">{value}</div></div></div>);
}

export default function Dashboard() {
  const { role } = useAuth();
  const companies = useLive<Company>(query(collection(db, COLLECTIONS.companies)));
  const licenses = useLive<Lic>(query(collection(db, COLLECTIONS.licenses)));
  const devices = useLive<Dev>(query(collection(db, COLLECTIONS.devices)));
  const themes = useLive<ThemeRow>(query(collection(db, COLLECTIONS.themes)));
  const logs = useLive<Log>(can.viewLogs(role) ? query(collection(db, COLLECTIONS.activityLogs), orderBy('createdAt', 'desc'), limit(5)) : null);

  const active = companies.rows.filter((c) => !c.archived);
  const soon = licenses.rows.filter((l) => l.status === 'active' && l.expiresAt && l.expiresAt - Date.now() < 30 * 864e5 && l.expiresAt > Date.now()).length;
  const themeOf = useMemo(() => Object.fromEntries(themes.rows.map((t) => [t.id, t])), [themes.rows]);

  const [sel, setSel] = useState(''); const [preset, setPreset] = useState<keyof typeof THEME_PRESETS>('dt-purple'); const [state, setState] = useState<'ready' | 'busy' | 'done' | 'error'>('ready');
  const companyId = sel || active[0]?.id || '';
  const apply = async () => {
    if (!companyId) return; setState('busy');
    try { const c = active.find((x) => x.id === companyId)!; const cur = themeOf[companyId]; await publishTheme(companyId, { ...THEME_PRESETS[preset], appName: cur?.config.appName ?? c.name, logoUrl: cur?.config.logoUrl ?? null }, cur?.version ?? 0, c.name); setState('done'); setTimeout(() => setState('ready'), 2500); }
    catch { setState('error'); }
  };

  return (<>
    <Title title="Super Admin Dashboard" sub="Welcome to Digital Target Super Admin Panel" />
    <div className="grid grid-cols-4 gap-5 mb-6">
      <Stat i={0} label="Total Companies" value={active.length} icon={Building2} tone="#7B2CBF" />
      <Stat i={1} label="Active Licenses" value={licenses.rows.filter((l) => l.status === 'active').length} icon={KeyRound} tone="#16A34A" />
      <Stat i={2} label="Registered Devices" value={devices.rows.length} icon={Monitor} tone="#2563EB" />
      <Stat i={3} label="Expiring Soon" value={soon} icon={Clock} tone="#F97316" />
    </div>
    <div className="grid grid-cols-[1.9fr_1fr] gap-6">
      <div className="space-y-6">
        <Panel title="Company Overview" right={<Link to="/companies" className="btn btn-ghost !py-1.5">View All <ArrowRight size={15} /></Link>}>
          {active.length === 0 ? <Empty text="No companies yet. Add your first company from the Companies page." /> : (
            <table className="w-full text-sm"><thead className="bg-soft text-left"><tr><th className="px-4 py-2.5">Company</th><th>Product</th><th>License</th><th>Theme</th><th>Devices</th><th>Status</th></tr></thead>
              <tbody>{active.slice(0, 6).map((c) => { const l = licenses.rows.find((x) => x.companyId === c.id); const t = themeOf[c.id]; return (
                <tr key={c.id} className="border-t border-line"><td className="px-4 py-3 font-semibold">{c.name}</td><td>{c.productName ?? '-'}</td>
                  <td>{l ? <Pill tone={l.status === 'active' ? 'green' : 'orange'}>{l.status === 'active' ? 'Active' : l.status}</Pill> : <Pill tone="grey">No licence</Pill>}</td>
                  <td>{t ? <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: t.config.primary }} /><span className="h-3 w-3 rounded-full -ml-1.5" style={{ background: t.config.sidebar }} />{PRESET_LABELS[t.config.presetId]}</span> : '-'}</td>
                  <td>{devices.rows.filter((d) => d.companyId === c.id).length}</td><td><Pill tone="green">Active</Pill></td></tr>); })}</tbody></table>)}
        </Panel>
        <Panel title="Recent Activity" right={<Link to="/activity" className="btn btn-ghost !py-1.5">View All <ArrowRight size={15} /></Link>}>
          {!can.viewLogs(role) ? <Empty text="Activity is visible to admins only." /> : logs.rows.length === 0 ? <Empty text="No activity recorded yet." /> : (
            <ul className="divide-y divide-line">{logs.rows.map((l) => <li key={l.id} className="flex items-center gap-4 py-3 text-[15px]"><History size={20} className="text-brand-2" /><span className="flex-1">{(LOG_TEXT[l.action] ?? (() => l.action))(l)}</span><span className="text-sm text-muted">{tsMs(l.createdAt) ? ago(tsMs(l.createdAt)) : 'just now'}</span></li>)}</ul>)}
        </Panel>
      </div>
      <section className="card overflow-hidden self-start fade-up">
        <div className="flex items-center gap-3 px-6 py-4 text-white text-lg font-bold" style={{ background: 'var(--brand)' }}><Palette size={22} />Quick Controls</div>
        <div className="p-6 space-y-4">
          {active.length === 0 ? <p className="text-sm text-muted">Add a company to use quick controls.</p> : <>
            <label className="block text-sm font-semibold">Select Company:<select className="input mt-1.5" value={companyId} onChange={(e) => setSel(e.target.value)}>{active.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="block text-sm font-semibold">Choose Theme:<select className="input mt-1.5" value={preset} onChange={(e) => setPreset(e.target.value as keyof typeof THEME_PRESETS)}>{(Object.keys(THEME_PRESETS) as (keyof typeof THEME_PRESETS)[]).map((k) => <option key={k} value={k}>{PRESET_LABELS[k]}</option>)}</select></label>
            <button className="btn btn-primary w-full justify-center" onClick={apply} disabled={!can.manageThemes(role) || state === 'busy'}>{state === 'done' ? <><Check size={17} />Applied</> : <><RefreshCw size={17} className={state === 'busy' ? 'animate-spin' : ''} />Apply Theme</>}</button>
            {!can.manageThemes(role) && <p className="text-xs text-muted">Only Super Admins can change themes.</p>}
            <div className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${state === 'error' ? 'bg-red-500/10 text-red-600' : 'bg-emerald-500/10 text-emerald-600'}`}><CheckCircle2 size={17} />{state === 'error' ? 'Theme sync: Failed' : state === 'busy' ? 'Theme sync: Publishing…' : 'Theme sync: Ready'}</div>
            <Link to="/themes" className="text-sm font-semibold text-brand-2 inline-flex items-center gap-1">Open full theme designer <ArrowRight size={14} /></Link></>}
        </div>
      </section>
    </div>
  </>);
}
