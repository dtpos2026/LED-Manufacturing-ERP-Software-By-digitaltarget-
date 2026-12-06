import { useState } from 'react';
import { collection, deleteDoc, doc, orderBy, query } from 'firebase/firestore';
import { COLLECTIONS } from '@dt/contracts';
import { MapPin } from 'lucide-react';
import { db } from '@/firebase';
import { useAuth } from '@/auth';
import { useLive, tsMs, ago } from '@/lib/data';
import { logActivity } from '@/lib/log';
import { Empty, Pill, Title } from '@/components/ui';

interface Dev { id: string; computerName?: string; company?: string; windowsVersion?: string; appVersion?: string; lat?: number; lng?: number; accuracy?: number; source?: string; city?: string; country?: string; lastSeen?: unknown }
const embed = (lat: number, lng: number, z: number) => { const d = 0.012 * Math.pow(2, 12 - z); return `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d},${lat - d},${lng + d},${lat + d}&layer=mapnik&marker=${lat},${lng}`; };
export default function Locations() {
  const { role } = useAuth(); const admin = role === 'superAdmin' || role === 'admin';
  const { rows, error, loading } = useLive<Dev>(query(collection(db, COLLECTIONS.appDevices), orderBy('lastSeen', 'desc')));
  const [sel, setSel] = useState<string>(''); const cur = rows.find((r) => r.id === sel) ?? rows.find((r) => r.lat != null);
  const has = (d?: Dev): d is Dev & { lat: number; lng: number } => !!d && typeof d.lat === 'number' && typeof d.lng === 'number';
  const del = async (d: Dev) => { if (!confirm(`Remove ${d.computerName ?? 'this computer'} from the list? It will appear again the next time it opens the software.`)) return; await deleteDoc(doc(db, COLLECTIONS.appDevices, d.id)); await logActivity('device.location.removed', { computer: d.computerName }); };
  return (<><Title title="Locations" sub="Where the Windows software is running. GPS is shown as exact; otherwise the city is found from the internet address (approximate)." />
    <div className="grid grid-cols-5 gap-5">
      <div className="card col-span-2 overflow-hidden fade-up">{error ? <Empty text={error} /> : loading ? <Empty text="Loading…" /> : rows.length === 0 ? <Empty text="No computer has reported yet. It appears after the software is opened once with internet." /> : rows.map((d) => (
        <button key={d.id} onClick={() => setSel(d.id)} className={`w-full text-left px-5 py-3 border-b border-line hover:bg-soft/60 ${cur?.id === d.id ? 'bg-soft' : ''}`}>
          <div className="flex justify-between gap-2"><span className="font-semibold">{d.company || d.computerName || d.id.slice(0, 8)}</span><Pill tone={d.source === 'gps' ? 'green' : d.source === 'ip' ? 'orange' : 'grey'}>{d.source === 'gps' ? 'Exact (GPS)' : d.source === 'ip' ? 'Approx. (city)' : 'No location'}</Pill></div>
          <div className="text-xs text-muted">{d.computerName} · {d.windowsVersion} · v{d.appVersion}</div>
          <div className="text-xs text-muted">{[d.city, d.country].filter(Boolean).join(', ') || '—'} · seen {tsMs(d.lastSeen) ? ago(tsMs(d.lastSeen)) : '-'}</div></button>))}</div>
      <div className="card col-span-3 p-5 fade-up">{!cur || !has(cur) ? <Empty text={rows.length ? 'This computer has not shared a location (permission declined or offline).' : 'Select a computer.'} /> : (<>
        <div className="flex justify-between items-center mb-3"><div><h3 className="font-bold text-lg">{cur.company || cur.computerName}</h3><div className="text-xs text-muted">{cur.lat.toFixed(5)}, {cur.lng.toFixed(5)}{cur.accuracy ? ` · accuracy ±${cur.accuracy >= 1000 ? `${Math.round(cur.accuracy / 1000)} km` : `${Math.round(cur.accuracy)} m`}` : ''}</div></div>
          <div className="space-x-2"><a className="btn btn-ghost" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${cur.lat},${cur.lng}`}><MapPin size={15} className="inline mr-1" />Google Maps</a>{admin && <button className="btn btn-ghost !text-red-600" onClick={() => void del(cur)}>Remove</button>}</div></div>
        <iframe title="map" className="w-full rounded-lg border border-line" style={{ height: '52vh' }} loading="lazy" referrerPolicy="no-referrer" src={embed(cur.lat, cur.lng, cur.source === 'gps' ? 15 : 10)} /></>)}</div></div></>);
}
