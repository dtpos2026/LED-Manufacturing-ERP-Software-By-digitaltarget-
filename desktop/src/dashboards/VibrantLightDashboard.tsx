import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, Factory, Wallet, Home, BarChart3, FileText, TriangleAlert, Users, Truck, ArrowRight, ArrowUp } from 'lucide-react';
import type { DashboardRange } from '@shared/channels';
import { CountUp, Reveal } from '@/lib/anim';
import { num, shortDay } from '@/lib/format';
import { BulbPair, PartsArt } from '@/components/art';
import { lastN, MiniBars, PeriodSelect, StockList, Trend, TxTable, useDashboard, ProductionStrip } from './common';
import { useTheme } from '@/lib/theme';

const KpiCard = ({ label, value, fmt, change, icon: Icon, bars, i }: any) => (
  <Reveal i={i}><div className="card lift flex items-center gap-4 px-4 py-3 h-[90px]">
    <span className="h-[56px] w-[56px] rounded-full grid place-items-center text-white shrink-0" style={{ background: 'radial-gradient(circle at 30% 25%, color-mix(in srgb, var(--primary) 70%, white), var(--primary) 60%, color-mix(in srgb, var(--primary) 70%, black))', boxShadow: '0 6px 14px color-mix(in srgb, var(--primary) 40%, transparent)' }}><Icon size={28} strokeWidth={2.2} /></span>
    <div className="min-w-0"><div className="text-[16px] whitespace-nowrap">{label}</div><div className="text-[23px] font-extrabold leading-tight whitespace-nowrap"><CountUp value={value} format={fmt} /></div>
      {change != null && <div className={`${change >= 0 ? 'text-emerald-600' : 'text-red-600'} font-bold flex items-center gap-1 text-[16px]`}><ArrowUp size={15} strokeWidth={3} className={change < 0 ? 'rotate-180' : ''} />{change >= 0 ? '+' : ''}{change}%</div>}</div>
    {bars && <MiniBars values={bars} color="var(--primary)"  />}</div></Reveal>
);

function WarehouseCard({ title, to, children, i }: { title: string; to: string; children: React.ReactNode; i: number }) {
  return (
    <Reveal i={i}><section className="card overflow-hidden">
      <div className="h-[48px] flex items-center justify-between px-5 text-white" style={{ background: 'linear-gradient(180deg, color-mix(in srgb, var(--primary) 82%, white) -40%, var(--primary) 30%, color-mix(in srgb, var(--primary) 78%, black))' }}>
        <h2 className="flex items-center gap-3 font-bold text-[22px]"><Home size={30} fill="white" strokeWidth={1.5} />{title}</h2>
        <Link to={to} className="flex items-center gap-1.5 text-[15px] font-semibold rounded-full border border-white/70 px-4 py-1.5 hover:bg-white/15 transition">View Stock <ArrowRight size={16} /></Link></div>
      <div className="flex items-center gap-4 px-5 py-3 min-h-[118px]">{children}</div></section></Reveal>
  );
}

const DarkPanelHead = ({ icon: Icon, title, right }: { icon: any; title: string; right?: React.ReactNode }) => (
  <div className="h-[40px] flex items-center justify-between px-4 text-white rounded-t-[12px]" style={{ background: 'var(--sidebar)' }}>
    <h2 className="flex items-center gap-3 font-bold text-[20px]"><span style={{ color: 'var(--primary)' }}><Icon size={26} /></span>{title}</h2>{right}</div>
);

export default function VibrantLightDashboard() {
  const { theme } = useTheme();
  const [range, setRange] = useState<DashboardRange>('month');
  const { s, err, reload } = useDashboard(range);
  if (err) return <p className="text-red-600">Could not load dashboard: {err}</p>;
  if (!s) return <p className="text-muted">Loading…</p>;
  const lastUnits = s.salesUnitsTrend.at(-1)?.units ?? 0;
  const low = s.lowStock[0];
  return (<div className="flex flex-col h-full">
    <Reveal><h1 className="page-title flex items-center gap-3 text-[25px] font-extrabold mb-2"><BarChart3 size={30} style={{ color: 'var(--primary)' }} strokeWidth={3} />Dashboard Overview</h1></Reveal>
    <div className="grid grid-cols-4 gap-4 mb-2.5">
      <KpiCard i={0} label="Today's Sales" value={s.todaySales / 100} fmt={(n: number) => 'PKR ' + Math.round(n).toLocaleString('en-PK')} change={s.salesChangePct} icon={ShoppingCart} bars={lastN(s.salesTrend.map((d) => d.amount))} />
      <KpiCard i={1} label="Today's Purchases" value={s.todayPurchases / 100} fmt={(n: number) => 'PKR ' + Math.round(n).toLocaleString('en-PK')} change={s.purchasesChangePct} icon={ShoppingCart} bars={null} />
      <KpiCard i={2} label="Production Today" value={s.productionToday} fmt={(n: number) => `${num(Math.round(n))} Units`} change={null} icon={Factory} bars={lastN(s.productionTrend.map((d) => d.units))} />
      <KpiCard i={3} label="Net Cash Balance" value={s.cashBalance / 100} fmt={(n: number) => 'PKR ' + Math.round(n).toLocaleString('en-PK')} change={null} icon={Wallet} bars={null} />
    </div>
    <ProductionStrip s={s} reload={reload} />
    <div className="grid grid-cols-2 gap-4 mb-2.5">
      <WarehouseCard i={4} title="Assembly Unit Warehouse" to="/warehouses"><div className="bulb-float shrink-0"><PartsArt /></div><span className="self-stretch w-px bg-line" /><StockList rows={s.assembly} /></WarehouseCard>
      <WarehouseCard i={5} title="Trade Warehouse" to="/finished-stock"><div className="bulb-float shrink-0"><BulbPair label={theme.brandName} /></div><span className="self-stretch w-px bg-line" /><StockList rows={s.trade} /></WarehouseCard>
    </div>
    <div className="grid grid-cols-2 gap-4 mb-2.5 flex-1 min-h-[215px]">
      <Reveal i={6} className="h-full"><section className="card overflow-hidden flex flex-col h-full"><DarkPanelHead icon={BarChart3} title="Sales Performance" right={<PeriodSelect value={range} onChange={setRange} className="bg-white/10 border border-white/20 text-white" />} />
        <div className="px-3 pt-3 pb-1 flex-1 min-h-[120px]"><Trend height="100%" data={s.salesUnitsTrend} dataKey="units" fmt={(n) => `${num(n)} Units`} tick={(n) => num(n)} xFmt={shortDay} callout={`${num(lastUnits)} Units`} /></div></section></Reveal>
      <Reveal i={7} className="h-full"><section className="card overflow-hidden flex flex-col h-full"><DarkPanelHead icon={FileText} title="Recent Transactions" right={<Link to="/reports" className="flex items-center gap-1.5 font-semibold text-[15px]">View All <ArrowRight size={16} style={{ color: 'var(--primary)' }} /></Link>} />
        <div><TxTable s={s} headClass="table-head" /></div></section></Reveal>
    </div>
    <div className="grid grid-cols-3 gap-4">
      <Reveal i={8}><section className="card lift px-5 py-3 h-[96px]"><div className="flex items-center justify-between"><h2 className="flex items-center gap-3 font-bold text-[21px]"><TriangleAlert size={34} fill="var(--primary)" className="text-white" />Low Stock Alert</h2>
        <Link to="/warehouses" className="flex items-center gap-1 font-semibold text-[15px]">View All <ArrowRight size={15} style={{ color: 'var(--primary)' }} /></Link></div>
        <div className="border-t border-line mt-2 pt-2.5 flex items-center justify-between text-[16px]">{low ? <><span>{low.name} - Current Stock: {num(low.qty)} pcs</span><span className="text-white text-[14px] font-semibold rounded-full px-5 py-0.5 pulse-dot" style={{ background: '#E53935' }}>Low</span></> : <span className="text-muted">All items above minimum stock</span>}</div></section></Reveal>
      {[{ t: 'Customer Receivables', I: Users, a: s.receivables, l: 'Customers' }, { t: 'Supplier Payables', I: Truck, a: s.payables, l: 'Suppliers' }].map((x, k) => (
        <Reveal key={x.t} i={9 + k}><section className="card lift px-5 py-3 h-[96px] relative"><h2 className="flex items-center gap-3 font-bold text-[19px]"><span style={{ color: 'var(--primary)' }}><x.I size={30} fill="currentColor" /></span>{x.t}</h2>
          <div className="flex items-center gap-5 mt-2"><div className="text-[29px] font-extrabold"><CountUp value={x.a.total / 100} format={(n) => 'PKR ' + Math.round(n).toLocaleString('en-PK')} /></div><span className="h-10 w-px bg-line" />
            <div className="leading-tight"><div className="text-[26px] font-bold">{x.a.parties}</div><div className="text-sm">{x.l}</div></div>
            <Link to={k ? '/suppliers' : '/customers'} className="absolute right-4 top-6 text-[13px] font-semibold rounded-lg border border-line px-3 py-1 hover:bg-primary hover:text-white transition flex items-center gap-1">View Details <ArrowRight size={13} /></Link></div></section></Reveal>))}
    </div>
  </div>);
}
