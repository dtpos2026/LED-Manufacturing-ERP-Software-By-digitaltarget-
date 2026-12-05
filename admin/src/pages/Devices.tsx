import { useMemo, useState } from 'react';
import { collection, orderBy, query } from 'firebase/firestore';
import { COLLECTIONS } from '@dt/contracts';
import { db } from '@/firebase';
import { useAuth } from '@/auth';
import { useLive, tsMs } from '@/lib/data';
import { callFn } from '@/lib/fn';
import { Empty, Pill, Title, FunctionsNotice } from '@/components/ui';

interface Dev { id: string; companyId: string; computerName?: string; windowsVersion?: string; appVersion?: string; status: string; firstSeen?: number; lastSeen?: unknown; statusReason?: string }
interface Co { id: string; name: string }
export default function Devices() {
  const { role } = useAuth(); const admin = role === 'superAdmin' || role === 'admin';
  const dev = useLive<Dev>(query(collection(db, COLLECTIONS.devices), orderBy('lastSeen', 'desc')));
  const cos = useLive<Co>(query(collection(db, COLLECTIONS.companies)));
  const name = useMemo(() => Object.fromEntries(cos.rows.map((c) => [c.id, c.name])), [cos.rows]); const [msg, setMsg] = useState('');
  const set = async (d: Dev, status: 'active' | 'blocked' | 'removed') => {
    const reason = status === 'active' ? undefined : prompt(`Reason for ${status === 'blocked' ? 'blocking' : 'removing'} ${d.computerName ?? 'this device'}?`)?.trim(); if (status !== 'active' && !reason) return;
    try { await callFn('setDeviceStatus', { deviceId: d.id, status, reason }); setMsg('Done.'); } catch (e) { setMsg((e as Error).message); }
  };
  const t = (s: string) => (s === 'active' ? 'green' : s === 'blocked' ? 'red' : 'grey') as 'green';
  return (<><FunctionsNotice /><Title title="Devices" sub="Every Windows computer that activated a licence. Blocked or removed devices lose access at their next check." />
    {msg && <div className="card p-3 mb-4 text-sm">{msg}</div>}
    <div className="card overflow-hidden fade-up">{dev.error ? <Empty text={dev.error} /> : dev.rows.length === 0 ? <Empty text="No devices have activated yet." /> : (
      <table className="w-full text-sm"><thead className="bg-soft text-left"><tr><th className="px-5 py-3">Computer</th><th>Company</th><th>Windows</th><th>App</th><th>Last seen</th><th>Status</th><th className="pr-5 text-right">Actions</th></tr></thead><tbody>
        {dev.rows.map((d) => (<tr key={d.id} className="border-t border-line hover:bg-soft/60"><td className="px-5 py-3"><div className="font-semibold">{d.computerName ?? '-'}</div><div className="text-xs text-muted font-mono">{d.id.slice(0, 12)}</div></td><td>{name[d.companyId] ?? d.companyId}</td><td>{d.windowsVersion ?? '-'}</td><td>{d.appVersion ?? '-'}</td>
          <td>{tsMs(d.lastSeen) ? new Date(tsMs(d.lastSeen)).toLocaleString('en-GB') : '-'}</td><td><Pill tone={t(d.status)}>{d.status}</Pill>{d.statusReason && <div className="text-xs text-muted">{d.statusReason}</div>}</td>
          <td className="pr-5 text-right whitespace-nowrap space-x-1">{admin && (d.status === 'active' ? <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={() => set(d, 'blocked')}>Block</button> : d.status !== 'removed' || true ? <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={() => set(d, 'active')}>Allow</button> : null)}
            {admin && d.status !== 'removed' && <button className="btn btn-ghost !px-2.5 !py-1.5 !text-red-600" onClick={() => set(d, 'removed')}>Remove</button>}</td></tr>))}</tbody></table>)}</div></>);
}
