import { useMemo, useState } from 'react';
import { collection, limit, orderBy, query } from 'firebase/firestore';
import { COLLECTIONS } from '@dt/contracts';
import { Search } from 'lucide-react';
import { db } from '@/firebase';
import { useLive, tsMs } from '@/lib/data';
import { Empty, Title } from '@/components/ui';

interface Log { id: string; action: string; adminEmail?: string; companyId?: string | null; details?: Record<string, unknown>; createdAt?: unknown }
export default function Activity() {
  const { rows, error, loading } = useLive<Log>(query(collection(db, COLLECTIONS.activityLogs), orderBy('createdAt', 'desc'), limit(300)));
  const [q, setQ] = useState(''); const list = useMemo(() => rows.filter((r) => `${r.action} ${r.adminEmail} ${JSON.stringify(r.details ?? {})}`.toLowerCase().includes(q.toLowerCase())), [rows, q]);
  return (<><Title title="Activity Log" sub="Append-only audit trail of every staff action (latest 300)." />
    <div className="card p-4 mb-5"><div className="relative max-w-md"><Search size={17} className="absolute left-3 top-3 text-muted" /><input className="input pl-10" placeholder="Search action, admin, details…" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
    <div className="card overflow-hidden fade-up">{error ? <Empty text={error} /> : loading ? <Empty text="Loading…" /> : list.length === 0 ? <Empty text="Nothing recorded." /> : (
      <table className="w-full text-sm"><thead className="bg-soft text-left"><tr><th className="px-5 py-3">When</th><th>Admin</th><th>Action</th><th>Details</th></tr></thead><tbody>{list.map((r) => <tr key={r.id} className="border-t border-line"><td className="px-5 py-2 whitespace-nowrap">{tsMs(r.createdAt) ? new Date(tsMs(r.createdAt)).toLocaleString('en-GB') : '-'}</td><td>{r.adminEmail ?? '-'}</td><td className="font-mono">{r.action}</td><td className="text-xs text-muted">{r.details ? JSON.stringify(r.details) : ''}</td></tr>)}</tbody></table>)}</div></>);
}
