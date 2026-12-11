import { useEffect, useState } from 'react';
import { Database, FolderOpen, RotateCcw, ShieldCheck, Trash2, MapPin, FileJson, CalendarClock } from 'lucide-react';
import { DeleteRecord, Btn, Field, Inp, Sel, Modal, ReasonDialog, Table, SearchInput, DateRange, Chip, useQuery, useAct, useDebounced, useToast, iso, statusChip } from '@/components/kit';
import { call } from '@/lib/api';
import { longDate } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { companyChanged } from '@/lib/company';

export function CompanyTab() {
  const q = useQuery<any>('settings:get'); const { act, busy } = useAct(); const [f, setF] = useState<any>(null);
  useEffect(() => { if (q.data) setF({ name: q.data.name ?? '', tagline: q.data.tagline ?? '', address: q.data.address ?? '', phone: q.data.phone ?? '', email: q.data.email ?? '', ntn: q.data.ntn ?? '', logo: q.data.logo ?? '', reminderDays: q.data.reminderDays ?? 7, footerLang: q.data.footerLang ?? 'both', showWarranty: q.data.showWarranty !== false }); }, [q.data]);
  if (!f) return null; const u = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const pick = (file?: File) => {   // read as a data: URL (the app's security policy blocks blob: images), resized so the stored logo stays small (max 360px, PNG keeps transparency)
    if (!file) return; if (file.size > 15 * 1024 * 1024) return alert('This picture is too large. Choose one under 15 MB.');
    const fr = new FileReader();
    fr.onerror = () => alert('Could not read this file. Use PNG, JPG or WEBP.');
    fr.onload = () => { const img = new Image();
      img.onload = () => { const k = Math.min(1, 360 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k)); cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height); setF((x: any) => ({ ...x, logo: cv.toDataURL('image/png') })); };
      img.onerror = () => alert('Could not read this image. Use PNG, JPG or WEBP.'); img.src = String(fr.result); };
    fr.readAsDataURL(file);
  };
  return <div className="card p-6 max-w-3xl"><div className="grid grid-cols-2 gap-4">
    <Field label="Company logo (used when My company logo is chosen in Appearance)" className="col-span-2"><div className="flex items-center gap-4"><div className="h-20 w-40 rounded-lg border border-dashed grid place-items-center overflow-hidden bg-white">{f.logo ? <img src={f.logo} alt="Company logo" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-muted">No logo</span>}</div>
      <label className="btn cursor-pointer">Upload logo<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} /></label>{f.logo && <Btn onClick={() => setF({ ...f, logo: '' })}>Remove</Btn>}</div></Field>
    <Field label="Company name" className="col-span-2"><Inp value={f.name} onChange={u('name')} /></Field><Field label="Tagline"><Inp value={f.tagline} onChange={u('tagline')} /></Field><Field label="Phone"><Inp value={f.phone} onChange={u('phone')} /></Field>
    <Field label="Address" className="col-span-2"><Inp value={f.address} onChange={u('address')} /></Field><Field label="Email"><Inp value={f.email} onChange={u('email')} /></Field><Field label="NTN / tax number"><Inp value={f.ntn} onChange={u('ntn')} /></Field>
    <Field label="Terms printed on invoices"><Sel value={f.footerLang} onChange={u('footerLang')}><option value="both">English and Urdu</option><option value="en">English only</option><option value="ur">Urdu only</option></Sel></Field>
    <Field label="Backup reminder every (days)"><Inp type="number" min={1} max={90} value={f.reminderDays} onChange={(e) => setF({ ...f, reminderDays: Number(e.target.value) })} /></Field></div>
    <label className="flex items-start gap-2 mt-4 text-sm cursor-pointer"><input type="checkbox" className="mt-1" checked={f.showWarranty} onChange={(e) => setF({ ...f, showWarranty: e.target.checked })} /><span><b>Show warranty on invoices</b><br /><span className="text-muted">Batch and warranty-expiry columns on sales invoices, and the Warranty &amp; Replacements menu. Turn off if you do not give warranty.</span></span></label>
    <Btn kind="primary" className="mt-5" disabled={busy || !f.name.trim()} onClick={async () => { const r = await act('settings:saveCompany', f, 'Company details saved'); if (r !== undefined) { window.dispatchEvent(new Event('dt-prefs-changed')); companyChanged(); } }}>Save</Btn></div>;
}

export function TermsTab() {
  const q = useQuery<any>('settings:get'); const { act, busy } = useAct(); const [en, setEn] = useState<string | null>(null), [ur, setUr] = useState<string | null>(null);
  const e = en ?? q.data?.termsEn ?? '', u = ur ?? q.data?.termsUr ?? '';
  return <div className="max-w-4xl"><p className="text-sm text-muted mb-4">These terms are printed on every sales invoice. An invoice keeps the exact wording it was created with, so editing here never changes old invoices.</p>
    <div className="grid grid-cols-2 gap-5"><Field label="English terms"><textarea className="inp" rows={14} value={e} onChange={(x) => setEn(x.target.value)} /></Field>
      <Field label="Urdu terms (اردو)" hint="Type or paste the approved Urdu wording. It is never translated automatically."><textarea className="inp" rows={14} dir="rtl" lang="ur" style={{ fontFamily: '"Noto Nastaliq Urdu","Jameel Noori Nastaleeq","Segoe UI",serif', lineHeight: 2 }} value={u} onChange={(x) => setUr(x.target.value)} placeholder="اردو شرائط و ضوابط یہاں درج کریں" /></Field></div>
    <Btn kind="primary" className="mt-4" disabled={busy} onClick={async () => { await act('settings:saveTerms', { termsEn: e, termsUr: u }, 'Terms saved'); q.reload(); }}>Save terms</Btn></div>;
}

export function UsersTab() {
  const q = useQuery<{ users: any[]; roles: any[]; permissions: { key: string; description: string }[] }>('users:list'); const [u, setU] = useState<any>(null), [role, setRole] = useState<any>(null);
  return <div className="space-y-6">
    <div><div className="flex items-center mb-2"><div className="font-bold flex-1">Users</div><Btn kind="primary" onClick={() => setU({})}>New user</Btn></div>
      <Table rows={q.data?.users ?? []} cols={[{ h: 'Username', r: (r) => <b>{r.username}</b> }, { h: 'Full name', k: 'full_name' }, { h: 'Role', k: 'role' }, { h: 'Last sign-in', r: (r) => r.last_login_at ?? 'Never' }, { h: 'Status', r: (r) => statusChip(r.is_active ? 'ACTIVE' : 'INACTIVE') }, { h: '', r: (r) => <Btn sm onClick={() => setU(r)}>Edit</Btn> }]} /></div>
    <div><div className="flex items-center mb-2"><div className="font-bold flex-1">Roles</div><Btn onClick={() => setRole({})}>New role</Btn></div>
      <Table rows={q.data?.roles ?? []} cols={[{ h: 'Role', r: (r) => <b>{r.name}</b> }, { h: 'Users', k: 'users' }, { h: '', r: (r) => (r.id === 1 ? <Chip tone="gray">All permissions</Chip> : <Btn sm onClick={() => setRole(r)}>Permissions</Btn>) }]} /></div>
    {u && q.data && <UserForm init={u} roles={q.data.roles} onClose={() => setU(null)} onSaved={() => { setU(null); q.reload(); }} />}
    {role && q.data && <RoleForm init={role} perms={q.data.permissions} onClose={() => setRole(null)} onSaved={() => { setRole(null); q.reload(); }} />}</div>;
}
function UserForm({ init, roles, onClose, onSaved }: { init: any; roles: any[]; onClose: () => void; onSaved: () => void }) {
  const { act, busy } = useAct(); const [f, setF] = useState({ username: init.username ?? '', fullName: init.full_name ?? '', roleId: init.role_id ?? roles[roles.length - 1]?.id, password: '', active: init.is_active !== 0 });
  return <Modal title={init.id ? `Edit ${init.username}` : 'New user'} onClose={onClose} footer={<>{init.id && <DeleteRecord channel="users:delete" id={init.id} what="user" onDone={onSaved} />}<div className="flex-1" /><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !f.fullName.trim() || (!init.id && (!f.username.trim() || f.password.length < 8))} onClick={async () => { const r = await act('users:save', { id: init.id, username: f.username, fullName: f.fullName, roleId: Number(f.roleId), password: f.password || undefined, isActive: f.active }, 'User saved'); if (r !== undefined) onSaved(); }}>Save</Btn></>}>
    <div className="grid grid-cols-2 gap-4"><Field label="Username"><Inp disabled={!!init.id} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field><Field label="Full name"><Inp value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
      <Field label="Role"><Sel value={f.roleId} onChange={(e) => setF({ ...f, roleId: Number(e.target.value) })}>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Sel></Field>
      <Field label={init.id ? 'New password (leave blank to keep)' : 'Password'} hint="At least 8 characters."><Inp type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
      {init.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Can sign in</label>}</div></Modal>;
}
function RoleForm({ init, perms, onClose, onSaved }: { init: any; perms: { key: string; description: string }[]; onClose: () => void; onSaved: () => void }) {
  const cur = useQuery<string[]>('users:rolePermissions', { roleId: init.id }, !!init.id); const { act, busy } = useAct(); const [name, setName] = useState(init.name ?? ''); const [sel, setSel] = useState<Set<string> | null>(null);
  const S = sel ?? new Set(cur.data ?? []); const toggle = (k: string) => { const n = new Set(S); n.has(k) ? n.delete(k) : n.add(k); setSel(n); };
  return <Modal wide title={init.id ? `Role – ${init.name}` : 'New role'} onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !name.trim()} onClick={async () => { const r = await act('users:saveRole', { id: init.id, name, permissions: [...S] }, 'Role saved'); if (r !== undefined) onSaved(); }}>Save</Btn></>}>
    <Field label="Role name" className="mb-4 max-w-sm"><Inp value={name} onChange={(e) => setName(e.target.value)} /></Field>
    <div className="grid grid-cols-2 gap-x-6 gap-y-1">{perms.map((p) => <label key={p.key} className="flex items-center gap-2 text-sm py-1"><input type="checkbox" checked={S.has(p.key)} onChange={() => toggle(p.key)} />{p.description}</label>)}</div></Modal>;
}

export function BackupTab() {
  const st = useQuery<{ lastBackupAt: string | null; daysSince: number | null; reminderDays: number; due: boolean }>('backup:status'); const toast = useToast(); const [folder, setFolder] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const run = async (ch: string, p?: unknown) => { setBusy(true); try { const r = await call<any>(ch, p); if (r?.file) toast(`Backup saved: ${r.file}`); else if (r?.canceled) return; st.reload(); return r; } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); } };
  const d = st.data;
  return <div className="max-w-3xl space-y-5">
    <div className={`card p-5 flex items-center gap-4 ${d?.due ? 'border-amber-400' : ''}`}><Database size={30} className={d?.due ? 'text-amber-500' : 'text-emerald-600'} /><div className="flex-1"><div className="font-bold">{d?.lastBackupAt ? `Last backup: ${longDate(d.lastBackupAt.slice(0, 10))} (${d.daysSince} day${d.daysSince === 1 ? '' : 's'} ago)` : 'No backup has been taken yet'}</div><div className="text-sm text-muted">{d?.due ? 'A backup is due now. Take one before you close the day.' : `Next reminder after ${d?.reminderDays} days.`}</div></div></div>
    <div className="card p-5"><div className="font-bold mb-1">Back up</div><p className="text-sm text-muted mb-3">Saves a complete copy of all your data. Choose your USB drive to keep a copy away from this computer.</p>
      <div className="flex flex-wrap gap-2"><Btn kind="primary" disabled={busy} onClick={() => void run('backup:create')}><Database size={16} />Back up now…</Btn><Btn disabled={busy} onClick={async () => { const f = await call<string | null>('backup:chooseFolder'); if (f) setFolder(f); }}><FolderOpen size={16} />Choose USB / folder</Btn>{folder && <Btn disabled={busy} onClick={() => void run('backup:create', { toFolder: folder })}>Back up to {folder}</Btn>}</div></div>
    <BackupHealthCard />
    <AutoBackupCard />
    <div className="card p-5"><div className="font-bold mb-1">JSON backup (readable file)</div><p className="text-sm text-muted mb-3">The same data as plain JSON text. Useful to keep, move to another computer, or inspect. It contains users and settings, so keep it safe.</p>
      <div className="flex flex-wrap gap-2"><Btn disabled={busy} onClick={() => void run('backup:exportJson')}><FileJson size={16} />Export JSON…</Btn><Btn kind="danger" disabled={busy} onClick={() => void run('backup:importJson')}><RotateCcw size={16} />Restore from JSON…</Btn></div></div>
    <div className="card p-5"><div className="font-bold mb-1">Restore</div><p className="text-sm text-muted mb-3">Replaces all current data with a backup file. The file is checked first, a safety copy of today’s data is saved, and the software restarts.</p><Btn kind="danger" disabled={busy} onClick={() => void run('backup:restore')}><RotateCcw size={16} />Restore from backup…</Btn></div></div>
}

function BackupHealthCard() {
  const q = useQuery<{ enabled: boolean; lastVerifiedAt: string | null; lastAuditFailed: number | null; lastAuditProblems: string[]; unsavedChanges: boolean; lastError: string | null; log: { at: string; reason: string; verified: boolean; auditFailed: number; bytes?: number; error?: string }[] }>('backup:health'); const d = q.data;
  if (!d) return null;
  const bad = !!d.lastError || !d.lastVerifiedAt, warn = d.unsavedChanges || (d.lastAuditFailed ?? 0) > 0;
  const why: Record<string, string> = { daily: 'daily', changes: 'data changed', manual: 'Back up now' };
  return <div className={`card p-5 ${bad ? 'border-red-400' : warn ? 'border-amber-400' : ''}`}><div className="flex items-center gap-2 font-bold mb-1"><Database size={18} className={bad ? 'text-red-500' : warn ? 'text-amber-500' : 'text-emerald-600'} />Backup health (watched automatically)</div>
    <p className="text-sm mb-2">{bad ? (d.lastError ? `The last backup FAILED: ${d.lastError}` : 'No verified backup yet — it is created automatically shortly after the software opens.') : d.unsavedChanges ? 'Some changes are not backed up yet. The next automatic backup will include them (checked every 10 minutes).' : 'All your data is backed up and the copy was verified.'}</p>
    <div className="text-sm text-muted mb-2">{d.lastVerifiedAt ? `Last verified backup: ${new Date(d.lastVerifiedAt).toLocaleString()} · data check at that time: ${d.lastAuditFailed ? d.lastAuditFailed + ' item(s) need attention (see Data accuracy)' : 'all checks passed'}` : ''}</div>
    {!!d.lastAuditProblems.length && <ul className="text-sm text-amber-700 list-disc pl-5 mb-2">{d.lastAuditProblems.map((p) => <li key={p}>{p}</li>)}</ul>}
    <p className="text-xs text-muted mb-2">Before each automatic backup the software inspects the data, writes the copy, opens it again to prove it is complete and undamaged, and only then keeps it. A damaged copy never replaces a good one.</p>
    {!!d.log.length && <details><summary className="text-sm cursor-pointer">History ({d.log.length})</summary><table className="tbl mt-2"><thead><tr><th>When</th><th>Why</th><th>Result</th></tr></thead><tbody>{d.log.map((l, i) => <tr key={i}><td>{new Date(l.at).toLocaleString()}</td><td>{why[l.reason] ?? l.reason}</td><td>{l.verified ? <span className="text-emerald-600">verified{l.auditFailed ? ` · ${l.auditFailed} data issue(s)` : ''}</span> : <span className="text-red-600">failed: {l.error}</span>}</td></tr>)}</tbody></table></details>}</div>;
}

function AutoBackupCard() {
  const q = useQuery<{ enabled: boolean; folder: string; keep: number; last: string | null; files: number }>('backup:autoStatus'); const toast = useToast(); const [busy, setBusy] = useState(false);
  const d = q.data;
  const go = async (ch: string, p?: unknown) => { setBusy(true); try { await call<any>(ch, p); q.reload(); if (ch === 'backup:autoNow') toast('Backup saved'); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); } };
  if (!d) return null;
  return <div className="card p-5"><div className="flex items-center gap-2 font-bold mb-1"><CalendarClock size={18} />Automatic daily backup</div>
    <p className="text-sm text-muted mb-3">Once a day the software saves a dated copy by itself (LED-ERP-auto-YYYY-MM-DD.db). Old copies are removed after the limit below. A copy is also taken before any Reset.</p>
    <label className="flex items-center gap-2 text-sm mb-3"><input type="checkbox" checked={d.enabled} disabled={busy} onChange={(e) => void go('backup:autoSet', { enabled: e.target.checked })} />Back up automatically every day</label>
    <div className="text-sm mb-1">Folder: <b className="break-all">{d.folder}</b></div>
    <div className="text-sm text-muted mb-3">{d.last ? `Last automatic backup: ${new Date(d.last).toLocaleString()}` : 'No automatic backup yet'} · {d.files} saved file{d.files === 1 ? '' : 's'} · keeps the newest <Sel className="!inline-block !w-24 mx-1" value={d.keep} disabled={busy} onChange={(e) => void go('backup:autoSet', { keep: Number(e.target.value) })}>{[7, 14, 30, 60, 90, 180, 365].map((n) => <option key={n} value={n}>{n}</option>)}</Sel></div>
    <div className="flex gap-2"><Btn disabled={busy} onClick={() => void go('backup:autoSet', { chooseFolder: true })}><FolderOpen size={16} />Change folder…</Btn><Btn disabled={busy} onClick={() => void go('backup:autoNow')}><Database size={16} />Back up now (into this folder)</Btn></div></div>;
}

export function AuditTab() {
  const [q, setQ] = useState(''), [from, setFrom] = useState(iso(new Date(Date.now() - 7 * 864e5))), [to, setTo] = useState(iso()); const dq = useDebounced(q);
  const l = useQuery<{ id: number; at: string; username: string; action: string; entity?: string; entity_id?: string; details?: string }[]>('audit:list', { from, to, q: dq });
  const { can } = useAuth(); const { act, busy } = useAct(); const [ask, setAsk] = useState(false);
  return <><div className="flex flex-wrap items-center gap-3 mb-4"><SearchInput value={q} onChange={setQ} placeholder="Search user or action" /><DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
    {can('users.manage') && <Btn kind="danger" className="ml-auto" disabled={busy} onClick={() => setAsk(true)}><Trash2 size={16} />Clear audit history</Btn>}</div>
    {ask && <ReasonDialog title="Clear the whole audit history?" confirm="Clear history" danger onClose={() => setAsk(false)} onSubmit={async (reason) => { setAsk(false); const n = await act('audit:clear', { reason }, 'Audit history cleared'); if (n !== undefined) l.reload(); }} />}
    <Table dense rows={l.data ?? []} empty={l.loading ? 'Loading…' : 'No activity.'} cols={[{ h: 'When', k: 'at', w: 160 }, { h: 'User', r: (r) => r.username ?? 'system' }, { h: 'Action', r: (r) => <b>{r.action}</b> }, { h: 'Record', r: (r) => (r.entity ? `${r.entity} #${r.entity_id ?? ''}` : '') }, { h: 'Details', r: (r) => <span className="text-xs text-muted break-all">{r.details ?? ''}</span> }]} /></>;
}

export function AboutTab() {
  const { session, signOut, signIn } = useAuth(); const [pn, setPn] = useState({ pw: '', pin: '' }); const [pw, setPw] = useState({ o: '', n: '' }); const { act, busy } = useAct();
  const loc = useQuery<{ consent: boolean | null; place: { lat: number; lng: number; accuracy?: number } | null; reason: string }>('cloud:status');
  return <div className="max-w-xl space-y-5"><div className="card p-5 flex items-center gap-3"><ShieldCheck className="text-primary" /><div><div className="font-bold">LED Bulb Manufacturing ERP</div><div className="text-sm text-muted">Developed by Digital Target – Software & Technologies · Runs fully offline on this computer.</div></div></div>
    <div className="card p-5"><div className="flex items-center gap-3"><MapPin className="text-primary shrink-0" /><div className="flex-1"><div className="font-bold">Share this computer’s location with Digital Target</div><div className="text-sm text-muted">Only the place of this computer is sent (no business data). Used for support and licensing. The exact place is saved once and stays fixed; it changes only if the computer is moved more than 1 km.</div></div>
      <Btn disabled={busy || loc.loading} onClick={async () => { await act('cloud:setConsent', { allow: !loc.data?.consent }, loc.data?.consent ? 'Location sharing is off' : 'Location sharing is on'); loc.reload(); }}>{loc.data?.consent ? 'Turn off' : 'Turn on'}</Btn></div>
      {loc.data?.consent && <div className="mt-3 flex items-center gap-3 text-sm"><div className="flex-1 text-muted">{loc.data.place?.lat != null ? `Saved exact place: ${loc.data.place.lat.toFixed(5)}, ${loc.data.place.lng.toFixed(5)}${loc.data.place.accuracy ? ` (±${loc.data.place.accuracy} m)` : ''}` : 'No exact place saved yet. Windows Location must be ON (Settings > Privacy & security > Location).'}</div>
        <Btn disabled={busy} onClick={async () => { await act('cloud:locate', {}, 'Exact location saved'); loc.reload(); }}>Update exact location now</Btn></div>}</div>
    <div className="card p-5 flex items-center gap-3"><div className="flex-1"><div className="font-bold">User guide</div><div className="text-sm text-muted">Every screen explained step by step.</div></div><Btn onClick={() => void act('help:open', { lang: 'en' })}>English</Btn><Btn onClick={() => void act('help:open', { lang: 'ur' })} style={{ fontFamily: "'Jameel Noori Nastaleeq','Noto Nastaliq Urdu',serif" }}>اردو</Btn></div>
    <div className="card p-5"><div className="font-bold mb-1">Quick sign-in with a 4-digit PIN</div><p className="text-sm text-muted mb-3">{session?.hasPin ? 'A PIN is set. On this computer you can open the software with just the PIN.' : 'Set a PIN to open the software without typing your username and password every time.'}</p>
      <div className="grid grid-cols-2 gap-3"><Field label="Your password (to confirm)"><Inp type="password" value={pn.pw} onChange={(e) => setPn({ ...pn, pw: e.target.value })} /></Field><Field label="New 4-digit PIN"><Inp inputMode="numeric" maxLength={4} value={pn.pin} onChange={(e) => setPn({ ...pn, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></Field></div>
      <div className="flex gap-2 mt-4"><Btn kind="primary" disabled={busy || !pn.pw || pn.pin.length !== 4} onClick={async () => { const r = await act('auth:setPin', { password: pn.pw, pin: pn.pin }, 'PIN saved'); if (r !== undefined) { setPn({ pw: '', pin: '' }); const s = await call<any>('auth:status'); if (s.session) signIn(s.session); } }}>{session?.hasPin ? 'Change PIN' : 'Set PIN'}</Btn>
        {session?.hasPin && <Btn disabled={busy || !pn.pw} onClick={async () => { const r = await act('auth:setPin', { password: pn.pw }, 'PIN removed'); if (r !== undefined) { setPn({ pw: '', pin: '' }); const s = await call<any>('auth:status'); if (s.session) signIn(s.session); } }}>Remove PIN</Btn>}</div></div>
    <div className="card p-5"><div className="font-bold mb-3">Signed in as {session?.fullName} ({session?.role})</div><div className="grid grid-cols-2 gap-3"><Field label="Current password"><Inp type="password" value={pw.o} onChange={(e) => setPw({ ...pw, o: e.target.value })} /></Field><Field label="New password"><Inp type="password" value={pw.n} onChange={(e) => setPw({ ...pw, n: e.target.value })} /></Field></div>
      <div className="flex gap-2 mt-4"><Btn kind="primary" disabled={busy || !pw.o || pw.n.length < 8} onClick={async () => { const r = await act('auth:changePassword', { oldPassword: pw.o, newPassword: pw.n }, 'Password changed'); if (r !== undefined) setPw({ o: '', n: '' }); }}>Change password</Btn><Btn onClick={() => void signOut()}>Sign out</Btn></div></div></div>;
}

/** Whole-software accuracy audit: every document, the stock ledger and the books checked against each other. */
export function HealthTab() {
  const q = useQuery<{ at: string; failed: number; checks: { id: string; title: string; ok: boolean; fixable: boolean; summary: string; rows: string[] }[] }>('health:run');
  const { act, busy } = useAct(); const { can } = useAuth(); const d = q.data; const fixable = d?.checks.some((c) => !c.ok && c.fixable);
  const fix = async () => { const r = await act<{ stock: number; status: number }>('health:repair', undefined, 'Figures corrected'); if (r) q.reload(); };
  const [adj, setAdj] = useState(false); const invBad = d?.checks.some((c) => c.id === 'inventory-value' && !c.ok) && !d?.checks.some((c) => c.id === 'cost-drift' && !c.ok);
  return <div className="card p-5 max-w-4xl">
    <div className="flex items-center gap-3 mb-3"><ShieldCheck size={22} className={d?.failed ? 'text-red-600' : 'text-emerald-600'} />
      <div className="font-bold text-lg">{!d ? 'Checking…' : d.failed === 0 ? `100% accurate: all ${d.checks.length} checks passed` : `${d.failed} of ${d.checks.length} checks need attention`}</div>
      <div className="flex-1" /><Btn onClick={() => q.reload()} disabled={q.loading}>Run again</Btn>{fixable && can('accounts.post') && <Btn kind="primary" disabled={busy} onClick={fix}>Fix automatically</Btn>}{invBad && can('accounts.post') && <Btn disabled={busy} onClick={() => setAdj(true)}>Post adjusting entry</Btn>}</div>
    <p className="text-sm text-muted mb-4">Compares sales, purchases, production, payments, stock and the accounting books with each other. Stock figures and invoice paid-status can be corrected automatically. Anything else is listed with the document number so it can be fixed by editing or reversing that document.</p>
    <ul className="space-y-2">{d?.checks.map((c) => <li key={c.id} className={`rounded-lg border px-3 py-2 ${c.ok ? 'border-emerald-200 bg-emerald-50/50' : 'border-red-200 bg-red-50/60'}`}>
      <div className="flex gap-2 text-sm"><b className={c.ok ? 'text-emerald-700' : 'text-red-700'}>{c.ok ? '✓' : '⚠'}</b><div><div className="font-semibold">{c.title}{!c.ok && c.fixable && <span className="ml-2 text-xs font-normal text-muted">(can be fixed automatically)</span>}</div><div className="text-muted">{c.summary}</div></div></div>
      {c.rows.length > 0 && <ul className="mt-1 ml-6 text-xs list-disc space-y-0.5">{c.rows.map((r, i) => <li key={i}>{r}</li>)}</ul>}</li>)}</ul>
    {adj && <ReasonDialog title="Post adjusting entry" confirm="Post entry" onClose={() => setAdj(false)} onSubmit={async (reason) => { const r = await act<{ posted: number; total: number }>('health:adjustInventory', { reason }, 'Adjusting entry posted'); setAdj(false); if (r) q.reload(); }} />}
    {d && <p className="text-xs text-muted mt-3">Last checked {new Date(d.at).toLocaleString()}</p>}</div>;
}
