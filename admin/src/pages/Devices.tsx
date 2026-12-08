import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/auth';
import { useLive, tsMs, isOnline } from '@/lib/data';
import { callFn } from '@/lib/fn';
import { Empty, Pill, Title, FunctionsNotice } from '@/components/ui';
import { approveReset } from '@/components/ResetPassword';

interface Dev { id: string; companyId: string; computerName?: string; windowsVersion?: string; appVersion?: string; status: string; firstSeen?: number; lastSeen?: unknown; statusReason?: string }
interface Co { id: string; name: string }
export default function Devices() {
  const { role } = useAuth(); const admin = role === 'superAdmin' || role === 'admin';
  const dev = useLive<Dev>('devices', { order: 'last_seen' });
  const cos = useLive<Co>('companies');
  const name = useMemo(() => Object.fromEntries(cos.rows.map((c) => [c.id, c.name])), [cos.rows]); const [msg, setMsg] = useState('');
  const set = async (d: Dev, status: 'active' | 'blocked' | 'removed') => {
    const reason = status === 'active' ? undefined : prompt(`Reason for ${status === 'blocked' ? 'blocking' : 'removing'} ${d.computerName ?? 'this device'}?`)?.trim(); if (status !== 'active' && !reason) return;
    try { await callFn('setDeviceStatus', { deviceId: d.id, status, reason }); setMsg('Done.'); } catch (e) { setMsg((e as Error).message); }
  };
  const t = (s: string) => (s === 'active' ? 'green' : s === 'pending' ? 'orange' : s === 'blocked' ? 'red' : 'grey') as 'green';
  return (<><FunctionsNotice /><Title title="Devices" sub="Every Windows computer that activated a licence. The first computer of a licence is accepted automatically; every further one waits here for your approval. Blocked or removed devices lose access at their next check." />
    {msg && <div className="card p-3 mb-4 text-sm">{msg}</div>}
    {dev.rows.some((d) => d.status === 'pending') && <div className="card p-4 mb-4 text-sm border-orange-400 bg-orange-500/10"><b>{dev.rows.filter((d) => d.status === 'pending').length} computer(s) waiting for your approval.</b> They cannot run the software until you press Approve. If it is the same customer's old computer (data cleared), approve it and Remove the old entry.</div>}
    <div className="card overflow-hidden fade-up">{dev.error ? <Empty text={dev.error} /> : dev.rows.length === 0 ? <Empty text="No devices have activated yet." /> : (
      <table className="w-full text-sm"><thead className="bg-soft text-left"><tr><th className="px-5 py-3">Computer</th><th>Company</th><th>Windows</th><th>App</th><th>Online</th><th>Last seen</th><th>Status</th><th className="pr-5 text-right">Actions</th></tr></thead><tbody>
        {dev.rows.map((d) => (<tr key={d.id} className="border-t border-line hover:bg-soft/60"><td className="px-5 py-3"><div className="font-semibold"><Link to={`/devices/${d.id}`} className="text-brand-2 hover:underline">{d.computerName ?? '-'}</Link></div><div className="text-xs text-muted font-mono">{d.id.slice(0, 12)}</div></td><td><Link to={`/companies/${d.companyId}`} className="text-brand-2 hover:underline">{name[d.companyId] ?? d.companyId}</Link></td><td>{d.windowsVersion ?? '-'}</td><td>{d.appVersion ?? '-'}</td>
          <td><Pill tone={isOnline(tsMs(d.lastSeen)) ? 'green' : 'grey'}>{isOnline(tsMs(d.lastSeen)) ? 'Online' : 'Offline'}</Pill></td><td>{tsMs(d.lastSeen) ? new Date(tsMs(d.lastSeen)).toLocaleString('en-GB') : '-'}</td><td><Pill tone={t(d.status)}>{d.status}</Pill>{d.statusReason && <div className="text-xs text-muted">{d.statusReason}</div>}</td>
          <td className="pr-5 text-right whitespace-nowrap space-x-1">{admin && (d.status === 'active' ? <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={() => set(d, 'blocked')}>Block</button> : d.status !== 'removed' || true ? <button className={`btn !px-2.5 !py-1.5 ${d.status === 'pending' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => set(d, 'active')}>{d.status === 'pending' ? 'Approve' : 'Allow'}</button> : null)}
            {admin && <button className="btn btn-ghost !px-2.5 !py-1.5 !text-red-600" onClick={async () => { if (!confirm(`DELETE ${d.computerName ?? 'this computer'} permanently?\n\nIt is erased from the panel and loses access. This cannot be undone.`)) return; try { await callFn('deleteDevice', { deviceId: d.id }); setMsg('Device deleted.'); } catch (e) { setMsg((e as Error).message); } }}>Delete</button>}
            {admin && <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={async () => { const m = await approveReset(d.id, d.computerName); if (m) setMsg(m); }}>Reset password</button>}
            {admin && d.status !== 'removed' && <button className="btn btn-ghost !px-2.5 !py-1.5 !text-red-600" onClick={() => set(d, 'removed')}>Remove</button>}</td></tr>))}</tbody></table>)}</div></>);
}
