import { useUiMode } from '@/lib/prefs';
import { useState } from 'react';
import { Plus, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { Btn, Field, Inp, Sel, Modal, Table, Toolbar, DateRange, Stat, ReasonDialog, DeleteBtn, useQuery, useAct, rs, qty, toPaisa, iso, monthStart, statusChip } from '@/components/kit';
import { longDate } from '@/lib/format';
import { useAuth } from '@/lib/auth';

interface Order { id: number; order_no: string; batch_no: string; production_date: string; product_name: string; qty_produced: number; total_cost: number; unit_cost: number; wastage_cost: number; status: string; warranty_expiry_date?: string }
interface Prev { bomId: number; version: number; lines: { itemId: number; name: string; unit: string; required: number; onHand: number; shortage: number; avgCost: number; estimated: number }[]; material: number; labour: number; overhead: number; total: number; unitCost: number; canProduce: boolean }

export default function Production() {
  const [from, setFrom] = useState(monthStart()), [to, setTo] = useState(iso());
  const list = useQuery<Order[]>('production:list', { from, to }); const [form, setForm] = useState(false), [view, setView] = useState<number | null>(null);
  const live = (list.data ?? []).filter((o) => o.status === 'COMPLETED');
  return (<>
    <PageTitle title="Production" sub="Turn raw materials into finished bulbs using the product's BOM. Materials leave the Assembly Unit and bulbs arrive in Trade." />
    <div className="grid grid-cols-3 gap-4 mb-4"><Stat label="Bulbs produced" value={qty(live.reduce((s, o) => s + o.qty_produced, 0))} /><Stat label="Production cost (PKR)" value={rs(live.reduce((s, o) => s + o.total_cost, 0))} /><Stat label="Wastage cost (PKR)" value={rs(live.reduce((s, o) => s + o.wastage_cost, 0))} tone="red" /></div>
    <Toolbar><DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} /><div className="flex-1" /><Btn kind="primary" onClick={() => setForm(true)}><Plus size={16} />New production run</Btn></Toolbar>
    <Table<Order> rows={list.data ?? []} onRow={(r) => setView(r.id)} empty={list.loading ? 'Loading…' : 'No production runs in this period.'} cols={[
      { h: 'Order', k: 'order_no' }, { h: 'Batch', k: 'batch_no' }, { h: 'Date', r: (r) => longDate(r.production_date) }, { h: 'Product', r: (r) => <b>{r.product_name}</b> }, { h: 'Qty', right: true, r: (r) => qty(r.qty_produced) },
      { h: 'Total cost', right: true, r: (r) => rs(r.total_cost) }, { h: 'Cost / bulb', right: true, r: (r) => rs(r.unit_cost) }, { h: 'Wastage', right: true, r: (r) => rs(r.wastage_cost) }, { h: 'Warranty till', r: (r) => (r.warranty_expiry_date ? longDate(r.warranty_expiry_date) : '') }, { h: 'Status', r: (r) => statusChip(r.status) }]} />
    {form && <RunForm onClose={() => setForm(false)} onSaved={() => { setForm(false); list.reload(); }} />}
    {view && <RunView id={view} onClose={() => { setView(null); list.reload(); }} />}
  </>);
}

function RunForm({ edit, onClose, onSaved }: { edit?: any; onClose: () => void; onSaved: () => void }) {
  const { simple } = useUiMode();
  const prods = useQuery<{ id: number; name: string }[]>('items:list', { type: 'FINISHED' }); const { act, busy } = useAct();
  const cost = (t: string) => { const v = (edit?.costs ?? []).filter((c: any) => c.cost_type === t).reduce((s: number, c: any) => s + c.amount, 0); return v ? String(v / 100) : ''; };
  const [f, setF] = useState(edit ? { productId: edit.product_item_id, qty: String(edit.qty_produced), date: edit.production_date, labour: cost('LABOUR'), overhead: cost('OVERHEAD'), freight: cost('FREIGHT'), other: cost('OTHER'), notes: '' } : { productId: 0, qty: '', date: iso(), labour: '', overhead: '', freight: '', other: '', notes: '' });
  const [actual, setActual] = useState<Record<number, string>>(edit ? Object.fromEntries(edit.consumption.map((c: any) => [c.item_id, String(c.actual_qty)])) : {});
  const own = (id: number) => (edit ? edit.consumption.filter((c: any) => c.item_id === id).reduce((s: number, c: any) => s + c.actual_qty, 0) : 0);   // material this run already holds is released again while editing
  const n = Number(f.qty) > 0 ? Number(f.qty) : 0;
  const prev = useQuery<Prev>('production:preview', { productId: f.productId, qty: n }, !!f.productId && n > 0);
  const p = prev.data; const lab = f.labour === '' ? p?.labour ?? 0 : toPaisa(f.labour), ovh = f.overhead === '' ? p?.overhead ?? 0 : toPaisa(f.overhead);
  const shortage = p?.lines.some((l) => (actual[l.itemId] !== undefined && actual[l.itemId] !== '' ? Number(actual[l.itemId]) : l.required) > l.onHand + own(l.itemId) + 0.0005);
  const go = async () => {
    const data = { productId: f.productId, qty: n, date: f.date, notes: f.notes || undefined, labour: lab, overhead: ovh, freight: toPaisa(f.freight), other: toPaisa(f.other),
      actual: Object.entries(actual).filter(([, v]) => v !== '').map(([k, v]) => ({ itemId: Number(k), qty: Number(v) })) };
    const r = edit ? await act('production:update', { id: edit.id, data }, 'Production corrected') : await act('production:create', data, 'Production saved: materials issued and bulbs added to Trade');
    if (r !== undefined) onSaved();
  };
  return <Modal wide title={edit ? `Edit ${edit.order_no}` : 'New production run'} onClose={onClose} footer={<><div className="mr-auto self-center text-sm">{p && <>Cost per bulb ≈ <b>PKR {rs(Math.round((p.material + lab + ovh + toPaisa(f.freight) + toPaisa(f.other)) / (n || 1)))}</b></>}</div><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !p || !n || shortage} onClick={go}>{edit ? 'Save changes' : 'Start production'}</Btn></>}>
    <div className="grid grid-cols-4 gap-4 mb-4"><Field label="Product" className="col-span-2"><Sel value={f.productId || ''} onChange={(e) => { setF({ ...f, productId: Number(e.target.value) }); setActual({}); }}><option value="">Select product…</option>{prods.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Sel></Field>
      <Field label="Quantity to produce"><Inp type="number" min={0} value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></Field><Field label="Date"><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field></div>
    {edit && <p className="text-sm mb-3 p-2 rounded bg-amber-50 text-amber-900">The old run is kept as history (reversed) and a corrected run is created in one step. Only possible while all bulbs of this run are still in the Trade warehouse.</p>}
    {prev.error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 mb-3">{prev.error}</div>}
    {p && <>
      <div className="text-sm font-semibold mb-2">Materials (BOM v{p.version}) – edit “actually used” if more or less was consumed; extra counts as wastage</div>
      <Table dense rows={p.lines} cols={[{ h: 'Material', r: (l) => <b>{l.name}</b> }, { h: 'Required', right: true, r: (l) => qty(l.required) + ' ' + l.unit }, { h: 'In stock', right: true, r: (l) => <span className={l.shortage && !own(l.itemId) ? 'text-red-600 font-bold' : ''}>{qty(l.onHand + own(l.itemId))}</span> },
        ...(simple ? [] : [{ h: 'Actually used', w: 130, r: (l: Prev['lines'][0]) => <Inp type="number" min={0} step="any" placeholder={String(l.required)} value={actual[l.itemId] ?? ''} onChange={(e) => setActual({ ...actual, [l.itemId]: e.target.value })} /> }]),
        ...(simple ? [] : [{ h: 'Wastage', right: true, r: (l: Prev['lines'][0]) => { const w = (actual[l.itemId] !== undefined && actual[l.itemId] !== '' ? Number(actual[l.itemId]) : l.required) - l.required; return w > 0 ? <span className="text-amber-600">{qty(w)}</span> : ''; } }]),
        { h: 'Est. cost', right: true, r: (l) => rs(l.estimated) }, { h: '', r: (l) => (l.shortage && l.required > l.onHand + own(l.itemId) ? <span className="text-red-600 flex items-center gap-1 text-xs"><AlertTriangle size={14} />short {qty(l.shortage)}</span> : <CheckCircle2 size={16} className="text-emerald-600" />) }]} />
      {!simple && <div className="grid grid-cols-4 gap-4 mt-4"><Field label="Labour (PKR)" hint="Defaults from the BOM"><Inp type="number" min={0} step="0.01" placeholder={rs(p.labour)} value={f.labour} onChange={(e) => setF({ ...f, labour: e.target.value })} /></Field>
        <Field label="Overhead (PKR)"><Inp type="number" min={0} step="0.01" placeholder={rs(p.overhead)} value={f.overhead} onChange={(e) => setF({ ...f, overhead: e.target.value })} /></Field>
        <Field label="Freight (PKR)"><Inp type="number" min={0} step="0.01" value={f.freight} onChange={(e) => setF({ ...f, freight: e.target.value })} /></Field><Field label="Other (PKR)"><Inp type="number" min={0} step="0.01" value={f.other} onChange={(e) => setF({ ...f, other: e.target.value })} /></Field></div>}
      <Field label="Notes" className="mt-3"><Inp value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      {shortage && <div className="mt-3 text-sm text-red-600 flex items-center gap-2"><AlertTriangle size={16} />Not enough material in the Assembly Unit. Purchase more or reduce the quantity.</div>}</>}
  </Modal>;
}

function RunView({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useQuery<any>('production:get', { id }); const { act } = useAct(); const { can } = useAuth(); const [rev, setRev] = useState(false), [ed, setEd] = useState(false); const o = q.data;
  return <Modal wide title={o ? `${o.order_no} · Batch ${o.batch_no}` : 'Production'} onClose={onClose} footer={o?.status === 'COMPLETED' && can('transactions.reverse') ? <><DeleteBtn kind="production" id={id} onDone={onClose} />{can('production.manage') && <Btn onClick={() => setEd(true)}>Edit</Btn>}<Btn kind="danger" onClick={() => setRev(true)}>Reverse production</Btn></> : undefined}>
    {o && <><div className="grid grid-cols-4 gap-3 text-sm mb-4"><div><div className="text-muted">Product</div><b>{o.product_name}</b></div><div><div className="text-muted">Quantity</div><b>{qty(o.qty_produced)}</b></div><div><div className="text-muted">Warranty / expiry printed</div><b>{o.warranty_expiry_date ? longDate(o.warranty_expiry_date) : '—'}</b></div><div><div className="text-muted">Status</div>{statusChip(o.status)}</div></div>
      <Table dense rows={o.consumption} cols={[{ h: 'Material', r: (c: any) => c.name }, { h: 'Required', right: true, r: (c: any) => qty(c.required_qty) }, { h: 'Used', right: true, r: (c: any) => qty(c.actual_qty) }, { h: 'Wastage', right: true, r: (c: any) => qty(c.wastage_qty) }, { h: 'Unit cost', right: true, r: (c: any) => rs(c.unit_cost) }, { h: 'Amount', right: true, r: (c: any) => rs(c.amount) }]} />
      <div className="grid grid-cols-3 gap-3 mt-4 text-sm">{[['Raw material', o.raw_material_cost], ['Misc material', o.misc_material_cost], ['Labour', o.labour_cost], ['Freight', o.freight_cost], ['Overhead / other', o.other_cost], ['Wastage (expensed)', o.wastage_cost], ['Total cost of good output', o.total_cost], ['Cost per bulb', o.unit_cost]].map(([l, v]) => <div key={l as string} className="card px-3 py-2 flex justify-between"><span className="text-muted">{l}</span><b>{rs(v as number)}</b></div>)}</div></>}
    {ed && o && <RunForm edit={o} onClose={() => setEd(false)} onSaved={() => { setEd(false); onClose(); }} />}
    {rev && <ReasonDialog danger title="Reverse production" confirm="Reverse" onClose={() => setRev(false)} onSubmit={async (reason) => { const r = await act('production:reverse', { id, reason }, 'Production reversed'); setRev(false); if (r !== undefined) onClose(); }} />}</Modal>;
}
