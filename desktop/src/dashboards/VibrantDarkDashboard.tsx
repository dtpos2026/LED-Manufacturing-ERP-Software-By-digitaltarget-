import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, ShoppingBasket, Factory, Wallet, Home, BarChart3, FileText, TriangleAlert, Users, Truck, ArrowRight, ArrowUp, CalendarDays, ChevronDown, Plus } from 'lucide-react';
import type { DashboardRange } from '@shared/channels';
import { CountUp, Reveal } from '@/lib/anim';
import { num, shortDay, longDate } from '@/lib/format';
import { BulbPair, PartsArt } from '@/components/art';
import { lastN, MiniBars, PeriodSelect, StockList, Trend, TxTable, useDashboard, ProductionStrip } from './common';
import { useTheme } from '@/lib/theme';

const KpiCard = ({ label, value, fmt, change, icon: Icon, bars, i }: any) => (
  <Reveal i={i}><div className="card lift flex items-center gap-4 px-5 py-2.5 h-[80px] border-l-[5px]" style={{ borderLeftColor: 'var(--primary)' }}>
    <Icon size={44} strokeWidth={1.6} className="shrink-0" />
    <div className="min-w-0"><div className="text-[15px] whitespace-nowrap">{label}</div><div className="text-[25px] font-extrabold leading-tight whitespace-nowrap"><CountUp value={value} format={fmt} /></div>
      {change != null && <div className="font-semibold flex items-center gap-1 text-[15px]" style={{ color: change >= 0 ? '#3DDC84' : '#FF6B6B' }}><ArrowUp size={14} strokeWidth={3} className={change < 0 ? 'rotate-180' : ''} />{change >= 0 ? '+' : ''}{change}%</div>}</div>
    {bars && <MiniBars values={bars} color="#4a4a4a"  />}</div></Reveal>
);

function Warehouse({ title, sub, to, children, i }: { title: string; sub: string; to: string; children: React.ReactNode; i: number }) {
  return (
    <Reveal i={i}><section className="card overflow-hidden">
      <div className="h-[46px] flex items-center justify-between px-5 text-white" style={{ background: 'var(--primary)' }}>
        <h2 className="flex items-center gap-3 font-bold text-[21px]"><Home size={29} strokeWidth={1.8} />{title}</h2><Link to={to} className="font-semibold text-[16px] hover:underline">{sub}</Link></div>
      <div className="flex items-center gap-4 px-5 py-3 min-h-[110px]">{children}</div></section></Reveal>
  );
}
const Head = ({ icon: Icon, title, right }: { icon: any; title: string; right?: React.ReactNode }) => (
  <div className="h-[42px] flex items-center justify-between px-4 border-b border-line"><h2 className="flex items-center gap-3 font-bold text-[20px]"><span style={{ color: 'var(--primary)' }}><Icon size={27} /></span>{title}</h2>{right}</div>
);

export default function VibrantDarkDashboard() {
  const { theme } = useTheme();
  const [range, setRange] = useState<DashboardRange>('month');
  const [menu, setMenu] = useState(false);
  const { s, err, reload } = useDashboard(range);
  if (err) return <p className="text-red-600">Could not load dashboard: {err}</p>;
  if (!s) return <p className="text-muted">Loading…</p>;
  const pk = (n: number) => 'PKR ' + Math.round(n).toLocaleString('en-PK');
  const lastUnits = s.productionTrend.at(-1)?.units ?? 0;
  return (<div className="flex flex-col h-full">
    <Reveal className="relative z-40"><div className="flex items-center justify-between mb-2.5">
      <h1 className="page-title flex items-center gap-3 text-[28px] font-extrabold"><Home size={32} fill="currentColor" strokeWidth={1.5} />Business Overview</h1>
      <div className="flex items-center gap-3 relative">
        <div className="card flex items-center gap-3 px-4 h-11 text-[15px]"><CalendarDays size={20} />{longDate(s.rangeStart)} &nbsp;–&nbsp; {longDate(s.today)}<ChevronDown size={16} /></div>
        <button onClick={() => setMenu(!menu)} className="flex items-center gap-2 h-11 px-5 rounded-lg text-white font-semibold text-[15px] hover:brightness-110 transition" style={{ background: 'var(--primary)' }}><Plus size={20} />New Transaction</button>
        {menu && <><div className="fixed inset-0 z-40" onClick={() => setMenu(false)} /><div className="absolute right-0 top-12 z-50 card py-1 min-w-[190px] shadow-2xl">{[['New Sale', '/sales'], ['New Purchase', '/purchases'], ['New Production', '/production']].map(([l, to]) => <Link key={to} to={to} onClick={() => setMenu(false)} className="block px-4 py-2 text-sm font-medium hover:bg-primary/15">{l}</Link>)}</div></>}
      </div></div></Reveal>
    <div className="grid grid-cols-4 gap-4 mb-2.5">
      <KpiCard i={0} label="Today's Sales" value={s.todaySales / 100} fmt={pk} change={s.salesChangePct} icon={ShoppingCart} bars={lastN(s.salesTrend.map((d) => d.amount))} />
      <KpiCard i={1} label="Today's Purchases" value={s.todayPurchases / 100} fmt={pk} change={s.purchasesChangePct} icon={ShoppingBasket} bars={null} />
      <KpiCard i={2} label="Production Today" value={s.productionToday} fmt={(n: number) => `${num(Math.round(n))} Units`} change={null} icon={Factory} bars={lastN(s.productionTrend.map((d) => d.units))} />
      <KpiCard i={3} label="Net Cash Balance" value={s.cashBalance / 100} fmt={pk} change={null} icon={Wallet} bars={null} />
    </div>
    <ProductionStrip s={s} reload={reload} />
    <div className="grid grid-cols-2 gap-4 mb-2.5">
      <Warehouse i={4} title="Assembly Unit Warehouse" sub="Raw Materials" to="/warehouses"><div className="bulb-float shrink-0"><PartsArt /></div><span className="self-stretch w-px bg-line" /><StockList rows={s.assembly} /></Warehouse>
      <Warehouse i={5} title="Trade Warehouse" sub="Finished Goods" to="/finished-stock"><div className="bulb-float shrink-0"><BulbPair label={theme.brandName} /></div><span className="self-stretch w-px bg-line" /><StockList rows={s.trade} /></Warehouse>
    </div>
    <div className="grid grid-cols-2 gap-4 mb-2.5 flex-1 min-h-[215px]">
      <Reveal i={6} className="h-full"><section className="card overflow-hidden flex flex-col h-full"><Head icon={BarChart3} title="Production Performance" right={<PeriodSelect value={range} onChange={setRange} className="border border-line" />} />
        <div className="px-3 pt-3 flex-1 min-h-[120px]"><Trend height="100%" data={s.productionTrend} dataKey="units" fmt={(n) => `${num(n)} Units`} tick={(n) => num(n)} xFmt={shortDay} callout={`${num(lastUnits)} Units`} calloutDark /></div></section></Reveal>
      <Reveal i={7} className="h-full"><section className="card overflow-hidden"><Head icon={FileText} title="Recent Transactions" right={<Link to="/reports" className="flex items-center gap-1.5 font-semibold text-[15px]" style={{ color: 'var(--primary)' }}>View All <ArrowRight size={16} /></Link>} />
        <TxTable s={s} /></section></Reveal>
    </div>
    <div className="grid grid-cols-[1fr_1.05fr_1.05fr] gap-4">
      <Reveal i={8}><section className="card overflow-hidden h-[132px]"><Head icon={TriangleAlert} title="Low Stock Alerts" right={<Link to="/warehouses" className="flex items-center gap-1 font-semibold text-[15px]">View All <ArrowRight size={15} /></Link>} />
        <table className="w-full text-[13.5px] leading-tight"><thead><tr className="text-left text-muted"><th className="px-4 py-1 font-semibold">Item</th><th>Current Stock</th><th>Minimum</th><th>Status</th></tr></thead>
          <tbody>{s.lowStock.slice(0, 3).map((r) => <tr key={r.name}><td className="px-4 py-[2px] whitespace-nowrap">{r.name}</td><td>{num(r.qty)}</td><td>{num(r.min)}</td><td><span className="text-white text-xs font-bold rounded px-2 py-0.5 bg-red-600">Low</span></td></tr>)}</tbody></table></section></Reveal>
      {[{ t: 'Customer Receivables', I: Users, a: s.receivables, l: 'Customers', sub: 'Total Outstanding', to: '/customers' }, { t: 'Supplier Payables', I: Truck, a: s.payables, l: 'Suppliers', sub: 'Total Payable', to: '/suppliers' }].map((x, k) => (
        <Reveal key={x.t} i={9 + k}><section className="card overflow-hidden h-[132px]"><Head icon={x.I} title={x.t} />
          <div className="flex items-center gap-4 px-4 pt-3.5"><div><div className="text-[22px] font-extrabold whitespace-nowrap"><CountUp value={x.a.total / 100} format={pk} /></div><div className="text-[13px] text-muted whitespace-nowrap">{x.sub}</div></div><span className="h-12 w-px bg-line" />
            <div className="text-center leading-tight"><div className="text-[24px] font-bold">{x.a.parties}</div><div className="text-[13px] text-muted">{x.l}</div></div>
            <Link to={x.to} className="ml-auto rounded-lg border px-2.5 py-1.5 text-[13px] font-semibold flex items-center gap-1 whitespace-nowrap hover:bg-primary hover:text-white transition" style={{ borderColor: 'var(--primary)', color: 'var(--primary)' }}>View Details <ArrowRight size={14} /></Link></div></section></Reveal>))}
    </div>
  </div>);
}
