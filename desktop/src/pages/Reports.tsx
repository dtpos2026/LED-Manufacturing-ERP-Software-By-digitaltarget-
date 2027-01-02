import { useUiMode, ADVANCED_REPORTS } from '@/lib/prefs';
import { useMemo, useState } from 'react';
import { PageTitle } from '@/components/ui';
import { Btn, Inp, Sel, Table, Toolbar, DateRange, Stat, useQuery, rs, qty, iso, monthStart, statusChip } from '@/components/kit';
import { PrintBar } from '@/components/PrintBar';
import { longDate } from '@/lib/format';
import { useTheme } from '@/lib/theme';

type T = 'text' | 'money' | 'qty' | 'date' | 'status';
interface Def { id: string; label: string; ch: string; group: string; range?: 'period' | 'asof'; filters?: ('product' | 'customer' | 'supplier' | 'item')[]; cols: [string, string, T?][]; sum?: string[] }
const REPORTS: Def[] = [
  { id: 'sales', label: 'Sales report', group: 'Sales', ch: 'reports:sales', range: 'period', filters: ['product', 'customer'], sum: ['amount', 'profit'], cols: [['date', 'Date', 'date'], ['invoice_no', 'Invoice'], ['customer', 'Customer'], ['product', 'Product'], ['qty', 'Qty', 'qty'], ['rate', 'Rate', 'money'], ['discount', 'Discount', 'money'], ['amount', 'Amount', 'money'], ['profit', 'Gross profit', 'money'], ['status', 'Status', 'status']] },
  { id: 'purchases', label: 'Purchase report', group: 'Purchases', ch: 'reports:purchases', range: 'period', filters: ['item', 'supplier'], sum: ['amount', 'total'], cols: [['date', 'Date', 'date'], ['invoice_no', 'Invoice'], ['supplier', 'Supplier'], ['item', 'Material'], ['qty', 'Qty', 'qty'], ['rate', 'Rate', 'money'], ['amount', 'Amount', 'money'], ['freight_alloc', 'Freight share', 'money'], ['total', 'With freight', 'money'], ['status', 'Status', 'status']] },
  { id: 'production', label: 'Production report', group: 'Production', ch: 'reports:production', range: 'period', filters: ['product'], sum: ['total_cost', 'wastage'], cols: [['date', 'Date', 'date'], ['order_no', 'Order'], ['batch_no', 'Batch'], ['product', 'Product'], ['qty', 'Qty', 'qty'], ['material', 'Material', 'money'], ['labour', 'Labour', 'money'], ['other', 'Other', 'money'], ['wastage', 'Wastage', 'money'], ['total_cost', 'Total cost', 'money'], ['unit_cost', 'Cost / bulb', 'money']] },
  { id: 'wastage', label: 'Wastage report', group: 'Production', ch: 'reports:wastage', range: 'period', sum: ['cost'], cols: [['date', 'Date', 'date'], ['order_no', 'Order'], ['batch_no', 'Batch'], ['item', 'Material'], ['required_qty', 'Required', 'qty'], ['actual_qty', 'Used', 'qty'], ['wastage_qty', 'Wastage', 'qty'], ['cost', 'Cost', 'money']] },
  { id: 'inventory', label: 'Inventory valuation', group: 'Stock', ch: 'reports:inventory', sum: ['value'], cols: [['warehouse', 'Warehouse'], ['sku', 'Code'], ['name', 'Item'], ['qty', 'Qty', 'qty'], ['avg_cost', 'Avg cost', 'money'], ['value', 'Value', 'money']] },
  { id: 'low', label: 'Low stock', group: 'Stock', ch: 'reports:lowStock', cols: [['sku', 'Code'], ['name', 'Item'], ['qty', 'In stock', 'qty'], ['min_stock', 'Minimum', 'qty']] },
  { id: 'defective', label: 'Defective stock', group: 'Stock', ch: 'reports:defective', cols: [['sku', 'Code'], ['name', 'Product'], ['qty', 'Qty', 'qty']] },
  { id: 'recv', label: 'Receivables (customers)', group: 'Accounts', ch: 'reports:receivables', sum: ['balance', 'advance'], cols: [['code', 'Code'], ['name', 'Customer'], ['phone', 'Phone'], ['balance', 'Owes us', 'money'], ['advance', 'Advance received', 'money']] },
  { id: 'pay', label: 'Payables (suppliers)', group: 'Accounts', ch: 'reports:payables', sum: ['balance', 'advance'], cols: [['code', 'Code'], ['name', 'Supplier'], ['phone', 'Phone'], ['balance', 'We owe', 'money'], ['advance', 'Advance paid', 'money']] },
  { id: 'pl', label: 'Profit & Loss', group: 'Accounts', ch: 'reports:profitLoss', range: 'period', cols: [] },
  { id: 'bs', label: 'Balance sheet', group: 'Accounts', ch: 'reports:balanceSheet', range: 'asof', cols: [] },
];
const cell = (v: unknown, t?: T) => v == null ? '' : t === 'money' ? rs(Number(v)) : t === 'qty' ? qty(Number(v)) : t === 'date' ? longDate(String(v)) : t === 'status' ? statusChip(String(v)) : String(v);

export default function Reports() {
  const [id0, setId] = useState('sales'); const { simple: simple0 } = useUiMode(); const id = simple0 && ADVANCED_REPORTS.includes(id0) ? 'sales' : id0; const def = REPORTS.find((r) => r.id === id)!; const { theme } = useTheme();
  const [from, setFrom] = useState(monthStart()), [to, setTo] = useState(iso()), [asOf, setAsOf] = useState(iso()); const [f, setF] = useState<Record<string, number>>({});
  const prods = useQuery<{ id: number; name: string }[]>('items:list', { type: 'FINISHED' }), mats = useQuery<{ id: number; name: string }[]>('items:list', { type: 'MATERIAL' }), custs = useQuery<{ id: number; name: string }[]>('customers:list'), sups = useQuery<{ id: number; name: string }[]>('suppliers:list');
  const payload = useMemo(() => ({ from, to, asOf, productId: f.product || undefined, customerId: f.customer || undefined, supplierId: f.supplier || undefined, itemId: f.item || undefined }), [from, to, asOf, f]);
  const q = useQuery<any>(def.ch, payload); const rows: any[] = Array.isArray(q.data) ? q.data : [], counted = rows.filter((r) => r.status !== 'REVERSED');   // a reversed document is listed but never added up
  const opts = { product: prods.data, customer: custs.data, supplier: sups.data, item: mats.data } as Record<string, { id: number; name: string }[] | undefined>;
  const { simple } = useUiMode(); const shown = simple ? REPORTS.filter((r) => !ADVANCED_REPORTS.includes(r.id)) : REPORTS; const groups = [...new Set(shown.map((r) => r.group))];
  return (<><PageTitle title="Reports" sub="Choose a report, filter by date or product, then print or save as PDF." />
    <div className="grid grid-cols-[230px_1fr] gap-5"><div className="card p-2 self-start no-print">{groups.map((g) => <div key={g} className="mb-2"><div className="px-3 py-1 text-[11px] font-bold uppercase text-muted">{g}</div>{shown.filter((r) => r.group === g).map((r) => <button key={r.id} onClick={() => { setId(r.id); setF({}); }} className={`w-full text-left px-3 py-1.5 rounded-lg text-sm ${id === r.id ? 'bg-primary text-white font-semibold' : 'hover:bg-black/5'}`}>{r.label}</button>)}</div>)}</div>
      <div><Toolbar>{def.range === 'period' && <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />}{def.range === 'asof' && <><span className="text-sm text-muted">As of</span><Inp type="date" style={{ width: 160 }} value={asOf} onChange={(e) => setAsOf(e.target.value)} /></>}
        {def.filters?.map((k) => <Sel key={k} style={{ width: 200 }} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })}><option value="">All {k === 'item' ? 'materials' : k + 's'}</option>{opts[k]?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Sel>)}<div className="flex-1" /><PrintBar name={def.label.replace(/\s+/g, '-')} sub={def.range === 'period' ? `${longDate(from)} to ${longDate(to)}` : def.range === 'asof' ? `As of ${longDate(asOf)}` : longDate(iso())} /></Toolbar>
        <div className="print-area"><div className="hidden print:block mb-3"><div className="text-xl font-black" style={{ color: theme.primary }}>{theme.appName}</div><div className="font-bold">{def.label}</div><div className="text-xs">{def.range === 'period' ? `${longDate(from)} to ${longDate(to)}` : def.range === 'asof' ? `As of ${longDate(asOf)}` : longDate(iso())}</div></div>
          {q.error ? <div className="text-red-600">{q.error}</div> : id === 'pl' ? <PL d={q.data} /> : id === 'bs' ? <BS d={q.data} /> : <>
            {def.sum && <div className="grid grid-cols-4 gap-3 mb-3 no-print">{def.sum.map((k) => { const c = def.cols.find((x) => x[0] === k)!; return <Stat key={k} label={`Total ${c[1].toLowerCase()}`} value={rs(counted.reduce((s, r) => s + (r[k] ?? 0), 0))} />; })}<Stat label="Rows" value={rows.length} /></div>}
            <Table<any> dense rows={rows} empty={q.loading ? 'Loading…' : 'No data for these filters.'} cols={def.cols.map(([k, h, t]) => ({ h, right: t === 'money' || t === 'qty', r: (r: any) => cell(r[k], t) }))}
              foot={def.sum && rows.length > 0 ? <tr>{def.cols.map(([k, , t], i) => <td key={k} className={`px-3 py-2 font-bold ${t === 'money' ? 'r' : ''}`}>{i === 0 ? 'Total' : def.sum!.includes(k) ? rs(counted.reduce((s, r) => s + (r[k] ?? 0), 0)) : ''}</td>)}</tr> : undefined} /></>}</div></div></div></>);
}
const Line = ({ l, v, b, red }: { l: string; v: number; b?: boolean; red?: boolean }) => <div className={`flex justify-between py-1.5 border-b border-line text-sm ${b ? 'font-extrabold text-base' : ''} ${red && v < 0 ? 'text-red-600' : ''}`}><span>{l}</span><span className="tabular-nums">{rs(v)}</span></div>;
function PL({ d }: { d?: any }) {
  if (!d || !Array.isArray(d.revenue)) return <div className="text-muted">Loading…</div>;   // d can still be the previous report's rows for a moment
  return <div className="card p-6 max-w-2xl"><div className="font-bold mb-1">Revenue</div>{d.revenue.map((r: any) => <Line key={r.code} l={r.name} v={r.amount} />)}<Line b l="Net sales" v={d.netSales} />
    <div className="font-bold mt-4 mb-1">Cost of sales</div>{d.costOfSales.map((r: any) => <Line key={r.code} l={r.name} v={r.amount} />)}<Line b l="Gross profit" v={d.grossProfit} red />
    <div className="font-bold mt-4 mb-1">Operating expenses</div>{d.expenses.map((r: any) => <Line key={r.code} l={r.name} v={r.amount} />)}{d.inBulbs !== 0 ? <><Line b l="Expenses booked" v={d.grossExpenses} /><Line l="Less: already counted in the cost of the bulbs" v={-d.inBulbs} /><Line b l="Expenses charged to this period" v={d.totalExpenses} /></> : <Line b l="Total expenses" v={d.totalExpenses} />}
    <div className="mt-3 pt-2 border-t-2 border-ink"><Line b red l="Net profit / (loss)" v={d.netProfit} /></div>
    {d.unrecorded > 0 && <p className="text-xs mt-3 p-2 rounded bg-amber-50 text-amber-900">The cost of the bulbs includes PKR {rs(d.unrecorded)} of labour / freight / overhead (from the BOM) that has not been entered in Expenses yet. It is already deducted in the cost of the bulbs and is not counted as profit. When you pay it, enter it in Expenses (labour as “Labour Expense”); it will not be deducted twice.</p>}</div>;
}
function BS({ d }: { d?: any }) {
  if (!d || !Array.isArray(d.assets)) return <div className="text-muted">Loading…</div>; const sec = (t: string, a: any[]) => <><div className="font-bold mt-3 mb-1">{t}</div>{a.map((r) => <Line key={r.code} l={r.name} v={r.amount} />)}</>;
  return <div className="grid grid-cols-2 gap-6"><div className="card p-6">{sec('Assets', d.assets)}<Line b l="Total assets" v={d.totalAssets} /></div>
    <div className="card p-6">{sec('Liabilities', d.liabilities)}<Line b l="Total liabilities" v={d.totalLiabilities} />{sec('Equity', d.equity)}<Line l="Current period earnings" v={d.currentEarnings} /><Line b l="Total equity" v={d.totalEquity} />
      <div className={`mt-3 text-sm font-bold ${d.balanced ? 'text-emerald-600' : 'text-red-600'}`}>{d.balanced ? '✓ Assets = Liabilities + Equity' : '✗ Not balanced'}</div></div></div>;
}
export { Btn };
