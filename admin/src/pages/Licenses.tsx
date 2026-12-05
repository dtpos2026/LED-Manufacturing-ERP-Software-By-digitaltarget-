import { useMemo, useState } from 'react';
import { collection, orderBy, query } from 'firebase/firestore';
import { COLLECTIONS, LICENSE_PLANS } from '@dt/contracts';
import { Copy, KeyRound, Plus } from 'lucide-react';
import { db } from '@/firebase';
import { useAuth } from '@/auth';
import { useLive } from '@/lib/data';
import { callFn, dateOf } from '@/lib/fn';
import { Empty, Field, Modal, Pill, Title, FunctionsNotice } from '@/components/ui';

interface Lic { id: string; companyId: string; productId: string; plan: string; status: string; maxDevices: number; keyHint: string; expiresAt: number | null; statusReason?: string }
interface Co { id: string; name: string }
const tone = (s: string) => (s === 'active' ? 'green' : s === 'suspended' ? 'orange' : s === 'expired' ? 'grey' : 'red') as 'green';

export default function Licenses() {
  const { role } = useAuth(); const admin = role === 'superAdmin' || role === 'admin'; const billing = admin || role === 'billing';
  const lic = useLive<Lic>(query(collection(db, COLLECTIONS.licenses), orderBy('createdAt', 'desc')));
  const cos = useLive<Co>(query(collection(db, COLLECTIONS.companies)));
  const name = useMemo(() => Object.fromEntries(cos.rows.map((c) => [c.id, c.name])), [cos.rows]);
  const [gen, setGen] = useState({ companyId: '', plan: 'annual', maxDevices: 1, days: '' }); const [open, setOpen] = useState(false);
  const [key, setKey] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const act = async (fn: string, data: Record<string, unknown>) => { setMsg(''); try { await callFn(fn, data); setMsg('Done.'); } catch (e) { setMsg((e as Error).message); } };
  const ask = (t: string) => prompt(t)?.trim() || null;
  const create = async () => {
    setErr(''); if (!gen.companyId) return setErr('Choose a company.'); setBusy(true);
    try { const r = await callFn<{ licenseKey: string }>('generateLicense', { companyId: gen.companyId, productId: 'led-erp', plan: gen.plan, maxDevices: Number(gen.maxDevices), ...(gen.days ? { days: Number(gen.days) } : {}) }); setOpen(false); setKey(r.licenseKey); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (<>
    <FunctionsNotice /><Title title="Licenses" sub="Generate, renew, suspend and revoke. Keys are shown once and stored only as a hash." right={admin && <button className="btn btn-primary" onClick={() => { setErr(''); setOpen(true); }}><Plus size={18} />Generate Licence</button>} />
    {msg && <div className="card p-3 mb-4 text-sm fade-up">{msg}</div>}
    <div className="card overflow-hidden fade-up">{lic.error ? <Empty text={lic.error} /> : lic.rows.length === 0 ? <Empty text="No licences yet." /> : (
      <table className="w-full text-sm"><thead className="bg-soft text-left"><tr><th className="px-5 py-3">Company</th><th>Plan</th><th>Key</th><th>Devices</th><th>Expires</th><th>Status</th><th className="pr-5 text-right">Actions</th></tr></thead><tbody>
        {lic.rows.map((l) => (<tr key={l.id} className="border-t border-line hover:bg-soft/60"><td className="px-5 py-3 font-semibold">{name[l.companyId] ?? l.companyId}</td><td className="capitalize">{l.plan}</td><td className="font-mono">••••-{l.keyHint}</td><td>{l.maxDevices}</td><td>{l.expiresAt ? dateOf(l.expiresAt) : 'Never'}</td>
          <td><Pill tone={tone(l.status)}>{l.status}</Pill>{l.statusReason && <div className="text-xs text-muted">{l.statusReason}</div>}</td>
          <td className="pr-5 text-right whitespace-nowrap space-x-1">
            {billing && l.status !== 'revoked' && <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={() => act('renewLicense', { licenseId: l.id })}>Renew</button>}
            {admin && l.status === 'active' && <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={() => { const r = ask('Reason for suspending?'); if (r) void act('suspendLicense', { licenseId: l.id, reason: r }); }}>Suspend</button>}
            {admin && l.status === 'suspended' && <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={() => act('reactivateLicense', { licenseId: l.id })}>Reactivate</button>}
            {admin && (l.status === 'active' || l.status === 'suspended') && <button className="btn btn-ghost !px-2.5 !py-1.5 !text-red-600" onClick={() => { const r = ask('Revoking is permanent. Reason?'); if (r) void act('revokeLicense', { licenseId: l.id, reason: r }); }}>Revoke</button>}
            {admin && <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={() => { const n = Number(ask('New maximum number of devices?')); if (n >= 1) void act('setMaxDevices', { licenseId: l.id, maxDevices: n }); }}>Devices</button>}
          </td></tr>))}</tbody></table>)}</div>
    {open && <Modal title="Generate Licence" onClose={() => setOpen(false)}><div className="grid grid-cols-2 gap-4">
      <div className="col-span-2"><Field label="Company *"><select className="input" value={gen.companyId} onChange={(e) => setGen({ ...gen, companyId: e.target.value })}><option value="">Select…</option>{cos.rows.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field></div>
      <Field label="Plan"><select className="input" value={gen.plan} onChange={(e) => setGen({ ...gen, plan: e.target.value })}>{LICENSE_PLANS.map((p) => <option key={p}>{p}</option>)}</select></Field>
      <Field label="Max devices"><input className="input" type="number" min={1} value={gen.maxDevices} onChange={(e) => setGen({ ...gen, maxDevices: Number(e.target.value) })} /></Field>
      <div className="col-span-2"><Field label="Custom days (optional)" hint="Leave empty to use the plan default."><input className="input" type="number" min={1} value={gen.days} onChange={(e) => setGen({ ...gen, days: e.target.value })} /></Field></div>
      {err && <div role="alert" className="col-span-2 text-sm text-red-600 bg-red-500/10 rounded-lg px-3 py-2">{err}</div>}
      <div className="col-span-2 flex justify-end gap-3"><button className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={create}>{busy ? 'Generating…' : 'Generate'}</button></div></div></Modal>}
    {key && <Modal title="Licence key" onClose={() => setKey('')}><div className="text-center"><KeyRound className="mx-auto text-brand-2" size={36} /><div className="mt-3 text-2xl font-mono font-bold tracking-wider select-all" data-testid="license-key">{key}</div>
      <p className="text-sm text-orange-600 mt-3">Copy it now. For security it is stored only as a hash and can never be shown again.</p>
      <button className="btn btn-primary mt-4" onClick={() => void navigator.clipboard.writeText(key)}><Copy size={16} />Copy</button></div></Modal>}
  </>);
}
