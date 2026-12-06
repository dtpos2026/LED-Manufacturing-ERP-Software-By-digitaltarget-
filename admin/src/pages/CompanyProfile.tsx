import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Copy, KeyRound, MapPin } from 'lucide-react';
import { ERP_MODULES } from '@dt/contracts';
import { useAuth } from '@/auth';
import { useLive, tsMs, ago } from '@/lib/data';
import { callFn, dateOf, money } from '@/lib/fn';
import { Copyable, Empty, Panel, Pill } from '@/components/ui';

const when = (ms: number) => (ms ? new Date(ms).toLocaleString('en-GB') : '-');
const tone = (s: string) => (s === 'active' || s === 'paid' ? 'green' : s === 'suspended' || s === 'partial' ? 'orange' : s === 'expired' || s === 'void' || s === 'removed' ? 'grey' : 'red') as 'green';

export default function CompanyProfile() {
  const { id = '' } = useParams(); const { role } = useAuth(); const admin = role === 'superAdmin' || role === 'admin';
  const cos = useLive<any>('companies'); const co = cos.rows.find((c) => c.id === id);
  const lic = useLive<any>('licenses', { eq: ['company_id', id], order: 'created_at' });
  const dev = useLive<any>('devices', { eq: ['company_id', id], order: 'last_seen' });
  const inv = useLive<any>('billing', { eq: ['company_id', id], order: 'issued_at' });
  const pay = useLive<any>('payments', { eq: ['company_id', id], order: 'received_at' });
  const act = useLive<any>('activity_logs', { eq: ['company_id', id], order: 'created_at', limit: 25, enabled: role === 'superAdmin' || role === 'admin' });
  const mods = useLive<any>('module_configs', { eq: ['company_id', id] });
  const locs = useLive<any>('app_devices', { order: 'last_seen' }); const tix = useLive<any>('support_tickets', { order: 'last_message_at' });
  const [msg, setMsg] = useState(''); const [keys, setKeys] = useState<Record<string, string>>({});

  useEffect(() => { if (!admin) return; lic.rows.forEach((l: any) => { if (!keys[l.id]) callFn<{ licenseKey: string }>('revealLicenseKey', { licenseId: l.id, silent: true }).then((r) => setKeys((k) => ({ ...k, [l.id]: r.licenseKey }))).catch(() => undefined); }); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lic.rows.map((l: any) => l.id).join(','), admin]);
  const nm = (co?.name ?? '').trim().toLowerCase();
  const myLocs = useMemo(() => (nm ? locs.rows.filter((l: any) => (l.company ?? '').trim().toLowerCase() === nm) : []), [locs.rows, nm]);
  const myTix = useMemo(() => (nm ? tix.rows.filter((t: any) => (t.company ?? '').trim().toLowerCase() === nm) : []), [tix.rows, nm]);
  const enabled: string[] = mods.rows.find((m: any) => m.productId === 'led-erp')?.enabled ?? [...ERP_MODULES];
  const owed = inv.rows.filter((i: any) => i.status !== 'void').reduce((s: number, i: any) => s + i.total - i.paidAmount, 0);

  const nav = useNavigate();
  const delCo = async () => { if (!confirm(`DELETE "${co?.name}" permanently?\n\nIts licences, computers, invoices and payments are all erased. The software on its computers stops working. This cannot be undone.`)) return; try { await callFn('deleteCompany', { companyId: id }); nav('/companies'); } catch (e) { setMsg((e as Error).message); } };
  const reveal = async (l: any) => { setMsg(''); try { const r = await callFn<{ licenseKey: string }>('revealLicenseKey', { licenseId: l.id }); setKeys((k) => ({ ...k, [l.id]: r.licenseKey })); } catch (e) { if (/created before/.test((e as Error).message) && confirm('The key of this old licence was never stored, so it cannot be shown.\n\nCreate a NEW key for this licence now? (Company, plan, expiry and computers stay the same; the old key stops working for new activations.)')) { try { const r2 = await callFn<{ licenseKey: string }>('regenerateLicenseKey', { licenseId: l.id }); setKeys((k) => ({ ...k, [l.id]: r2.licenseKey })); } catch (e2) { setMsg((e2 as Error).message); } } else setMsg((e as Error).message); } };
  const summary = () => co ? [`Company: ${co.name}`, `Owner: ${co.owner || '-'}`, `Phone: ${co.phone || '-'}`, `Email: ${co.email || '-'}`, `City: ${co.city || '-'}`, `Address: ${co.address || '-'}`, `Status: ${co.archived ? 'Archived' : 'Active'}`, `Registered: ${dateOf(tsMs(co.createdAt))}`, '',
    `Licences (${lic.rows.length}):`, ...lic.rows.map((l: any) => `  - ${l.plan} | ${l.status}${l.statusReason ? ` (${l.statusReason})` : ''} | devices ${l.maxDevices} | expires ${l.expiresAt ? dateOf(l.expiresAt) : 'never'} | key ••••-${l.keyHint}${keys[l.id] ? ` = ${keys[l.id]}` : ''}`),
    `Computers (${dev.rows.length}):`, ...dev.rows.map((d: any) => `  - ${d.computerName ?? '-'} | ${d.windowsVersion ?? '-'} | v${d.appVersion ?? '-'} | ${d.status} | last seen ${when(tsMs(d.lastSeen))}`),
    `Locations:`, ...myLocs.map((l: any) => `  - ${[l.city, l.country].filter(Boolean).join(', ') || '-'} ${l.lat != null ? `(${l.lat}, ${l.lng})` : '(no location)'}`),
    `Outstanding: ${money(owed)}`].join('\n') : '';

  if (cos.loading) return <div className="card"><Empty text="Loading…" /></div>;
  if (!co) return (<><Link to="/companies" className="btn btn-ghost mb-4"><ArrowLeft size={16} />Companies</Link><div className="card"><Empty text="Company not found." /></div></>);
  const field = (label: string, v?: string) => (<div><div className="text-xs text-muted">{label}</div><div className="font-medium">{v ? <Copyable text={v} /> : '-'}</div></div>);

  return (<>
    <div className="flex items-center justify-between mb-5 fade-up"><Link to="/companies" className="btn btn-ghost"><ArrowLeft size={16} />Companies</Link>
      <div className="flex gap-2">{admin && <button className="btn btn-ghost !text-red-600" onClick={() => void delCo()}>Delete company</button>}<button className="btn btn-primary" onClick={() => void navigator.clipboard.writeText(summary())}><Copy size={16} />Copy full summary</button></div></div>
    <div className="card p-6 fade-up"><div className="flex items-center gap-3"><h2 className="text-[30px] font-extrabold leading-tight">{co.name}</h2><Pill tone={co.archived ? 'grey' : 'green'}>{co.archived ? 'Archived' : 'Active'}</Pill></div>
      <div className="text-xs text-muted font-mono mt-1"><Copyable text={co.id} /></div>
      <div className="grid grid-cols-4 gap-5 mt-5">{field('Owner', co.owner)}{field('Phone', co.phone)}{field('Email', co.email)}{field('City', co.city)}{field('Address', co.address)}{field('Country', co.country)}{field('Product', co.productName)}{field('Registered', dateOf(tsMs(co.createdAt)))}</div></div>
    {msg && <div className="card p-3 my-4 text-sm">{msg}</div>}
    <div className="h-5" />
    <Panel title={`Licences (${lic.rows.length})`}>{lic.rows.length === 0 ? <Empty text="No licence yet. Create one in Licenses." /> : (
      <table className="w-full text-sm"><thead className="text-left text-muted"><tr><th className="py-2">Plan</th><th>Key</th><th>Computers</th><th>Expires</th><th>Status</th></tr></thead><tbody>
        {lic.rows.map((l: any) => (<tr key={l.id} className="border-t border-line"><td className="py-2 capitalize"><Link to={`/licenses/${l.id}`} className="text-brand-2 hover:underline">{l.plan}</Link></td>
          <td className="font-mono">{keys[l.id] ? <Copyable text={keys[l.id]} /> : <>••••-{l.keyHint}{admin && <button className="btn btn-ghost !px-2 !py-1 ml-2" onClick={() => void reveal(l)}><KeyRound size={13} className="inline mr-1" />Show key</button>}</>}</td>
          <td>{dev.rows.filter((d: any) => d.licenseId === l.id).length} / {l.maxDevices}</td><td>{l.expiresAt ? dateOf(l.expiresAt) : 'Never'}</td><td><Pill tone={tone(l.status)}>{l.status}</Pill>{l.statusReason && <span className="text-xs text-muted ml-2">{l.statusReason}</span>}</td></tr>))}</tbody></table>)}</Panel>
    <div className="h-5" />
    <Panel title={`Computers (${dev.rows.length})`}>{dev.rows.length === 0 ? <Empty text="No computer has activated yet." /> : (
      <table className="w-full text-sm"><thead className="text-left text-muted"><tr><th className="py-2">Computer</th><th>Windows</th><th>App</th><th>First seen</th><th>Last seen</th><th>Status</th></tr></thead><tbody>
        {dev.rows.map((d: any) => (<tr key={d.id} className="border-t border-line"><td className="py-2"><div className="font-semibold"><Link to={`/devices/${d.id}`} className="text-brand-2 hover:underline">{d.computerName ?? '-'}</Link></div><div className="text-xs text-muted font-mono"><Copyable text={d.id}>{d.id.slice(0, 14)}…</Copyable></div></td><td>{d.windowsVersion ?? '-'}</td><td>{d.appVersion ?? '-'}</td><td>{when(tsMs(d.firstSeen))}</td><td>{tsMs(d.lastSeen) ? `${ago(tsMs(d.lastSeen))}` : '-'}</td><td><Pill tone={tone(d.status)}>{d.status}</Pill></td></tr>))}</tbody></table>)}</Panel>
    <div className="h-5" />
    <Panel title="Location of the software" right={<Link to="/locations" className="text-sm text-brand-2">Open map</Link>}>{myLocs.length === 0 ? <Empty text="No location reported yet (the computer must open the software with internet, and location sharing must be allowed)." /> : myLocs.map((l: any) => (
      <div key={l.id} className="flex items-center justify-between border-t first:border-0 border-line py-2 text-sm"><div><b>{[l.city, l.country].filter(Boolean).join(', ') || 'Unknown place'}</b> <span className="text-muted">· {l.computerName} · seen {tsMs(l.lastSeen) ? ago(tsMs(l.lastSeen)) : '-'}</span>
        {l.lat != null && <div className="text-xs text-muted"><Copyable text={`${l.lat}, ${l.lng}`} /> · {l.source === 'gps' ? 'exact (GPS)' : 'approximate (city)'}</div>}</div>
        {l.lat != null && <a className="btn btn-ghost" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${l.lat}&mlon=${l.lng}#map=16/${l.lat}/${l.lng}`}><MapPin size={15} className="inline mr-1" />OpenStreetMap</a>}</div>))}</Panel>
    <div className="h-5" />
    <Panel title={`Billing · outstanding ${money(owed)}`}>{inv.rows.length === 0 ? <Empty text="No invoices." /> : (
      <table className="w-full text-sm"><thead className="text-left text-muted"><tr><th className="py-2">Invoice</th><th>Issued</th><th className="text-right">Total</th><th className="text-right">Paid</th><th>Status</th></tr></thead><tbody>
        {inv.rows.map((i: any) => (<tr key={i.id} className="border-t border-line"><td className="py-2 font-mono">{i.invoiceNo}</td><td>{dateOf(i.issuedAt)}</td><td className="text-right">{money(i.total)}</td><td className="text-right">{money(i.paidAmount)}</td><td><Pill tone={tone(i.status)}>{i.status}</Pill></td></tr>))}</tbody></table>)}
      {pay.rows.length > 0 && <div className="mt-3 text-xs text-muted">Payments: {pay.rows.map((p: any) => `${dateOf(p.receivedAt)} ${money(p.amount)} (${p.method})`).join(' · ')}</div>}</Panel>
    <div className="h-5" />
    <Panel title={`Support chats (${myTix.length})`} right={<Link to="/support" className="text-sm text-brand-2">Open Support</Link>}>{myTix.length === 0 ? <Empty text="No chats from this company." /> : myTix.map((t: any) => (
      <div key={t.id} className="flex justify-between border-t first:border-0 border-line py-2 text-sm"><span>{t.subject}</span><span className="text-muted">{when(tsMs(t.lastMessageAt))} <Pill tone={t.status === 'open' ? 'orange' : t.status === 'closed' ? 'grey' : 'green'}>{t.status}</Pill></span></div>))}</Panel>
    <div className="h-5" />
    <Panel title="Modules" right={<Link to="/modules" className="text-sm text-brand-2">Change</Link>}><div className="flex flex-wrap gap-2">{ERP_MODULES.map((m) => <Pill key={m} tone={enabled.includes(m) || ['dashboard', 'settings', 'backup'].includes(m) ? 'green' : 'grey'}>{m}</Pill>)}</div></Panel>
    {(role === 'superAdmin' || role === 'admin') && <><div className="h-5" /><Panel title="Recent activity">{act.rows.length === 0 ? <Empty text="Nothing recorded." /> : (<table className="w-full text-sm"><tbody>{act.rows.map((a: any) => <tr key={a.id} className="border-t first:border-0 border-line"><td className="py-1.5 whitespace-nowrap">{when(tsMs(a.createdAt))}</td><td className="px-3 font-mono">{a.action}</td><td className="text-muted">{a.adminEmail}</td></tr>)}</tbody></table>)}</Panel></>}
  </>);
}
