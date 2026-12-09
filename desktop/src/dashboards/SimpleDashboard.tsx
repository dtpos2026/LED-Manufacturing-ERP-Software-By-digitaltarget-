import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, Factory, Wallet, BarChart3, Zap, Box, FileText, TriangleAlert, Users, Truck } from 'lucide-react';
import type { DashboardRange } from '@shared/channels';
import { CountUp, Reveal } from '@/lib/anim';
import { num } from '@/lib/format';
import { PeriodSelect, Trend, useDashboard, ProductionStrip } from './common';

const Kpi = ({ label, value, fmt, icon: Icon, dark, i }: any) => (
  <Reveal i={i}><div className="card lift flex items-center gap-4 px-5 h-[130px]">
    <span className="h-[70px] w-[70px] rounded-full grid place-items-center text-white shrink-0" style={{ background: dark ? '#14161C' : 'var(--primary)', boxShadow: '0 6px 14px rgb(0 0 0 / .18)' }}><Icon size={34} strokeWidth={2} /></span>
    <div className="min-w-0"><div className="text-[20px] whitespace-nowrap">{label}</div><div className="text-[25px] font-extrabold leading-tight whitespace-nowrap"><CountUp value={value} format={fmt} /></div></div></div></Reveal>
);
const Tile = ({ to, label, icon: Icon, accent }: any) => (
  <Link to={to} className="lift rounded-2xl flex flex-col items-center justify-center gap-3 h-[112px] text-[19px] font-semibold" style={{ background: 'color-mix(in srgb, var(--text) 7%, var(--surface))', boxShadow: '0 6px 14px rgb(0 0 0 / .08)' }}>
    <span style={{ color: accent ? 'var(--primary)' : 'var(--text)' }}><Icon size={44} strokeWidth={1.8} /></span>{label}</Link>
);

export default function SimpleDashboard() {
  const [range, setRange] = useState<DashboardRange>('month');
  const { s, err, reload } = useDashboard(range);
  if (err) return <p className="text-red-600">Could not load dashboard: {err}</p>;
  if (!s) return <p className="text-muted">Loading…</p>;
  const pk = (n: number) => 'PKR ' + Math.round(n).toLocaleString('en-PK');
  const low = s.lowStock[0];
  
  const mon = (d: string) => new Date(d + 'T00:00:00Z').toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }) + Number(d.slice(8));
  return (<div className="flex flex-col h-full">
    <div className="grid grid-cols-4 gap-5 mb-6">
      <Kpi i={0} label="Sales Today" value={s.todaySales / 100} fmt={pk} icon={ShoppingCart} />
      <Kpi i={1} label="Purchases Today" value={s.todayPurchases / 100} fmt={pk} icon={ShoppingCart} dark />
      <Kpi i={2} label="Production Today" value={s.productionToday} fmt={(n: number) => `${num(Math.round(n))} Units`} icon={Factory} />
      <Kpi i={3} label="Cash Balance" value={s.cashBalance / 100} fmt={pk} icon={Wallet} dark />
    </div>
    <ProductionStrip s={s} reload={reload} />
    <div className="grid grid-cols-[1.55fr_1fr] gap-5 mb-6 flex-1 min-h-[330px]">
      <Reveal i={4} className="h-full"><section className="card px-6 py-5 h-full flex flex-col"><div className="flex items-center justify-between mb-2">
        <h2 className="flex items-center gap-3 font-extrabold text-[27px]"><span style={{ color: 'var(--primary)' }}><BarChart3 size={34} strokeWidth={3} /></span>Sales Overview</h2>
        <PeriodSelect value={range} onChange={setRange} className="bg-black/[.06] text-[17px] px-5 py-2" /></div>
        <div className="flex-1 min-h-[180px]"><Trend data={s.salesTrend} dataKey="amount" height="100%" fmt={pk} tick={(n) => (n === 0 ? '0' : Math.round(n / 100000) + 'K')} xFmt={mon} /></div></section></Reveal>
      <Reveal i={5} className="h-full"><section className="card px-6 py-5 h-full"><h2 className="flex items-center gap-3 font-extrabold text-[27px] mb-4"><span style={{ color: 'var(--primary)' }}><Zap size={32} fill="currentColor" /></span>Quick Actions</h2>
        <div className="grid grid-cols-2 gap-4"><Tile to="/sales" label="New Sale" icon={ShoppingCart} accent /><Tile to="/purchases" label="New Purchase" icon={Box} /><Tile to="/production" label="New Production" icon={Factory} /><Tile to="/reports" label="View Reports" icon={FileText} /></div></section></Reveal>
    </div>
    <div className="grid grid-cols-[1.2fr_1fr_1fr] gap-5">
      <Reveal i={6}><section className="card lift px-6 py-5 h-[150px]"><h2 className="flex items-center gap-4 font-extrabold text-[24px]"><span style={{ color: 'var(--primary)' }}><TriangleAlert size={40} fill="currentColor" className="[&>*]:stroke-white" /></span>Low Stock Alert</h2>
        <div className="flex items-center justify-between mt-4 text-[22px]">{low ? <><span>{low.name}</span><span className="font-bold pulse-text" style={{ color: '#E11D1D' }}>{num(low.qty)} pcs</span></> : <span className="text-muted text-base">All items above minimum stock</span>}</div></section></Reveal>
      {[{ t: 'Customers', n: s.totals.customers, l: 'Total Customers', I: Users }, { t: 'Suppliers', n: s.totals.suppliers, l: 'Total Suppliers', I: Truck }].map((x, k) => (
        <Reveal key={x.t} i={7 + k}><section className="card lift px-6 py-5 h-[150px] flex gap-5"><span className="h-[68px] w-[68px] rounded-full grid place-items-center shrink-0 bg-black/[.04]" style={{ color: 'var(--primary)', boxShadow: '0 4px 10px rgb(0 0 0 / .08)' }}><x.I size={40} fill="currentColor" /></span>
          <div><h2 className="font-extrabold text-[23px]">{x.t}</h2><div className="text-[38px] font-extrabold leading-tight"><CountUp value={x.n} format={(n) => String(Math.round(n))} /></div><div className="text-[18px] text-muted">{x.l}</div></div></section></Reveal>))}
    </div>
  </div>);
}
