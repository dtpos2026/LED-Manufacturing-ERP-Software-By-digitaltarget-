import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from 'lucide-react';
import { supabase } from '@/supabase';
import { useAuth } from '@/auth';
import { useLive, tsMs, ago } from '@/lib/data';
import { logActivity } from '@/lib/log';
import { Empty, Pill, Title } from '@/components/ui';

interface Dev { id: string; computerName?: string; company?: string; windowsVersion?: string; appVersion?: string; lat?: number; lng?: number; accuracy?: number; source?: string; city?: string; country?: string; lastSeen?: unknown; logo?: string }
interface Pt { id: string; lat: number; lng: number; label: string; gps: boolean; logo?: string; name: string }
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const initials = (t: string) => (t.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('') || '?').toUpperCase();
/** OpenStreetMap (free) with one marker per computer; the selected one is highlighted. Tiles load from tile.openstreetmap.org. */
function MapView({ pts, selId, onPick }: { pts: Pt[]; selId?: string; onPick: (id: string) => void }) {
  const el = useRef<HTMLDivElement>(null); const map = useRef<L.Map | null>(null); const layer = useRef<L.LayerGroup | null>(null); const fitted = useRef(false);
  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { center: [30.3753, 69.3451], zoom: 5 }); layer.current = L.layerGroup().addTo(map.current);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map.current);
    return () => { map.current?.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    const m = map.current, g = layer.current; if (!m || !g) return; g.clearLayers();
    for (const p of pts) {
      const on = p.id === selId, c = p.gps ? '#16a34a' : '#ea580c';
      const z = on ? 46 : 38, inner = p.logo ? `<img src="${esc(p.logo)}" style="width:100%;height:100%;object-fit:contain;border-radius:50%;background:#fff"/>` : `<div style="width:100%;height:100%;border-radius:50%;background:#3C096C;color:#fff;display:grid;place-items:center;font:700 ${on ? 16 : 13}px sans-serif">${esc(initials(p.name))}</div>`;
      L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', iconSize: [z, z], iconAnchor: [z / 2, z / 2], html: `<div style="position:relative;width:100%;height:100%"><div style="width:100%;height:100%;border-radius:50%;border:3px solid ${c};box-shadow:0 0 0 ${on ? 3 : 1}px #3C096C,0 2px 6px rgba(0,0,0,.35);overflow:hidden;background:#fff">${inner}</div></div>` }) })
        .on('click', () => onPick(p.id)).bindTooltip(p.label).addTo(g);
    }
    if (!fitted.current && pts.length) { m.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng] as [number, number])), { maxZoom: 15, padding: [40, 40] }); fitted.current = true; }
    const cur = pts.find((p) => p.id === selId); if (cur) m.flyTo([cur.lat, cur.lng], Math.max(m.getZoom(), cur.gps ? 15 : 11), { duration: 0.6 });
  }, [pts, selId]);
  return <div ref={el} className="w-full rounded-lg border border-line" style={{ height: '52vh' }} />;
}
export default function Locations() {
  const { role } = useAuth(); const admin = role === 'superAdmin' || role === 'admin';
  const { rows, error, loading } = useLive<Dev>('app_devices', { order: 'last_seen' });
  const [sel, setSel] = useState<string>(''); const cur = rows.find((r) => r.id === sel) ?? rows.find((r) => r.lat != null);
  const has = (d?: Dev): d is Dev & { lat: number; lng: number } => !!d && typeof d.lat === 'number' && typeof d.lng === 'number';
  const del = async (d: Dev) => { if (!confirm(`Remove ${d.computerName ?? 'this computer'} from the list? It will appear again the next time it opens the software.`)) return; await supabase.from('app_devices').delete().eq('device_id', d.id); await logActivity('device.location.removed', { computer: d.computerName }); };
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
        <MapView pts={rows.filter(has).map((d) => ({ id: d.id, lat: d.lat, lng: d.lng, label: `${d.company || d.computerName || d.id.slice(0, 8)}${d.city ? ` · ${d.city}` : ''}`, gps: d.source === 'gps', logo: d.logo || undefined, name: d.company || d.computerName || '?' }))} selId={cur.id} onPick={setSel} /></>)}</div></div></>);
}
