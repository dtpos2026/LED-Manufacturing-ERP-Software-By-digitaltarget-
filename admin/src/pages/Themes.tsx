import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_THEME, THEME_PRESETS, ThemeConfigSchema, type ThemeConfig, type ThemeDoc } from '@dt/contracts';
import { CheckCircle2, Copy, ImageUp, RefreshCw, RotateCcw, Save } from 'lucide-react';
import { supabase } from '@/supabase';
import { can, useAuth } from '@/auth';
import { useLive } from '@/lib/data';
import { logActivity } from '@/lib/log';
import ThemePreview from '@/components/ThemePreview';
import { Empty, Field, Panel, Title } from '@/components/ui';

interface Company { id: string; name: string; archived: boolean }
export const PRESET_LABELS: Record<string, string> = { 'dt-purple': 'Digital Target Purple', 'vibrant-red': 'Vibrant Red & Black', 'vibrant-orange-dark': 'Vibrant Orange (Dark)', 'vibrant-orange': 'Vibrant Orange (Simple)', 'corporate-blue': 'Corporate Blue', 'emerald-green': 'Emerald Green', 'modern-dark': 'Modern Dark', custom: 'Custom Theme' };
const LAYOUTS = [['vibrant-light', 'Vibrant Light'], ['vibrant-dark', 'Vibrant Dark'], ['simple', 'Simple']] as const;
const COLORS = [['primary', 'Primary'], ['secondary', 'Secondary'], ['background', 'Background'], ['sidebar', 'Sidebar'], ['text', 'Text']] as const;

export async function publishTheme(companyId: string, config: ThemeConfig, currentVersion: number, companyName = '') {
  const parsed = ThemeConfigSchema.parse(config);
  const next = currentVersion + 1;
  const { error } = await supabase.from('themes').upsert({ company_id: companyId, version: next, config: parsed }); if (error) throw error;
  await logActivity('theme.updated', { preset: parsed.presetId, layout: parsed.dashboardLayout, version: next, company: companyName }, companyId);
  return next;
}

export default function Themes() {
  const { role } = useAuth();
  const editable = can.manageThemes(role);
  const { rows: companies } = useLive<Company>('companies', { order: 'created_at' });
  const active = useMemo(() => companies.filter((c) => !c.archived), [companies]);
  const [companyId, setCompanyId] = useState('');
  const [saved, setSaved] = useState<ThemeDoc | null | undefined>(undefined);   // undefined = loading
  const [draft, setDraft] = useState<ThemeConfig>(DEFAULT_THEME);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!companyId && active[0]) setCompanyId(active[0].id); }, [active, companyId]);
  useEffect(() => {
    if (!companyId) return; setSaved(undefined); setMsg(null);
    const load = async () => { const { data, error } = await supabase.from('themes').select('version,config').eq('company_id', companyId).maybeSingle(); if (error) return setMsg({ ok: false, text: error.message }); const d = data ? ({ companyId, version: data.version, config: data.config } as unknown as ThemeDoc) : null; setSaved(d); setDraft(d ? ThemeConfigSchema.parse(d.config) : { ...DEFAULT_THEME, appName: active.find((c) => c.id === companyId)?.name ?? DEFAULT_THEME.appName }); };
    void load(); const ch = supabase.channel(`theme-${companyId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'themes', filter: `company_id=eq.${companyId}` }, () => void load()).subscribe();
    return () => { void supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId]);

  const dirty = saved !== undefined && JSON.stringify(draft) !== JSON.stringify(saved ? saved.config : null);
  const patch = (p: Partial<ThemeConfig>) => setDraft((d) => ({ ...d, presetId: 'custom', ...p }));
  const pick = (id: keyof typeof THEME_PRESETS) => setDraft({ ...THEME_PRESETS[id], brandSource: draft.brandSource, appName: draft.appName, logoUrl: draft.logoUrl, brandName: THEME_PRESETS[id].brandName === 'DIGITAL TARGET' ? draft.brandName : THEME_PRESETS[id].brandName });
  const company = companies.find((c) => c.id === companyId);

  const save = async () => {
    setBusy(true); setMsg(null);
    try { const v = await publishTheme(companyId, draft, saved?.version ?? 0, company?.name); setMsg({ ok: true, text: `Theme published (version ${v}). The company's Windows app will update live.` }); }
    catch (e) { const m = (e as Error).message; setMsg({ ok: false, text: m.includes('row-level') ? 'Not saved: you lack permission, or this theme was changed by someone else. Reload and try again.' : m }); }
    finally { setBusy(false); }
  };
  const upload = (f?: File) => {
    if (!f) return; if (!/^image\/(png|jpeg|svg\+xml|webp)$/.test(f.type)) return setMsg({ ok: false, text: 'Logo must be PNG, JPG, SVG or WebP.' });
    if (f.size > 200_000) return setMsg({ ok: false, text: 'Logo must be under 200 KB.' });
    const r = new FileReader(); r.onload = () => patch({ logoUrl: String(r.result) }); r.readAsDataURL(f);
  };
  const dup = (id: string) => { if (!id) return; void supabase.from('themes').select('config').eq('company_id', id).maybeSingle().then(({ data }) => { if (data) setDraft({ ...ThemeConfigSchema.parse(data.config), presetId: 'custom' }); }); };

  if (active.length === 0) return (<><Title title="Themes & Branding" sub="Independent branding for every company." /><div className="card"><Empty text="Create a company first (Companies > Add Company), then design its theme here." /></div></>);
  return (<>
    <Title title="Themes & Branding" sub="Changes sync live to the selected company's Windows software. Other companies are never affected." />
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(380px,.9fr)] gap-6">
      <div className="space-y-5">
        <Panel title="Company" right={saved && <span className="text-xs text-muted">Published version <b>v{saved.version}</b></span>}>
          <div className="flex gap-3"><select className="input" value={companyId} onChange={(e) => setCompanyId(e.target.value)}>{active.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            {editable && <select className="input !w-56" defaultValue="" onChange={(e) => { dup(e.target.value); e.target.value = ''; }}><option value="">Duplicate theme from…</option>{active.filter((c) => c.id !== companyId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</div>
        </Panel>
        <Panel title="Theme preset"><div className="grid grid-cols-2 gap-3">{(Object.keys(THEME_PRESETS) as (keyof typeof THEME_PRESETS)[]).map((id) => { const p = THEME_PRESETS[id]; return (
          <button key={id} disabled={!editable} onClick={() => pick(id)} className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition ${draft.presetId === id ? 'border-brand ring-2 ring-brand/30' : 'border-line hover:bg-soft'}`}>
            <span className="flex -space-x-2"><span className="h-6 w-6 rounded-full border-2 border-surface" style={{ background: p.primary }} /><span className="h-6 w-6 rounded-full border-2 border-surface" style={{ background: p.sidebar }} /></span>{PRESET_LABELS[id]}</button>); })}
          <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${draft.presetId === 'custom' ? 'border-brand ring-2 ring-brand/30' : 'border-line'}`}><span className="h-6 w-6 rounded-full" style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }} />Custom Theme</div></div></Panel>
        <Panel title="Screen design & mode">
          <div className="flex flex-wrap gap-2 mb-3">{LAYOUTS.map(([v, l]) => <button key={v} disabled={!editable} onClick={() => setDraft({ ...draft, dashboardLayout: v })} className={`btn ${draft.dashboardLayout === v ? 'btn-primary' : 'btn-ghost'}`}>{l}</button>)}</div>
          <div className="flex gap-2">{(['light', 'dark'] as const).map((m) => <button key={m} disabled={!editable} onClick={() => patch({ mode: m })} className={`btn capitalize ${draft.mode === m ? 'btn-primary' : 'btn-ghost'}`}>{m} mode</button>)}</div></Panel>
        <Panel title="Colours (HEX)"><div className="grid grid-cols-2 gap-x-6 gap-y-3">{COLORS.map(([k, l]) => (<Field key={k} label={l}><div className="flex gap-2"><input type="color" disabled={!editable} value={draft[k]} onChange={(e) => patch({ [k]: e.target.value.toUpperCase() })} className="h-10 w-12 rounded-lg border border-line bg-transparent p-1" />
          <input className="input font-mono" disabled={!editable} value={draft[k]} maxLength={7} onChange={(e) => patch({ [k]: e.target.value })} aria-invalid={!/^#[0-9a-fA-F]{6}$/.test(draft[k])} /></div></Field>))}</div></Panel>
        <Panel title="Branding text & logo"><div className="grid grid-cols-2 gap-4">
          <Field label="Application name"><input className="input" disabled={!editable} value={draft.appName} onChange={(e) => patch({ appName: e.target.value })} /></Field>
          <Field label="Brand name (wordmark)"><input className="input" disabled={!editable} value={draft.brandName} onChange={(e) => patch({ brandName: e.target.value })} /></Field>
          <Field label="Brand tagline"><input className="input" disabled={!editable} value={draft.brandTagline} onChange={(e) => patch({ brandTagline: e.target.value })} /></Field>
          <Field label="Logo & name shown in the software and on printed papers"><select className="input" disabled={!editable} value={draft.brandSource} onChange={(e) => patch({ brandSource: e.target.value as 'theme' | 'company' })}><option value="theme">Theme logo (VIBRANT / Digital Target)</option><option value="company">Customer's own company logo and name</option></select></Field>
          <Field label="Header slogan"><input className="input" disabled={!editable} value={draft.headerSlogan} onChange={(e) => patch({ headerSlogan: e.target.value })} /></Field>
          <Field label="Footer branding"><input className="input" disabled={!editable} value={draft.footerText} onChange={(e) => patch({ footerText: e.target.value })} /></Field>
          <Field label="Login screen title"><input className="input" disabled={!editable} value={draft.loginTitle} onChange={(e) => patch({ loginTitle: e.target.value })} /></Field>
          <div className="col-span-2"><Field label="Login screen subtitle"><input className="input" disabled={!editable} value={draft.loginSubtitle} onChange={(e) => patch({ loginSubtitle: e.target.value })} /></Field></div>
          <div className="col-span-2 flex items-center gap-4"><div className="h-16 w-28 rounded-lg border border-line grid place-items-center bg-soft overflow-hidden">{draft.logoUrl ? <img src={draft.logoUrl} alt="logo" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-muted">No logo</span>}</div>
            {editable && <><label className="btn btn-ghost cursor-pointer"><ImageUp size={17} />Upload logo<input type="file" hidden accept="image/png,image/jpeg,image/svg+xml,image/webp" onChange={(e) => upload(e.target.files?.[0])} /></label>{draft.logoUrl && <button className="btn btn-ghost" onClick={() => setDraft({ ...draft, logoUrl: null })}>Remove</button>}<span className="text-xs text-muted">PNG / JPG / SVG / WebP, max 200 KB</span></>}</div>
        </div></Panel>
      </div>
      <div className="space-y-5 sticky top-0 self-start">
        <Panel title="Live preview"><ThemePreview t={draft} /><div className="mt-3 flex items-center justify-between text-xs text-muted"><span>{LAYOUTS.find(([v]) => v === draft.dashboardLayout)?.[1]} · {draft.mode} · {PRESET_LABELS[draft.presetId]}</span>
          <span className="flex items-center gap-1.5">{saved === undefined ? 'Loading…' : dirty ? <><RefreshCw size={13} />Unpublished changes</> : <><CheckCircle2 size={14} className="text-emerald-500" />Theme sync: Ready</>}</span></div></Panel>
        {editable ? <div className="card p-5 fade-up"><div className="flex flex-wrap gap-3">
          <button className="btn btn-primary" onClick={save} disabled={busy || !dirty}><Save size={17} />{busy ? 'Publishing…' : 'Save & Apply Theme'}</button>
          <button className="btn btn-ghost" disabled={busy} onClick={() => setDraft(saved ? ThemeConfigSchema.parse(saved.config) : DEFAULT_THEME)}><RotateCcw size={17} />Discard changes</button>
          <button className="btn btn-ghost" disabled={busy} onClick={() => setDraft({ ...(draft.presetId !== 'custom' ? THEME_PRESETS[draft.presetId] : DEFAULT_THEME), appName: draft.appName })}><Copy size={17} />Reset to preset</button></div>
          {msg && <div role="status" className={`mt-4 text-sm rounded-lg px-3 py-2 ${msg.ok ? 'text-emerald-700 bg-emerald-500/10' : 'text-red-600 bg-red-500/10'}`}>{msg.text}</div>}</div>
          : <div className="card p-5 text-sm text-muted">Only Super Admins can change company themes. You have read-only access.</div>}
      </div>
    </div>
  </>);
}
