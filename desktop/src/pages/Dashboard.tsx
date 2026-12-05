import { useEffect, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ShoppingCart, ShoppingBag, Factory, Wallet, Warehouse, AlertTriangle, ListChecks, Users, Truck, BarChart3, PackagePlus, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { call, type DashboardSummary } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { pkr, num, shortDay, longDate } from '@/lib/format';
import { Kpi, Panel, StockBar, TypeBadge, PageTitle } from '@/components/ui';

function Trend({ data, dataKey, fmt }: { data: Record<string, any>[]; dataKey: string; fmt: (n: number) => string }) {
  return (
    <ResponsiveContainer width="100%" height={210}>
      <AreaChart data={data} margin={{ left: 0, right: 12, top: 8 }}>
        <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0.02} /></linearGradient></defs>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        <XAxis dataKey="day" tickFormatter={shortDay} tick={{ fontSize: 12, fill: 'var(--muted)' }} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={(v) => (dataKey === 'amount' ? Math.round(v / 100000) + 'K' : v)} tick={{ fontSize: 12, fill: 'var(--muted)' }} axisLine={false} tickLine={false} width={48} />
        <Tooltip formatter={(v) => fmt(Number(v))} labelFormatter={(l) => longDate(String(l))} contentStyle={{ borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)' }} />
        <Area type="monotone" dataKey={dataKey} stroke="var(--primary)" strokeWidth={2.5} fill="url(#g)" dot={{ r: 4, fill: 'var(--primary)' }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function WarehousePanel({ title, rows, to }: { title: string; rows: DashboardSummary['assembly']; to: string }) {
  return (
    <Panel title={title} icon={Warehouse} action={<Link to={to} className="text-xs font-semibold rounded-full border border-white/60 px-3 py-1">View Stock →</Link>}>
      {rows.length === 0 ? <p className="text-sm text-muted">No items yet.</p> : (
        <div className="divide-y divide-line">{rows.map((r) => (
          <div key={r.name} className="flex items-center gap-4 py-2.5 text-sm"><span className="flex-1 font-medium">{r.name}</span>
            <span className="w-28 text-right tabular-nums">{num(r.qty)} {r.unit}</span><StockBar qty={r.qty} min={r.min} /></div>))}</div>)}
    </Panel>
  );
}

function LowStock({ rows }: { rows: DashboardSummary['lowStock'] }) {
  return (
    <Panel title="Low Stock Alerts" icon={AlertTriangle}>
      {rows.length === 0 ? <p className="text-sm text-muted">All items are above minimum stock.</p> : (
        <table className="w-full text-sm"><thead><tr className="text-left text-muted text-xs"><th className="pb-2">Item</th><th>Current</th><th>Minimum</th><th>Status</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.name} className="border-t border-line"><td className="py-2 font-medium">{r.name}</td><td>{num(r.qty)}</td><td>{num(r.min)}</td>
            <td><span className="text-white text-xs font-semibold bg-red-600 rounded px-2 py-0.5">Low</span></td></tr>)}</tbody></table>)}
    </Panel>
  );
}

function Balances({ s }: { s: DashboardSummary }) {
  const Box = ({ title, icon, total, n, label }: { title: string; icon: any; total: number; n: number; label: string }) => (
    <Panel title={title} icon={icon}><div className="flex items-center gap-6"><div><div className="text-2xl font-extrabold">{pkr(total)}</div><div className="text-xs text-muted">Total Outstanding</div></div>
      <div className="h-10 w-px bg-line" /><div><div className="text-2xl font-extrabold">{n}</div><div className="text-xs text-muted">{label}</div></div></div></Panel>);
  return <><Box title="Customer Receivables" icon={Users} total={s.receivables.total} n={s.receivables.parties} label="Customers" />
    <Box title="Supplier Payables" icon={Truck} total={s.payables.total} n={s.payables.parties} label="Suppliers" /></>;
}

export default function Dashboard() {
  const { theme } = useTheme();
  const [s, setS] = useState<DashboardSummary | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { call<DashboardSummary>('dashboard:summary').then(setS).catch((e) => setErr(e.message)); }, []);
  if (err) return <p className="text-red-600">Could not load dashboard: {err}</p>;
  if (!s) return <p className="text-muted">Loading…</p>;

  const kpis = (
    <div className="grid grid-cols-4 gap-5 mb-6">
      <Kpi label="Today's Sales" value={pkr(s.todaySales)} change={s.salesChangePct} icon={ShoppingCart} />
      <Kpi label="Today's Purchases" value={pkr(s.todayPurchases)} change={s.purchasesChangePct} icon={ShoppingBag} />
      <Kpi label="Production Today" value={`${num(s.productionToday)} Units`} icon={Factory} />
      <Kpi label="Net Cash Balance" value={pkr(s.cashBalance)} icon={Wallet} />
    </div>);

  if (theme.dashboardLayout === 'simple') {
    return (<>
      <PageTitle title="Dashboard" sub={`Welcome to ${theme.appName}`} />{kpis}
      <div className="grid grid-cols-3 gap-5 mb-6">
        <Panel title="Sales Overview" icon={BarChart3} className="col-span-2"><Trend data={s.salesTrend} dataKey="amount" fmt={pkr} /></Panel>
        <Panel title="Quick Actions" icon={ListChecks}><div className="grid grid-cols-2 gap-3">
          {[['New Sale', '/sales', ShoppingCart], ['New Purchase', '/purchases', PackagePlus], ['New Production', '/production', Factory], ['View Reports', '/reports', FileText]].map(([l, to, I]: any) =>
            <Link key={l} to={to} className="rounded-xl bg-app border border-line p-4 flex flex-col items-center gap-2 text-sm font-semibold hover:border-primary"><I size={26} className="text-primary" />{l}</Link>)}</div></Panel>
      </div>
      <div className="grid grid-cols-3 gap-5"><LowStock rows={s.lowStock} />
        <Panel title="Customers" icon={Users}><div className="text-3xl font-extrabold">{s.totals.customers}</div><div className="text-sm text-muted">Total Customers</div></Panel>
        <Panel title="Suppliers" icon={Truck}><div className="text-3xl font-extrabold">{s.totals.suppliers}</div><div className="text-sm text-muted">Total Suppliers</div></Panel></div>
    </>);
  }

  return (<>
    <PageTitle title="Business Overview" />{kpis}
    <div className="grid grid-cols-2 gap-5 mb-6">
      <WarehousePanel title="Assembly Unit Warehouse" rows={s.assembly} to="/warehouses" />
      <WarehousePanel title="Trade Warehouse" rows={s.trade} to="/finished-stock" />
    </div>
    <div className="grid grid-cols-2 gap-5 mb-6">
      <Panel title="Production Performance" icon={BarChart3}><Trend data={s.productionTrend} dataKey="units" fmt={(n) => `${num(n)} Units`} /></Panel>
      <Panel title="Recent Transactions" icon={ListChecks}>
        {s.recent.length === 0 ? <p className="text-sm text-muted">No transactions yet.</p> :
          <table className="w-full text-sm"><thead className="table-head"><tr className="text-left"><th className="p-2">Date</th><th>Type</th><th>Description</th><th className="text-right pr-2">Amount (PKR)</th></tr></thead>
            <tbody>{s.recent.map((r, i) => <tr key={i} className="border-t border-line"><td className="p-2 whitespace-nowrap">{longDate(r.date)}</td><td><TypeBadge t={r.type} /></td><td>{r.description}</td>
              <td className="text-right pr-2 tabular-nums">{r.amount == null ? '-' : Math.round(r.amount / 100).toLocaleString('en-PK')}</td></tr>)}</tbody></table>}
      </Panel>
    </div>
    <div className="grid grid-cols-3 gap-5"><LowStock rows={s.lowStock} /><Balances s={s} /></div>
  </>);
}
