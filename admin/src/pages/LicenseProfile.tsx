import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Copy, KeyRound } from 'lucide-react';
import { useAuth } from '@/auth';
import { useLive, tsMs, ago, isOnline } from '@/lib/data';
import { callFn, dateOf } from '@/lib/fn';
import { Copyable, Empty, Panel, Pill } from '@/components/ui';
import { approveReset } from '@/components/ResetPassword';

const when = (ms: number) => (ms ? new Date(ms).toLocaleString('en-GB') : '-');
const tone = (s: string) => (s === 'active' ? 'green' : s === 'suspended' ? 'orange' : s === 'expired' ? 'grey' : 'red') as 'green';

export default function LicenseProfile() {
  const { id = '' } = useParams(); const { role } = useAuth(); const admin = role === 'superAdmin' || role === 'admin';
  const lics = useLive<any>('licenses'); const l = lics.rows.find((x: any) => x.id === id);
  const cos = useLive<any>('companies'); const co = l ? cos.rows.find((c: any) => c.id === l.companyId) : undefined;
  const dev = useLive<any>('devices', { eq: ['license_id', id], order: 'last_seen' });
  const act = useLive<any>('activity_logs', { eq: ['entity_id', id], order: 'created_at', limit: 25, enabled: admin });
  const [key, setKey] = useState(''); const [msg, setMsg] = useState(''); const [typed, setTyped] = useState(''); const [needKey, setNeedKey] = useState(false);
  const load = () => callFn<{ licenseKey: string }>('revealLicenseKey', { licenseId: id, silent: true }).then((r) => { setKey(r.licenseKey); setNeedKey(false); }).catch((e: Error) => { setMsg(e.message); setNeedKey(/created before/.test(e.message)); });
  useEffect(() => { setKey(''); setMsg(''); if (admin && id) void load(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, admin]);
  const attach = async () => { setMsg(''); try { await callFn('attachLicenseKey', { licenseId: id, licenseKey: typed }); setTyped(''); await load(); setMsg('Key saved. It will always be shown here now.'); } catch (e) { setMsg((e as Error).message); } };
  const act1 = async (fn: string, data: Record<string, unknown>) => { setMsg(''); try { await callFn(fn, { licenseId: id, ...data }); setMsg('Done.'); } catch (e) { setMsg((e as Error).message); } };
  const nav = useNavigate();
  const regen = async () => { if (!confirm('Create a NEW key for this licence?\n\nThe old key was never stored so it cannot be shown. The licence (company, plan, expiry, computers) stays the same; only the key changes, and the old key will no longer activate new computers. Computers already running keep working.')) return; setMsg(''); try { const r = await callFn<{ licenseKey: string }>('regenerateLicenseKey', { licenseId: id }); setKey(r.licenseKey); setNeedKey(false); setMsg('New key created. It is shown here now and always will be.'); } catch (e) { setMsg((e as Error).message); } };
  const del = async () => { if (!confirm('DELETE this licence permanently?\n\nIts computers are erased too and the software stops working. This cannot be undone.')) return; try { await callFn('deleteLicense', { licenseId: id }); nav('/licenses'); } catch (e) { setMsg((e as Error).message); } };
  const ask = (t: string) => prompt(t)?.trim() || null;

  if (lics.loading) return <div className="card"><Empty text="Loading…" /></div>;
  if (!l) return (<><Link to="/licenses" className="btn btn-ghost mb-4"><ArrowLeft size={16} />Licenses</Link><div className="card"><Empty text="Licence not found." /></div></>);
  const summary = () => [`Licence key: ${key || `••••-${l.keyHint}`}`, `Company: ${co?.name ?? l.companyId}`, `Plan: ${l.plan}`, `Status: ${l.status}${l.statusReason ? ` (${l.statusReason})` : ''}`, `Computers allowed: ${l.maxDevices}`, `Expires: ${l.expiresAt ? dateOf(l.expiresAt) : 'Never'}`, `Created: ${when(tsMs(l.createdAt))}`, '', `Computers (${dev.rows.length}):`,
    ...dev.rows.map((d: any) => `  - ${d.computerName ?? '-'} | ${d.windowsVersion ?? '-'} | v${d.appVersion ?? '-'} | ${d.status} | ${isOnline(tsMs(d.lastSeen)) ? 'ONLINE' : 'offline'} | last seen ${when(tsMs(d.lastSeen))} | id ${d.id}`)].join('\n');

  return (<>
    <div className="flex items-center justify-between mb-5 fade-up"><Link to="/licenses" className="btn btn-ghost"><ArrowLeft size={16} />Licenses</Link>
      <button className="btn btn-primary" onClick={() => void navigator.clipboard.writeText(summary())}><Copy size={16} />Copy full summary</button></div>
    <div className="card p-6 fade-up"><div className="flex items-center gap-3"><KeyRound className="text-brand-2" size={26} /><h2 className="text-[26px] font-extrabold leading-tight font-mono tracking-wider select-all" data-testid="license-key">{key || (admin ? (needKey ? '•••• (not saved yet)' : 'Loading…') : `••••-${l.keyHint}`)}</h2>{key && <Copyable text={key}><span className="text-sm">Copy key</span></Copyable>}<Pill tone={tone(l.status)}>{l.status}</Pill></div>
      {l.statusReason && <div className="text-sm text-orange-600 mt-2">Reason shown to the customer: {l.statusReason}</div>}
      <div className="grid grid-cols-4 gap-5 mt-5">
        <div><div className="text-xs text-muted">Company</div><div className="font-medium">{co ? <Link to={`/companies/${co.id}`} className="text-brand-2 hover:underline">{co.name}</Link> : '-'}</div></div>
        <div><div className="text-xs text-muted">Plan</div><div className="font-medium capitalize">{l.plan}</div></div>
        <div><div className="text-xs text-muted">Computers</div><div className="font-medium">{dev.rows.length} used / {l.maxDevices} allowed</div></div>
        <div><div className="text-xs text-muted">Expires</div><div className="font-medium">{l.expiresAt ? dateOf(l.expiresAt) : 'Never'}</div></div>
        <div><div className="text-xs text-muted">Created</div><div className="font-medium">{when(tsMs(l.createdAt))}</div></div>
        <div><div className="text-xs text-muted">Product</div><div className="font-medium">{l.productId}</div></div>
        <div><div className="text-xs text-muted">Licence ID</div><div className="font-medium font-mono text-xs"><Copyable text={l.id} /></div></div>
        <div><div className="text-xs text-muted">Notes</div><div className="font-medium">{l.notes || '-'}</div></div></div>
      {admin && needKey && <div className="mt-5 rounded-lg bg-orange-500/10 p-4 text-sm"><div className="font-semibold mb-1">This licence was made before key viewing existed.</div>Type the key you already have for it (the one the customer used) and save it once. After that it will always show here.
        <div className="flex gap-2 mt-3"><input className="input font-mono" placeholder="LED-XXXX-XXXX-XXXX-XXXX" value={typed} onChange={(e) => setTyped(e.target.value)} /><button className="btn btn-primary" disabled={typed.trim().length < 10} onClick={() => void attach()}>Save key</button></div></div>}
      {admin && <div className="flex gap-2 mt-5 flex-wrap">
        <button className="btn btn-ghost !text-red-600" onClick={() => void del()}>Delete licence</button>
        {needKey && <button className="btn btn-primary" onClick={() => void regen()}>Create new key</button>}
        {l.status !== 'revoked' && <button className="btn btn-ghost" onClick={() => void act1('renewLicense', {})}>Renew</button>}
        {l.status === 'active' && <button className="btn btn-ghost" onClick={() => { const r = ask('Reason for suspending? (the customer sees it, e.g. Payment pending)'); if (r) void act1('suspendLicense', { reason: r }); }}>Suspend</button>}
        {l.status === 'suspended' && <button className="btn btn-ghost" onClick={() => void act1('reactivateLicense', {})}>Reactivate</button>}
        {(l.status === 'active' || l.status === 'suspended') && <button className="btn btn-ghost !text-red-600" onClick={() => { const r = ask('Revoking is permanent. Reason?'); if (r) void act1('revokeLicense', { reason: r }); }}>Revoke</button>}
        <button className="btn btn-ghost" onClick={() => { const n = Number(ask('New maximum number of computers?')); if (n >= 1) void act1('setMaxDevices', { maxDevices: n }); }}>Change computers</button></div>}
    </div>
    {msg && <div className="card p-3 my-4 text-sm">{msg}</div>}
    <div className="h-5" />
    <Panel title={`Computers using this licence (${dev.rows.length})`}>{dev.rows.length === 0 ? <Empty text="No computer has activated this licence yet." /> : (
      <table className="w-full text-sm"><thead className="text-left text-muted"><tr><th className="py-2">Computer</th><th>Windows</th><th>App</th><th>First seen</th><th>Last seen</th><th>Online</th><th>Status</th><th className="text-right">Password</th></tr></thead><tbody>
        {dev.rows.map((d: any) => (<tr key={d.id} className="border-t border-line"><td className="py-2"><Link to={`/devices/${d.id}`} className="font-semibold text-brand-2 hover:underline">{d.computerName ?? '-'}</Link></td><td>{d.windowsVersion ?? '-'}</td><td>{d.appVersion ?? '-'}</td><td>{when(tsMs(d.firstSeen))}</td><td>{tsMs(d.lastSeen) ? ago(tsMs(d.lastSeen)) : '-'}</td>
          <td><Pill tone={isOnline(tsMs(d.lastSeen)) ? 'green' : 'grey'}>{isOnline(tsMs(d.lastSeen)) ? 'Online' : 'Offline'}</Pill></td><td><Pill tone={d.status === 'active' ? 'green' : d.status === 'blocked' ? 'red' : 'grey'}>{d.status}</Pill></td><td className="text-right">{admin && <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={async () => { const m = await approveReset(d.id, d.computerName); if (m) alert(m); }}><KeyRound size={14} className="inline mr-1" />Reset password</button>}</td></tr>))}</tbody></table>)}</Panel>
    {admin && <><div className="h-5" /><Panel title="History of this licence">{act.rows.length === 0 ? <Empty text="Nothing recorded." /> : (<table className="w-full text-sm"><tbody>{act.rows.map((a: any) => <tr key={a.id} className="border-t first:border-0 border-line"><td className="py-1.5 whitespace-nowrap">{when(tsMs(a.createdAt))}</td><td className="px-3 font-mono">{a.action}</td><td className="text-muted">{a.adminEmail}</td></tr>)}</tbody></table>)}</Panel></>}
  </>);
}
