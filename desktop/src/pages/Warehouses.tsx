import { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { Btn, Field, Inp, Sel, Modal, Table, Tabs, Stat, Toolbar, useQuery, useAct, rs, qty, iso } from '@/components/kit';
import { useAuth } from '@/lib/auth';

interface Wh { code: string; name: string; purpose: string; qty: number; value: number }
interface Row { item_id: number; sku: string; name: string; unit: string; min_stock: number; qty: number; avg_cost: number; value: number }

export default function Warehouses() {
  const [tab, setTab] = useState('ASSEMBLY'); const { can } = useAuth();
  const whs = useQuery<Wh[]>('warehouses:list'); const stock = useQuery<Row[]>('warehouses:stock', { code: tab });
  const [xfer, setXfer] = useState(false);
  const cur = whs.data?.find((w) => w.code === tab);
  return (<>
    <PageTitle title="Warehouses" sub="Assembly Unit holds raw materials. Trade holds finished bulbs ready to sell. Defective holds returned or faulty bulbs." />
    <div className="grid grid-cols-3 gap-4 mb-4">{whs.data?.map((w) => <button key={w.code} onClick={() => setTab(w.code)} className={`card px-4 py-3 text-left lift ${tab === w.code ? 'ring-2 ring-primary' : ''}`}><div className="font-bold">{w.name}</div><div className="text-xs text-muted">{w.purpose}</div><div className="mt-2 flex justify-between text-sm"><span>{qty(w.qty)} units</span><b>PKR {rs(w.value)}</b></div></button>)}</div>
    <Tabs value={tab} onChange={setTab} tabs={whs.data?.map((w) => [w.code, w.name] as [string, string]) ?? []} />
    {tab !== 'ASSEMBLY' && can('warehouses.transfer') && <Toolbar><Btn kind="primary" onClick={() => setXfer(true)}><ArrowLeftRight size={16} />Transfer between Trade and Defective</Btn></Toolbar>}
    <Table<Row> rows={stock.data ?? []} empty={stock.loading ? 'Loading…' : `No stock in ${cur?.name ?? 'this warehouse'}.`} cols={[
      { h: 'Code', k: 'sku', w: 90 }, { h: 'Item', r: (r) => <b>{r.name}</b> }, { h: 'Quantity', right: true, r: (r) => <span className={r.min_stock > 0 && r.qty <= r.min_stock ? 'text-red-600 font-bold' : ''}>{qty(r.qty)} {r.unit}</span> },
      { h: 'Avg cost (PKR)', right: true, r: (r) => rs(r.avg_cost) }, { h: 'Value (PKR)', right: true, r: (r) => rs(r.value) }]} />
    {xfer && <Transfer onClose={() => setXfer(false)} onDone={() => { setXfer(false); stock.reload(); whs.reload(); }} />}
  </>);
}

function Transfer({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const items = useQuery<{ id: number; name: string; qty: number }[]>('items:list', { type: 'FINISHED' }); const { act, busy } = useAct();
  const [f, setF] = useState({ itemId: 0, from: 'TRADE', qty: '', note: '', date: iso() }); const to = f.from === 'TRADE' ? 'DEFECTIVE' : 'TRADE';
  const go = async () => { const r = await act('warehouses:transfer', { itemId: f.itemId, from: f.from, to, qty: Number(f.qty), date: f.date, note: f.note || undefined }, 'Transferred'); if (r !== undefined) onDone(); };
  return <Modal title="Transfer finished bulbs" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !f.itemId || !(Number(f.qty) > 0)} onClick={go}>Transfer</Btn></>}>
    <div className="grid grid-cols-2 gap-4"><Field label="Product" className="col-span-2"><Sel value={f.itemId || ''} onChange={(e) => setF({ ...f, itemId: Number(e.target.value) })}><option value="">Select…</option>{items.data?.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Sel></Field>
      <Field label="From"><Sel value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })}><option value="TRADE">Trade (saleable)</option><option value="DEFECTIVE">Defective</option></Sel></Field>
      <Field label="To"><Inp disabled value={to === 'TRADE' ? 'Trade (saleable)' : 'Defective'} readOnly /></Field>
      <Field label="Quantity"><Inp type="number" min={0} value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></Field><Field label="Date"><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
      <Field label="Note" className="col-span-2"><Inp value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field></div>
    <p className="text-xs text-muted mt-3">Only finished bulbs can move between these two warehouses. Raw materials never leave the Assembly Unit.</p></Modal>;
}
