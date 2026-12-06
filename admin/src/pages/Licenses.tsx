import { useMemo, useState } from 'react';
import { LICENSE_PLANS } from '@dt/contracts';
import { Link } from 'react-router-dom';
import { Copy, KeyRound, Plus } from 'lucide-react';
import { useAuth } from '@/auth';
import { useLive } from '@/lib/data';
import { callFn, dateOf } from '@/lib/fn';
import { Empty, Field, Modal, Pill, Title, FunctionsNotice } from '@/components/ui';

interface Lic { id: string; companyId: string; productId: string; plan: string; status: string; maxDevices: number; keyHint: string; expiresAt: number | null; statusReason?: string }
interface Co { id: string; name: string }
const tone = (s: string) => (s === 'active' ? 'green' : s === 'suspended' ? 'orange' : s === 'expired' ? 'grey' : 'red') as 'green';

export default function Licenses() {
  const { role } = useAuth(); const admin = role === 'superAdmin' || role === 'admin'; const billing = admin || role === 'billing';
  const lic = useLive<Lic>('licenses', { order: 'created_at' });
  const cos = useLive<Co>('companies');
  const name = useMemo(() => Object.fromEntries(cos.rows.map((c) => [c.id, c.name])), [cos.rows]);
  const [gen, setGen] = useState({ companyId: '', plan: 'annual', maxDevices: 1, days: '' }); const [open, setOpen] = useState(false);
  const [key, setKey] = useState(''); const [shown, setShown] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const act = async (fn: string, data: Record<string, unknown>) => { setMsg(''); try { await callFn(fn, data); setMsg('Done.'); } catch (e) { setMsg((e as Error).message); } };
  const ask = (t: string) => prompt(t)?.trim() || null;
  const create = async () => {
    setErr(''); if (!gen.companyId) return setErr('Choose a company.'); setBusy(true);
    try { const r = await callFn<{ licenseKey: string }>('generateLicense', { companyId: gen.companyId, productId: 'led-erp', plan: gen.plan, maxDevices: Number(gen.maxDevices), ...(gen.days ? { days: Number(gen.days) } : {}) }); setOpen(false); setShown(false); setKey(r.licenseKey); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (<>
    <FunctionsNotice /><Title title="Licenses" sub="Generate, renew, suspend and revoke. Keys are stored encrypted; admins can show and copy them again with Show key." right={admin && <button className="btn btn-primary" onClick={() => { setErr(''); setOpen(true); }}><Plus size={18} />Generate Licence</button>} />
    {msg && <div className="card p-3 mb-4 text-sm fade-up">{msg}</div>}
    <div className="card overflow-hidden fade-up">{lic.error ? <Empty text={lic.error} /> : lic.rows.length === 0 ? <Empty text="No licences yet." /> : (
      <table className="w-full text-sm"><thead className="bg-soft text-left"><tr><th className="px-5 py-3">Company</th><th>Plan</th><th>Key</th><th>Devices</th><th>Expires</th><th>Status</th><th className="pr-5 text-right">Actions</th></tr></thead><tbody>
        {lic.rows.map((l) => (<tr key={l.id} className="border-t border-line hover:bg-soft/60"><td className="px-5 py-3 font-semibold"><Link to={`/companies/${l.companyId}`} className="text-brand-2 hover:underline">{name[l.companyId] ?? l.companyId}</Link></td><td className="capitalize"><Link to={`/licenses/${l.id}`} className="text-brand-2 hover:underline">{l.plan}</Link></td><td className="font-mono"><Link to={`/licenses/${l.id}`} className="text-brand-2 hover:underline">••••-{l.keyHint} · open</Link></td><td>{l.maxDevices}</td><td>{l.expiresAt ? dateOf(l.expiresAt) : 'Never'}</td>
          <td><Pill tone={tone(l.status)}>{l.status}</Pill>{l.statusReason && <div className="text-xs text-muted">{l.statusReason}</div>}</td>
          <td className="pr-5 text-right whitespace-nowrap space-x-1">
            {billing && l.status !== 'revoked' && <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={() => act('renewLicense', { licenseId: l.id })}>Renew</button>}
            {admin && l.status === 'active' && <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={() => { const r = ask('Reason for suspending? (the customer sees it, e.g. Payment pending)'); if (r) void act('suspendLicense', { licenseId: l.id, reason: r }); }}>Suspend</button>}
            {admin && l.status === 'suspended' && <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={() => act('reactivateLicense', { licenseId: l.id })}>Reactivate</button>}
            {admin && (l.status === 'active' || l.status === 'suspended') && <button className="btn btn-ghost !px-2.5 !py-1.5 !text-red-600" onClick={() => { const r = ask('Revoking is permanent. Reason?'); if (r) void act('revokeLicense', { licenseId: l.id, reason: r }); }}>Revoke</button>}
            {admin && <button className="btn btn-ghost !px-2.5 !py-1.5 !text-red-600" onClick={() => { if (confirm('DELETE this licence permanently?\n\nIts computers are erased too and the software stops working. This cannot be undone.')) void act('deleteLicense', { licenseId: l.id }); }}>Delete</button>}
            {admin && <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={async () => { setMsg(''); try { const r = await callFn<{ licenseKey: string }>('revealLicenseKey', { licenseId: l.id }); setShown(true); setKey(r.licenseKey); } catch (e) { if (/created before/.test((e as Error).message) && confirm('The key of this old licence was never stored, so it cannot be shown.\n\nCreate a NEW key for this licence now? (Company, plan, expiry and computers stay the same; the old key stops working for new activations.)')) { try { const r2 = await callFn<{ licenseKey: string }>('regenerateLicenseKey', { licenseId: l.id }); setShown(true); setKey(r2.licenseKey); } catch (e2) { setMsg((e2 as Error).message); } } else setMsg((e as Error).message); } }}>Show key</button>}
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
      <p className="text-sm text-orange-600 mt-3">{shown ? 'Keep this key private. Every time it is shown is recorded in the Activity Log.' : 'Copy it now. You can also show it again later with the "Show key" button.'}</p>
      <button className="btn btn-primary mt-4" onClick={() => void navigator.clipboard.writeText(key)}><Copy size={16} />Copy</button></div></Modal>}
  </>);
}
