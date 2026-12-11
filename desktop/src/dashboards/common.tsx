import { useUiMode } from '@/lib/prefs';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChevronDown } from 'lucide-react';
import { call } from '@/lib/api';
import type { DashboardRange, DashboardSummary, StockRow } from '@shared/channels';
import { useMounted } from '@/lib/anim';
import { longDate } from '@/lib/format';

export function useDashboard(range: DashboardRange) {
  const [s, setS] = useState<DashboardSummary | null>(null);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => { call<DashboardSummary>('dashboard:summary', { range }).then(setS).catch((e) => setErr(String(e.message))); }, [range, tick]);
  return { s, err, reload: () => setTick((t) => t + 1) };
}

const OPTIONS: { v: DashboardRange; label: string }[] = [{ v: 'month', label: 'This Month' }, { v: 'week', label: 'Last 7 Days' }];
export function PeriodSelect({ value, onChange, className = '' }: { value: DashboardRange; onChange: (r: DashboardRange) => void; className?: string }) {
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const f = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false); document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f); }, []);
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-[15px] font-medium ${className}`}>{OPTIONS.find((o) => o.v === value)!.label}<ChevronDown size={16} className={`transition ${open ? 'rotate-180' : ''}`} /></button>
      {open && <div className="absolute right-0 mt-1 z-20 min-w-[150px] rounded-lg bg-surface border border-line shadow-xl py-1 text-sm text-ink pop" style={{ animationDelay: '0s' }}>
        {OPTIONS.map((o) => <button key={o.v} onClick={() => { onChange(o.v); setOpen(false); }} className={`block w-full text-left px-4 py-2 hover:bg-primary/10 ${o.v === value ? 'font-bold text-primary' : ''}`}>{o.label}</button>)}</div>}
    </div>
  );
}

/** Chart ceiling = 4 equal steps of a "nice" size (1, 2, 2.5, 5 x 10^k), e.g. 248K -> 0/100K/200K/300K. */
const niceMax = (m: number) => {
  if (m <= 0) return 4;
  const p = Math.pow(10, Math.floor(Math.log10(m / 4)));
  for (const k of [1, 2, 2.5, 5, 10]) if (k * p * 4 >= m) return k * p * 4;
  return 10 * p * 4;
};

/** Area chart that animates its line, with an optional value callout on the latest point. */
export function Trend({ data, dataKey, fmt, tick, xFmt, callout, height = 190, calloutDark }: {
  data: Record<string, any>[]; dataKey: string; fmt: (n: number) => string; tick: (n: number) => string; xFmt: (d: string) => string; callout?: string; height?: number | `${number}%`; calloutDark?: boolean;
}) {
  const max = niceMax(Math.max(...data.map((d) => d[dataKey]), 0)), step = max / 4;
  const ticks = [0, 1, 2, 3, 4].map((i) => i * step);
  const last = data.length - 1;
  const dot = (p: any) => {
    const { cx, cy, index } = p; if (cx == null) return <g key={index} />;
    return (<g key={index}><circle cx={cx} cy={cy} r={5.5} fill="var(--primary)" stroke="var(--surface)" strokeWidth={2} />
      {callout && index === last && <g className="pop"><rect x={cx - 108} y={cy - 38} width={100} height={28} rx={7} fill={calloutDark ? 'var(--sidebar)' : 'var(--primary)'} stroke={calloutDark ? 'var(--primary)' : 'none'} />
        <text x={cx - 58} y={cy - 19} textAnchor="middle" fill="#fff" fontSize={14} fontWeight={700}>{callout}</text></g>}</g>);
  };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ left: 0, right: 14, top: 14, bottom: 0 }}>
        <defs><linearGradient id="areaG" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.38} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0.03} /></linearGradient></defs>
        <CartesianGrid stroke="var(--line)" />
        <XAxis dataKey="day" tickFormatter={xFmt} tick={{ fontSize: 13, fill: 'var(--text)' }} axisLine={{ stroke: 'var(--muted)' }} tickLine />
        <YAxis ticks={ticks} domain={[0, max]} tickFormatter={tick} tick={{ fontSize: 13, fill: 'var(--text)' }} axisLine={{ stroke: 'var(--muted)' }} tickLine width={52} />
        <Tooltip formatter={(v) => fmt(Number(v))} labelFormatter={(l) => longDate(String(l))} contentStyle={{ borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--text)' }} />
        <Area type="linear" dataKey={dataKey} stroke="var(--primary)" strokeWidth={3} fill="url(#areaG)" dot={dot} activeDot={{ r: 7 }} isAnimationActive animationDuration={1300} animationEasing="ease-out" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function StockList({ rows, nameW = '' }: { rows: StockRow[]; nameW?: string }) {
  const m = useMounted(250);
  const top = Math.max(...rows.map((r) => Math.max(r.qty, r.min * 3)), 1);
  if (rows.length === 0) return <p className="text-sm text-muted p-4">No items yet. Add items in Raw Materials / Products.</p>;
  return (
    <div className="flex-1">{rows.map((r) => {
      const warn = r.min > 0 && r.qty <= r.min * 2, low = r.min > 0 && r.qty <= r.min;
      return (<div key={r.name} className="flex items-center gap-4 py-[6px] text-[14.5px] border-b border-line/60 last:border-0">
        <span className={`flex-1 whitespace-nowrap ${nameW}`}>{r.name}</span><span className="w-[88px] text-right tabular-nums font-medium whitespace-nowrap">{r.qty.toLocaleString('en-PK')} Pcs</span>
        <span className="h-2.5 w-[120px] shrink-0 rounded-full overflow-hidden" style={{ background: 'color-mix(in srgb, var(--text) 14%, transparent)' }}>
          <span className="block h-full rounded-full bar-fill" style={{ width: m ? `${Math.max(6, (r.qty / top) * 100)}%` : '0%', background: low ? 'linear-gradient(90deg,#EF4444,#F87171)' : warn ? 'linear-gradient(90deg,#F59E0B,#FBBF24)' : 'linear-gradient(90deg,#16A34A,#34D399)' }} /></span></div>);
    })}</div>
  );
}

/** Decorative rising bars in the KPI cards (the first one reflects real data when given). */
export function MiniBars({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(...values, 1);
  return <div className="flex items-end gap-[3px] h-11 ml-auto shrink-0">{values.map((v, b) => <span key={b} className="mini-bar w-[6px] rounded-sm" style={{ '--b': b, height: `${Math.max(22, (v / max) * 100)}%`, background: color, opacity: 0.35 + b * 0.18 } as React.CSSProperties} />)}</div>;
}
export const lastN = (a: number[], n = 4) => { const t = a.slice(-n); while (t.length < n) t.unshift(t[0] ?? 1); return t; };

export function TypeBadge({ t, dark }: { t: string; dark?: boolean }) {
  const c: Record<string, string> = { Sale: '#16A34A', Purchase: '#2563EB', Production: '#4F46E5', Return: '#F97316' };
  return <span className="text-white text-[13px] font-medium rounded px-2.5 py-0.5" style={{ background: c[t] ?? '#6B7280', boxShadow: dark ? 'none' : undefined }}>{t}</span>;
}
export function TxTable({ s, headClass = '' }: { s: DashboardSummary; headClass?: string }) {
  if (s.recent.length === 0) return <p className="text-sm text-muted p-4">No transactions yet.</p>;
  return (
    <table className="w-full text-[15px]"><thead><tr className={`text-left font-semibold ${headClass}`}><th className="px-4 py-2">Date</th><th>Type</th><th>Description</th><th className="text-right px-4">Amount (PKR)</th></tr></thead>
      <tbody>{s.recent.map((r, i) => <tr key={i} className="border-t border-line/70 reveal" style={{ '--i': i + 6 } as React.CSSProperties}><td className="px-4 py-[4px] whitespace-nowrap">{longDate(r.date)}</td><td><TypeBadge t={r.type} /></td><td>{r.description}</td>
        <td className="text-right px-4 tabular-nums">{r.amount == null ? '-' : Math.round(r.amount / 100).toLocaleString('en-PK')}</td></tr>)}</tbody></table>
  );
}
export const Frame = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={className}>{children}</div>;

/** Production reconciliation: made vs sold vs on the shelf for the chosen period, plus a check that the stock ledger agrees with the production records. */
export function ProductionStrip({ s, reload }: { s: DashboardSummary; reload: () => void }) {
  const { simple } = useUiMode(); if (simple) return null;   // the accuracy / drift strip is a Featured-mode view
  const [fixing, setFixing] = useState(false);
  const a = s.analysis, ok = a.check.mismatched === 0;
  const pct = a.check.orders ? Math.round(((a.check.orders - a.check.mismatched) / a.check.orders) * 100) : 100;
  const n = (v: number) => Math.round(v).toLocaleString('en-PK');
  const cell = (l: string, v: number) => <div className="min-w-0"><div className="text-[12px] text-muted whitespace-nowrap">{l}</div><div className="text-[18px] font-extrabold leading-tight">{n(v)}</div></div>;
  return (
    <section className="card px-4 py-2.5 mb-2.5 flex items-center gap-6 flex-wrap" data-testid="production-strip">
      <div className="font-bold text-[14px] whitespace-nowrap">Production ({a.from} → {a.to})</div>
      {cell('Produced', a.produced)}{cell('Sold', a.sold)}{cell('Returned', a.returned)}{cell('In stock now', a.stockNow)}{cell('Defective', a.defective)}
      <div className="min-w-0 max-w-[34%] truncate text-[12px] text-muted" title={a.byProduct.map((p) => `${p.name}: made ${n(p.produced)}, sold ${n(p.sold)}, stock ${n(p.stock)}`).join('\n')}>
        {a.byProduct.filter((p) => p.produced || p.sold).slice(0, 3).map((p) => `${p.name}: ${n(p.produced)} made / ${n(p.sold)} sold / ${n(p.stock)} left`).join('  ·  ') || 'No production in this period'}</div>
      <div className={`ml-auto text-[13px] font-bold whitespace-nowrap ${ok ? 'text-green-700' : 'text-red-600'}`} title={a.check.details.map((d) => `${d.orderNo}: record ${d.expected}, ledger ${d.ledger}`).join('\n')}>
        {ok ? `✓ Ledger matches production records (${a.check.orders} runs, 100%)` : `⚠ ${a.check.mismatched} of ${a.check.orders} runs differ from stock ledger (${pct}% accurate)`}</div>
      <a href="#/settings" className={`text-[13px] font-bold whitespace-nowrap underline ${a.health.failed ? 'text-red-600' : 'text-green-700'}`} title={a.health.failedTitles.join('\n')}>
        {a.health.failed ? `⚠ Data check: ${a.health.failed} of ${a.health.total} need attention` : `✓ Data check: ${a.health.total}/${a.health.total} passed`}</a>
      {a.drift.length > 0 && <div className="basis-full flex items-center gap-3 text-[13px] text-red-600" title={a.drift.map((d) => `${d.name} (${d.wh}): screens show ${n(d.shown)}, ledger says ${n(d.ledger)}`).join('\n')}>
        <b>⚠ {a.drift.length} item(s) show a different stock on some screens than the stock ledger: {a.drift.slice(0, 3).map((d) => `${d.name} ${n(d.shown)} vs ${n(d.ledger)}`).join(', ')}.</b>
        <button className="px-3 py-1 rounded border border-red-300 font-semibold" disabled={fixing} onClick={async () => { setFixing(true); try { await call('health:repair'); } finally { setFixing(false); reload(); } }}>Fix stock figures</button></div>}
    </section>
  );
}
