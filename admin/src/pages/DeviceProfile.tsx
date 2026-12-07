import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Copy, MapPin } from 'lucide-react';
import { useAuth } from '@/auth';
import { useLive, tsMs, ago, isOnline } from '@/lib/data';
import { callFn } from '@/lib/fn';
import { Copyable, Empty, Panel, Pill } from '@/components/ui';

const when = (ms: number) => (ms ? new Date(ms).toLocaleString('en-GB') : '-');

export default function DeviceProfile() {
  const { id = '' } = useParams(); const { role } = useAuth(); const admin = role === 'superAdmin' || role === 'admin';
  const devs = useLive<any>('devices'); const d = devs.rows.find((x: any) => x.id === id);
  const cos = useLive<any>('companies'); const co = d ? cos.rows.find((c: any) => c.id === d.companyId) : undefined;
  const lics = useLive<any>('licenses'); const l = d ? lics.rows.find((x: any) => x.id === d.licenseId) : undefined;
  const locs = useLive<any>('app_devices'); const loc = locs.rows.find((x: any) => x.deviceId === id);
  const tix = useLive<any>('support_tickets', { order: 'last_message_at' }); const myTix = tix.rows.filter((t: any) => t.deviceId === id);
  const act = useLive<any>('activity_logs', { eq: ['entity_id', id], order: 'created_at', limit: 25, enabled: admin });
  const [msg, setMsg] = useState('');
  const set = async (status: 'active' | 'blocked' | 'removed') => {
    const reason = status === 'active' ? undefined : prompt(`Reason for ${status === 'blocked' ? 'blocking' : 'removing'} this computer?`)?.trim(); if (status !== 'active' && !reason) return;
    try { await callFn('setDeviceStatus', { deviceId: id, status, reason }); setMsg('Done.'); } catch (e) { setMsg((e as Error).message); }
  };
  const nav = useNavigate();
  const del = async () => { if (!confirm(`DELETE ${d?.computerName ?? 'this computer'} permanently?\n\nIt is erased from the panel and loses access. This cannot be undone.`)) return; try { await callFn('deleteDevice', { deviceId: id }); nav('/devices'); } catch (e) { setMsg((e as Error).message); } };
  const resetPw = async () => { if (!confirm(`Allow ${d?.computerName ?? 'this computer'} to reset its software password?\n\nIf the computer is online, its sign-in screen switches to "set a new password" within seconds (the old PIN is removed). The customer then sets the new password themselves.`)) return; try { await callFn('resetDevicePassword', { deviceId: id }); setMsg('Password reset approved. An online computer gets it within seconds; an offline one when it next connects.'); } catch (e) { setMsg((e as Error).message); } };
  if (devs.loading) return <div className="card"><Empty text="Loading…" /></div>;
  if (!d) return (<><Link to="/devices" className="btn btn-ghost mb-4"><ArrowLeft size={16} />Devices</Link><div className="card"><Empty text="Computer not found." /></div></>);
  const seen = Math.max(tsMs(d.lastSeen), tsMs(loc?.lastSeen)), online = isOnline(seen);
  const place = loc ? [loc.city, loc.country].filter(Boolean).join(', ') : '';
  const summary = () => [`Computer: ${d.computerName ?? '-'}`, `Company: ${co?.name ?? d.companyId}`, `Licence: ${l ? `${l.plan} (${l.status}) ••••-${l.keyHint}` : '-'}`, `Status: ${d.status}`, `Online: ${online ? 'Yes' : 'No'}`, `Last seen: ${when(seen)}`, `First seen: ${when(tsMs(d.firstSeen))}`, `Windows: ${d.windowsVersion ?? '-'}`, `App version: ${d.appVersion ?? '-'}`, `Location: ${place || '-'}${loc?.lat != null ? ` (${loc.lat}, ${loc.lng})` : ''}`, `Device ID: ${d.id}`].join('\n');
  const f = (label: string, v: React.ReactNode) => (<div><div className="text-xs text-muted">{label}</div><div className="font-medium">{v}</div></div>);
  return (<>
    <div className="flex items-center justify-between mb-5 fade-up"><Link to="/devices" className="btn btn-ghost"><ArrowLeft size={16} />Devices</Link>
      <button className="btn btn-primary" onClick={() => void navigator.clipboard.writeText(summary())}><Copy size={16} />Copy full summary</button></div>
    <div className="card p-6 fade-up"><div className="flex items-center gap-3"><h2 className="text-[30px] font-extrabold leading-tight">{d.computerName ?? 'Computer'}</h2><Pill tone={online ? 'green' : 'grey'}>{online ? 'Online now' : 'Offline'}</Pill><Pill tone={d.status === 'active' ? 'green' : d.status === 'blocked' ? 'red' : 'grey'}>{d.status}</Pill></div>
      <div className="text-xs text-muted font-mono mt-1"><Copyable text={d.id} /></div>
      <div className="grid grid-cols-4 gap-5 mt-5">
        {f('Company', co ? <Link to={`/companies/${co.id}`} className="text-brand-2 hover:underline">{co.name}</Link> : '-')}
        {f('Licence', l ? <Link to={`/licenses/${l.id}`} className="text-brand-2 hover:underline">{l.plan} · ••••-{l.keyHint}</Link> : '-')}
        {f('Last seen', seen ? `${when(seen)} (${ago(seen)})` : '-')}{f('First activated', when(tsMs(d.firstSeen)))}
        {f('Windows', d.windowsVersion ?? '-')}{f('App version', d.appVersion ?? '-')}{f('Place', place || 'Not reported')}
        {f('Coordinates', loc?.lat != null ? <Copyable text={`${loc.lat}, ${loc.lng}`} /> : '-')}</div>
      {d.statusReason && <div className="text-sm text-orange-600 mt-3">Reason: {d.statusReason}</div>}
      {admin && <div className="flex gap-2 mt-5 flex-wrap">{d.status === 'active' ? <button className="btn btn-ghost" onClick={() => void set('blocked')}>Block</button> : <button className="btn btn-ghost" onClick={() => void set('active')}>Allow</button>}{d.status !== 'removed' && <button className="btn btn-ghost !text-red-600" onClick={() => void set('removed')}>Remove</button>}<button className="btn btn-ghost" onClick={() => void resetPw()}>Reset software password</button><button className="btn btn-ghost !text-red-600" onClick={() => void del()}>Delete device</button></div>}
      {tsMs(d.resetAt) > 0 && <div className="text-xs text-muted mt-2">Password reset last approved: {when(tsMs(d.resetAt))}</div>}</div>
    {msg && <div className="card p-3 my-4 text-sm">{msg}</div>}
    <div className="h-5" />
    <Panel title="Where is it running" right={<Link to="/locations" className="text-sm text-brand-2">Open map</Link>}>{!loc || loc.lat == null ? <Empty text="No location reported yet (the software must open with internet and location sharing must be allowed)." /> : (
      <div className="flex items-center justify-between text-sm"><div><b>{place || 'Unknown place'}</b><div className="text-xs text-muted">{loc.source === 'gps' ? 'Exact (GPS)' : 'Approximate (city)'} · reported {tsMs(loc.lastSeen) ? ago(tsMs(loc.lastSeen)) : '-'}</div></div>
        <a className="btn btn-ghost" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${loc.lat}&mlon=${loc.lng}#map=16/${loc.lat}/${loc.lng}`}><MapPin size={15} className="inline mr-1" />OpenStreetMap</a></div>)}</Panel>
    <div className="h-5" />
    <Panel title={`Support chats from this computer (${myTix.length})`} right={<Link to="/support" className="text-sm text-brand-2">Open Support</Link>}>{myTix.length === 0 ? <Empty text="No chats." /> : myTix.map((t: any) => (
      <div key={t.id} className="flex justify-between border-t first:border-0 border-line py-2 text-sm"><span>{t.subject}</span><span className="text-muted">{when(tsMs(t.lastMessageAt))} <Pill tone={t.status === 'open' ? 'orange' : t.status === 'closed' ? 'grey' : 'green'}>{t.status}</Pill></span></div>))}</Panel>
    {admin && <><div className="h-5" /><Panel title="History of this computer">{act.rows.length === 0 ? <Empty text="Nothing recorded." /> : (<table className="w-full text-sm"><tbody>{act.rows.map((a: any) => <tr key={a.id} className="border-t first:border-0 border-line"><td className="py-1.5 whitespace-nowrap">{when(tsMs(a.createdAt))}</td><td className="px-3 font-mono">{a.action}</td><td className="text-muted">{a.adminEmail}</td></tr>)}</tbody></table>)}</Panel></>}
  </>);
}
