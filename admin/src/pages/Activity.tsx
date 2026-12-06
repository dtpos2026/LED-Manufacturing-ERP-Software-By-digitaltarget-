import { useMemo, useState } from 'react';
import { collection, getDocs, limit, orderBy, query, writeBatch } from 'firebase/firestore';
import { COLLECTIONS } from '@dt/contracts';
import { Search } from 'lucide-react';
import { db } from '@/firebase';
import { useLive, tsMs } from '@/lib/data';
import { useAuth } from '@/auth';
import { logActivity } from '@/lib/log';
import { Empty, Title } from '@/components/ui';

interface Log { id: string; action: string; adminEmail?: string; companyId?: string | null; details?: Record<string, unknown>; createdAt?: unknown }
export default function Activity() {
  const { rows, error, loading } = useLive<Log>(query(collection(db, COLLECTIONS.activityLogs), orderBy('createdAt', 'desc'), limit(300)));
  const { role } = useAuth();
  const clearAll = async () => { if (!confirm('Permanently delete the ENTIRE activity history? This cannot be undone. A note that you cleared it will be recorded.')) return;
    let n = 0; for (;;) { const s = await getDocs(query(collection(db, COLLECTIONS.activityLogs), limit(400))); if (s.empty) break; const b = writeBatch(db); s.docs.forEach((d) => b.delete(d.ref)); await b.commit(); n += s.size; }
    await logActivity('activity.cleared', { removed: n }); };
  const [q, setQ] = useState(''); const list = useMemo(() => rows.filter((r) => `${r.action} ${r.adminEmail} ${JSON.stringify(r.details ?? {})}`.toLowerCase().includes(q.toLowerCase())), [rows, q]);
  return (<><Title title="Activity Log" sub="Append-only audit trail of every staff action (latest 300)." />
    <div className="card p-4 mb-5 relative"><div className="relative max-w-md"><Search size={17} className="absolute left-3 top-3 text-muted" /><input className="input pl-10" placeholder="Search action, admin, details…" value={q} onChange={(e) => setQ(e.target.value)} /></div>{role === 'superAdmin' && <button className="btn btn-ghost !text-red-600 absolute right-4 top-3" onClick={() => void clearAll()}>Clear history</button>}</div>
    <div className="card overflow-hidden fade-up">{error ? <Empty text={error} /> : loading ? <Empty text="Loading…" /> : list.length === 0 ? <Empty text="Nothing recorded." /> : (
      <table className="w-full text-sm"><thead className="bg-soft text-left"><tr><th className="px-5 py-3">When</th><th>Admin</th><th>Action</th><th>Details</th></tr></thead><tbody>{list.map((r) => <tr key={r.id} className="border-t border-line"><td className="px-5 py-2 whitespace-nowrap">{tsMs(r.createdAt) ? new Date(tsMs(r.createdAt)).toLocaleString('en-GB') : '-'}</td><td>{r.adminEmail ?? '-'}</td><td className="font-mono">{r.action}</td><td className="text-xs text-muted">{r.details ? JSON.stringify(r.details) : ''}</td></tr>)}</tbody></table>)}</div></>);
}
