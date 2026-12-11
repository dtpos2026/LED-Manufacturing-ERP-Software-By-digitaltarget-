import { useUiMode, ADVANCED_SETTINGS_TABS } from '@/lib/prefs';
import { ClosingTab, ResetTab, GuideTab } from './DataTab';
import { useState } from 'react';
import { ThemeConfigSchema, type ThemeConfig } from '@dt/contracts';
import { useTheme } from '@/lib/theme';
import { PageTitle, Panel } from '@/components/ui';
import { Settings2 } from 'lucide-react';
import { Tabs, useAct } from '@/components/kit';
import { useAuth } from '@/lib/auth';
import { CompanyTab, TermsTab, UsersTab, BackupTab, AuditTab, AboutTab, HealthTab } from './SettingsTabs';
import { Palette } from 'lucide-react';
import { PrintTab } from './PrintTab';

const PRESET_LABEL: Record<string, string> = { 'dt-purple': 'Digital Target Purple', 'vibrant-red': 'Vibrant Red (Light)', 'vibrant-orange-dark': 'Vibrant Orange (Dark)', 'vibrant-orange': 'Orange Simple', 'corporate-blue': 'Corporate Blue', 'emerald-green': 'Emerald Green', 'modern-dark': 'Modern Dark' };

function Appearance() {
  const { theme, setTheme, presets } = useTheme();
  const [draft, setDraft] = useState<ThemeConfig>(theme);
  const [msg, setMsg] = useState('');
  const field = (k: 'primary' | 'secondary' | 'background' | 'sidebar' | 'text', label: string) => (
    <label className="flex items-center justify-between gap-3 text-sm">{label}
      <span className="flex items-center gap-2"><input type="color" value={draft[k]} onChange={(e) => setDraft({ ...draft, presetId: 'custom', [k]: e.target.value })} className="h-8 w-10 rounded border border-line" />
        <code className="text-xs w-16">{draft[k]}</code></span></label>);
  const save = async () => {
    const r = ThemeConfigSchema.safeParse(draft);
    if (!r.success) return setMsg(r.error.issues[0].message);
    await setTheme(r.data); setMsg('Theme saved.');
  };
  return (<>
    <Panel title="Theme & Branding" icon={Palette}><div className="grid grid-cols-2 gap-8">
      <div className="space-y-3">
        <div className="text-sm font-semibold">Preset</div>
        <div className="grid grid-cols-2 gap-2">{Object.entries(presets).map(([id, p]) => (
          <button key={id} onClick={() => setDraft({ ...p, brandSource: 'theme' })} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${draft.presetId === id ? 'border-primary ring-2 ring-primary/30' : 'border-line'}`}>
            <span className="h-4 w-4 rounded-full" style={{ background: p.primary }} /><span className="h-4 w-4 rounded-full -ml-3 border border-white" style={{ background: p.secondary }} />{PRESET_LABEL[id]}</button>))}</div>
        <div className="text-sm font-semibold pt-2">Logo & name shown in the corner, on the sign-in screen and on printed papers</div>
        <div className="grid gap-2">{([['theme', 'Theme logo (Digital Target / Vibrant)', 'The logo of the chosen theme everywhere: corner, receipts, invoices, ledgers.'], ['company', 'My company logo', 'The logo and name you upload under Settings → Company. Your own branding in the corner and on papers.']] as const).map(([v, l, d]) => (
          <button key={v} onClick={() => setDraft({ ...draft, brandSource: v })} className={`text-left rounded-lg border px-3 py-2 ${draft.brandSource === v ? 'border-primary ring-2 ring-primary/30' : 'border-line'}`}><div className="text-sm font-semibold">{l}</div><div className="text-xs text-muted">{d}</div></button>))}</div>
        <div className="flex gap-2 pt-2">{(['light', 'dark'] as const).map((m) => <button key={m} onClick={() => setDraft({ ...draft, mode: m })} className={`rounded-lg border px-4 py-1.5 text-sm capitalize ${draft.mode === m ? 'bg-primary text-white border-primary' : 'border-line'}`}>{m}</button>)}
          </div><div className="text-sm font-semibold pt-2">Screen design</div><div className="flex gap-2">{([['vibrant-light', 'Vibrant Light'], ['vibrant-dark', 'Vibrant Dark'], ['simple', 'Simple']] as const).map(([m, l]) => <button key={m} onClick={() => setDraft({ ...draft, dashboardLayout: m })} className={`rounded-lg border px-4 py-1.5 text-sm ${draft.dashboardLayout === m ? 'bg-primary text-white border-primary' : 'border-line'}`}>{l}</button>)}</div>
      </div>
      <div className="space-y-3">{field('primary', 'Primary')}{field('secondary', 'Secondary')}{field('background', 'Background')}{field('sidebar', 'Sidebar')}{field('text', 'Text')}
        <label className="block text-sm">Application name<input value={draft.appName} onChange={(e) => setDraft({ ...draft, appName: e.target.value })} className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2" /></label>
        <div className="flex items-center gap-3 pt-1"><button onClick={save} className="rounded-lg bg-primary text-white px-5 py-2 text-sm font-semibold">Save theme</button><span className="text-sm text-muted">{msg}</span></div></div>
    </div></Panel></>);
}

function ModeTab() {
  const { mode } = useUiMode(); const { can } = useAuth(); const { act, busy } = useAct();
  const set = async (m: 'simple' | 'featured') => { if (m === mode) return; const r = await act('settings:saveMode', { mode: m }, m === 'simple' ? 'Complimentary Mode is on' : 'Featured Mode is on'); if (r !== undefined) window.dispatchEvent(new Event('dt-prefs-changed')); };
  const card = (m: 'simple' | 'featured', title: string, tag: string, lines: string[]) => <button disabled={busy || !can('settings.manage')} onClick={() => void set(m)} className={`card p-5 text-left flex-1 min-w-[280px] border-2 transition ${mode === m ? 'border-violet-600 bg-violet-50' : 'border-transparent hover:border-violet-300'}`}>
    <div className="flex items-center justify-between mb-1"><div className="font-bold text-lg">{title}</div>{mode === m ? <span className="text-xs font-bold text-white bg-violet-600 rounded-full px-3 py-1">ACTIVE</span> : <span className="text-xs text-muted">{tag}</span>}</div>
    <ul className="text-sm list-disc pl-5 space-y-1 mt-2">{lines.map((l) => <li key={l}>{l}</li>)}</ul></button>;
  return <div className="max-w-4xl space-y-4"><p className="text-sm text-muted">Choose how much of the software you want to see. You can switch at any time — nothing is deleted or changed, and all your data and documents stay exactly as they are. Only the menus and extra options shown on screen change.</p>
    <div className="flex flex-wrap gap-4">
      {card('simple', 'Complimentary Mode', 'Default · simple', ['Only the everyday screens: Dashboard, Purchases, Raw Materials, Products, Production, Sales, POS, Customers, Suppliers, Expenses, Accounts (cash, bank, vouchers), Reports, Support.', 'Short forms without batch, wastage and cost-breakdown fields.', 'Settings: Appearance, Company, Printing, Terms, Users, Backup, Guide, About.', 'Best for daily work.'])}
      {card('featured', 'Featured Mode', 'Advanced · full control', ['Everything in Complimentary Mode, plus Warehouses, Sales Returns, Warranty & Replacements and WhatsApp.', 'Full accounting: General ledger, Day book, Trial balance, Journal entries, balance sheet and more reports.', 'Batch / expiry on invoices, material wastage and cost fields in Production, Closing, Data accuracy, Audit log and Data & Reset.', 'For users who need more control.'])}</div>
    {!can('settings.manage') && <p className="text-sm text-amber-700">Only a user who can manage settings can change the mode.</p>}</div>;
}
export default function Settings() {
  const { can } = useAuth(); const { simple } = useUiMode(); const [tab, setTab] = useState('mode');
  const tabs: [string, string, boolean][] = [['mode', 'Software mode', true], ['appearance', 'Appearance', can('settings.manage')], ['company', 'Company', can('settings.manage')], ['printing', 'Printing', true], ['terms', 'Terms & Conditions', can('settings.manage')], ['users', 'Users & Roles', can('users.manage')], ['backup', 'Backup & Restore', can('backup.manage')], ['closing', 'Closing', can('reports.view')], ['data', 'Data & Reset', can('users.manage')], ['health', 'Data accuracy', can('reports.view')], ['audit', 'Audit log', can('audit.view')], ['guide', 'User Guide & Support', true], ['about', 'About', true]];
  const vis = tabs.filter((t) => t[2] && !(simple && ADVANCED_SETTINGS_TABS.includes(t[0]))); const cur = vis.some((t) => t[0] === tab) ? tab : 'about';
  return (<><PageTitle title="Settings" sub={simple ? 'Company details, appearance, users and backups.' : 'Company details, appearance, users, backups and the audit trail.'} />
    <Tabs value={cur} onChange={setTab} tabs={vis.map(([k, l]) => [k, l])} />
    {cur === 'mode' && <ModeTab />}{cur === 'appearance' && <Appearance />}{cur === 'company' && <CompanyTab />}{cur === 'printing' && <PrintTab />}{cur === 'terms' && <TermsTab />}{cur === 'users' && <UsersTab />}{cur === 'backup' && <BackupTab />}{cur === 'health' && <HealthTab />}{cur === 'audit' && <AuditTab />}{cur === 'closing' && <ClosingTab />}{cur === 'data' && <ResetTab />}{cur === 'guide' && <GuideTab />}{cur === 'about' && <AboutTab />}</>);
}
export { Settings2 };
