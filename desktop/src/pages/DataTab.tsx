import { useState } from 'react';
import { CalendarCheck, Database, FlaskConical, Trash2 } from 'lucide-react';
import { Btn, Field, Inp, Modal, Tabs, Table, Stat, useAct, useQuery, iso, rs } from '@/components/kit';
import { longDate } from '@/lib/format';
import { useAuth } from '@/lib/auth';

interface Fig { salesCount: number; sales: number; cogs: number; purchases: number; production: number; expenses: number; received: number; paid: number; grossProfit: number; netProfit: number; cash: number; bank: number; receivables: number; payables: number; stockValue: number }
interface Closing { id: number; kind: string; period_start: string; period_end: string; closed_by: string; closed_at: string; note?: string; snapshot: Fig }
const KIND: [string, string][] = [['DAILY', 'Daily'], ['WEEKLY', 'Weekly'], ['MONTHLY', 'Monthly']];
const label = (c: { period_start: string; period_end: string }) => (c.period_start === c.period_end ? longDate(c.period_start) : `${longDate(c.period_start)} – ${longDate(c.period_end)}`);

function Figures({ f }: { f: Fig }) {
  const S = ({ l, v }: { l: string; v: number }) => <Stat label={l} value={`Rs ${rs(v)}`} tone={v < 0 ? 'red' : undefined} />;
  return <div className="grid grid-cols-4 gap-3"><Stat label="Invoices" value={f.salesCount} /><S l="Sales" v={f.sales} /><S l="Purchases" v={f.purchases} /><Stat label="Bulbs produced" value={f.production} />
    <S l="Expenses" v={f.expenses} /><S l="Received from customers" v={f.received} /><S l="Paid to suppliers" v={f.paid} /><S l="Net profit" v={f.netProfit} />
    <S l="Cash in hand" v={f.cash} /><S l="Bank" v={f.bank} /><S l="Receivables" v={f.receivables} /><S l="Payables" v={f.payables} /></div>;
}

/** Closing: save the figures of a day / week / month permanently; look at earlier ones any time. */
export function ClosingTab() {
  const { act, busy } = useAct(); const [kind, setKind] = useState('DAILY'), [date, setDate] = useState(iso()), [view, setView] = useState<Closing | null>(null), [note, setNote] = useState('');
  const prev = useQuery<Fig & { from: string; to: string }>('closing:preview', { kind, date }); const list = useQuery<Closing[]>('closing:list', { kind });
  return <div className="space-y-5 max-w-5xl">
    <div className="card p-5"><div className="flex flex-wrap items-end gap-3 mb-4"><Tabs tabs={KIND} value={kind} onChange={setKind} /><Field label={kind === 'DAILY' ? 'Day' : 'Any date inside the period'}><Inp type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Note (optional)"><Inp value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></Field>
      <Btn kind="primary" disabled={busy || !prev.data} onClick={async () => { const r = await act('closing:close', { kind, date, note }, 'Closing saved'); if (r !== undefined) list.reload(); }}><CalendarCheck size={16} />Close {kind.toLowerCase()}</Btn></div>
      {prev.error ? <div className="text-sm text-muted">{prev.error}</div> : prev.data && <><div className="text-sm text-muted mb-2">Figures for {label({ period_start: prev.data.from, period_end: prev.data.to })}</div><Figures f={prev.data} /></>}
      <p className="text-xs text-muted mt-3">Closing saves these figures permanently on this computer. You can close the same period again to refresh it. Receivables, payables and stock value are as of the moment you close.</p></div>
    <div className="card p-5"><div className="font-bold mb-2">Saved {KIND.find((k) => k[0] === kind)![1].toLowerCase()} closings</div>
      <Table dense rows={list.data ?? []} onRow={setView} empty={list.loading ? 'Loading…' : 'Nothing closed yet.'} cols={[{ h: 'Period', r: (c) => <b>{label(c)}</b> }, { h: 'Sales', right: true, r: (c) => rs(c.snapshot.sales) }, { h: 'Purchases', right: true, r: (c) => rs(c.snapshot.purchases) }, { h: 'Expenses', right: true, r: (c) => rs(c.snapshot.expenses) }, { h: 'Net profit', right: true, r: (c) => rs(c.snapshot.netProfit) }, { h: 'Cash', right: true, r: (c) => rs(c.snapshot.cash) }, { h: 'Closed by', r: (c) => `${c.closed_by}, ${c.closed_at.slice(0, 16)}` }]} /></div>
    {view && <Modal wide title={`${view.kind[0] + view.kind.slice(1).toLowerCase()} closing: ${label(view)}`} onClose={() => setView(null)}><Figures f={view.snapshot} />{view.note && <p className="mt-3 text-sm">Note: {view.note}</p>}</Modal>}</div>;
}

/** Demo data and resets. Every reset takes an automatic backup first and never touches users, company details or saved closings. */
export function ResetTab() {
  const { can } = useAuth(); const { act, busy } = useAct(); const demo = useQuery<{ loaded: boolean }>('demo:status'); const [ask, setAsk] = useState<string | null>(null), [typed, setTyped] = useState('');
  if (!can('users.manage')) return <div className="card p-6 text-muted max-w-xl">Only the Owner can load demo data or reset data.</div>;
  const opts: [string, string, string][] = [['sales', 'Clear sales only', 'Deletes all invoices, POS sales, returns, warranty/replacement and customer receipts. Stock of sold items comes back. Purchases, production, expenses, products and customers stay.'],
    ['transactions', 'Clear all transactions', 'Deletes every purchase, production, sale, payment, expense and ledger entry, and zeroes stock and opening balances. Products, raw materials, customers, suppliers and banks stay (start-fresh, keep your lists).'],
    ['everything', 'Reset everything', 'Deletes all business data including products, raw materials, customers and suppliers. You keep your users, company details/logo, chart of accounts and saved closings.']];
  return <div className="space-y-5 max-w-3xl">
    <div className="card p-5 flex items-center gap-4"><FlaskConical size={30} className="text-primary shrink-0" /><div className="flex-1"><div className="font-bold">Demo data</div><div className="text-sm text-muted">{demo.data?.loaded ? 'Demo data is loaded now. Use "Reset everything" below to remove it all before real work.' : 'Fills an empty company with sample products, suppliers, customers and 10 days of purchases, production and sales, so you can try every screen. Works only on an empty company.'}</div></div>
      <Btn kind="primary" disabled={busy || !!demo.data?.loaded} onClick={async () => { const r = await act('demo:load', {}, 'Demo data loaded'); if (r !== undefined) { demo.reload(); setTimeout(() => location.reload(), 600); } }}>Load demo data</Btn></div>
    <div className="card p-5"><div className="flex items-center gap-2 font-bold mb-1"><Database size={18} />Reset &amp; clear</div><p className="text-sm text-muted mb-3">A backup is saved automatically first. Users, company details and saved closings are never deleted.</p>
      <div className="space-y-2">{opts.map(([k, t, d]) => <div key={k} className="flex items-center gap-3 border border-line rounded-xl p-3"><div className="flex-1"><div className="font-semibold">{t}</div><div className="text-xs text-muted">{d}</div></div><Btn kind="danger" disabled={busy} onClick={() => { setTyped(''); setAsk(k); }}><Trash2 size={15} />{t.split(' ')[0]}…</Btn></div>)}</div></div>
    {ask && <Modal title={opts.find((o) => o[0] === ask)![1]} onClose={() => setAsk(null)} footer={<><Btn onClick={() => setAsk(null)}>Cancel</Btn><Btn kind="danger" disabled={typed !== 'RESET' || busy} onClick={async () => { const r = await act<{ backup: string }>('maint:reset', { scope: ask, confirm: 'RESET' }, 'Done. A backup was saved before the reset.'); setAsk(null); if (r) setTimeout(() => location.reload(), 700); }}>Delete now</Btn></>}>
      <p className="text-sm mb-3">{opts.find((o) => o[0] === ask)![2]}</p><Field label="Type RESET to confirm"><Inp autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} /></Field></Modal>}</div>;
}

/** User guide (English / Urdu) and the support chat shortcut. */
export function GuideTab() {
  const { act } = useAct(); const urdu = { fontFamily: "'Jameel Noori Nastaleeq','Noto Nastaliq Urdu',serif" };
  return <div className="space-y-5 max-w-3xl"><div className="card p-5"><div className="font-bold mb-1">User guide</div><p className="text-sm text-muted mb-3">Every screen explained step by step, in English and in Urdu (Jameel Noori Nastaleeq).</p>
    <div className="flex gap-3"><Btn kind="primary" onClick={() => void act('help:open', { lang: 'en' })}>Open English guide</Btn><Btn kind="primary" style={urdu} onClick={() => void act('help:open', { lang: 'ur' })}>اردو گائیڈ کھولیں</Btn></div></div>
    <div className="card p-5"><div className="font-bold mb-1">Support</div><p className="text-sm text-muted mb-3">Chat with Digital Target. Your messages reach the Digital Target admin panel and replies come back here.</p><a href="#/support"><Btn kind="primary">Open Support chat</Btn></a></div></div>;
}
