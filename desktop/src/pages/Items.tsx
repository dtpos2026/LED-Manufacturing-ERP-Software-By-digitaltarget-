import { useState } from 'react';
import { PrintBar } from '@/components/PrintBar';
import { useAuth } from '@/lib/auth';
import { Plus, ListTree, Trash2 } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { ImportButton } from '@/components/ImportDialog';
import { DeleteRecord, Btn, Field, Inp, Sel, Modal, Table, Toolbar, SearchInput, Chip, Stat, useQuery, useAct, useDebounced, rs, qty, toPaisa, iso, statusChip } from '@/components/kit';

interface Item { id: number; sku: string; name: string; item_type: 'RAW' | 'MISC' | 'FINISHED'; unit: string; min_stock: number; is_active: number; qty: number; value: number; defective_qty: number; wattage?: number; warranty_months?: number; default_sale_price?: number }

/** Raw/misc materials (Assembly Unit) or finished products with their BOM. */
export default function Items({ mode }: { mode: 'materials' | 'products' }) {
  const mat = mode === 'materials'; const { can } = useAuth();
  const [q, setQ] = useState(''); const dq = useDebounced(q);
  const list = useQuery<Item[]>('items:list', { type: mat ? 'MATERIAL' : 'FINISHED', q: dq, all: true });
  const [edit, setEdit] = useState<Partial<Item> | null>(null); const [bom, setBom] = useState<Item | null>(null); const [led, setLed] = useState<Item | null>(null);
  const rows = list.data ?? [], low = rows.filter((r) => r.is_active && r.min_stock > 0 && r.qty <= r.min_stock).length;
  return (<>
    <PageTitle title={mat ? 'Raw Materials' : 'Products & BOM'} sub={mat ? 'Raw and miscellaneous materials kept in the Assembly Unit warehouse.' : 'Finished LED bulbs and the bill of materials used to make each one.'} />
    <div className="grid grid-cols-3 gap-4 mb-4"><Stat label="Items" value={rows.filter((r) => r.is_active).length} /><Stat label="Stock value (PKR)" value={rs(rows.reduce((s, r) => s + r.value, 0))} /><Stat label="Below minimum" value={low} tone={low ? 'red' : undefined} /></div>
    <Toolbar><SearchInput value={q} onChange={setQ} placeholder="Search name or code" /><div className="flex-1" />{can(mat ? 'rawMaterials.manage' : 'products.manage') && <><ImportButton kind={mat ? 'rawMaterials' : 'products'} label={mat ? 'Raw materials' : 'Products'} onDone={list.reload} />{!mat && <ImportButton kind="bom" label="BOM recipes" onDone={list.reload} />}</>}<Btn kind="primary" onClick={() => setEdit({ item_type: mat ? 'RAW' : 'FINISHED' })}><Plus size={16} />New {mat ? 'material' : 'product'}</Btn></Toolbar>
    <Table<Item> rows={rows} empty={list.loading ? 'Loading…' : 'Nothing here yet.'} cols={[
      { h: 'Code', k: 'sku', w: 90 }, { h: 'Name', r: (r) => <b>{r.name}</b> }, { h: 'Type', r: (r) => <Chip tone={r.item_type === 'RAW' ? 'blue' : r.item_type === 'MISC' ? 'gray' : 'green'}>{r.item_type === 'RAW' ? 'Raw' : r.item_type === 'MISC' ? 'Misc' : 'Finished'}</Chip> },
      ...(mat ? [] : [{ h: 'Watt', r: (r: Item) => (r.wattage ? r.wattage + 'W' : '') }, { h: 'Warranty', r: (r: Item) => (r.warranty_months ? r.warranty_months + ' mo' : '') }, { h: 'Sale price', right: true, r: (r: Item) => rs(r.default_sale_price ?? 0) }]),
      { h: 'In stock', right: true, r: (r) => <span className={r.min_stock > 0 && r.qty <= r.min_stock ? 'text-red-600 font-bold' : ''}>{qty(r.qty)} {r.unit}</span> },
      ...(mat ? [{ h: 'Minimum', right: true, r: (r: Item) => qty(r.min_stock) }] : [{ h: 'Defective', right: true, r: (r: Item) => qty(r.defective_qty) }]),
      { h: 'Value', right: true, r: (r) => rs(r.value) }, { h: 'Status', r: (r) => statusChip(r.is_active ? 'ACTIVE' : 'INACTIVE') },
      { h: '', r: (r) => <div className="flex gap-1 justify-end"><Btn sm onClick={() => setLed(r)}>Stock ledger</Btn>{!mat && <Btn sm onClick={() => setBom(r)}><ListTree size={14} />BOM</Btn>}<Btn sm onClick={() => setEdit(r)}>Edit</Btn></div> }]} />
    {edit && <ItemForm init={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); list.reload(); }} />}
    {bom && <BomEditor product={bom} onClose={() => setBom(null)} />}
    {led && <StockLedger item={led} onClose={() => setLed(null)} />}
  </>);
}

function ItemForm({ init, onClose, onSaved }: { init: Partial<Item>; onClose: () => void; onSaved: () => void }) {
  const { act, busy } = useAct(); const { can } = useAuth(); const fin = init.item_type === 'FINISHED';
  const [f, setF] = useState({ name: init.name ?? '', type: init.item_type ?? 'RAW', unit: init.unit ?? 'pcs', min: String(init.min_stock ?? 0), watt: String(init.wattage ?? ''), warranty: String(init.warranty_months ?? 12), price: init.default_sale_price ? String(init.default_sale_price / 100) : '', oq: '', oc: '', date: iso(), active: init.is_active !== 0 });
  const save = async () => {
    const r = await act('items:save', { id: init.id, name: f.name, itemType: f.type, unit: f.unit, minStock: Number(f.min || 0), isActive: f.active,
      openingQty: init.id ? 0 : Number(f.oq || 0), openingCost: toPaisa(f.oc), openingDate: f.date,
      product: fin ? { wattage: f.watt ? Number(f.watt) : null, warrantyMonths: Number(f.warranty || 0), defaultSalePrice: toPaisa(f.price) } : undefined }, 'Saved');
    if (r !== undefined) onSaved();
  };
  return <Modal title={`${init.id ? 'Edit' : 'New'} ${fin ? 'product' : 'material'}`} onClose={onClose} footer={<>{init.id && can(fin ? 'products.manage' : 'rawMaterials.manage') && <DeleteRecord channel="items:delete" id={init.id} what={fin ? 'product' : 'material'} onDone={onSaved} />}<div className="flex-1" /><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !f.name.trim()} onClick={save}>Save</Btn></>}>
    <div className="grid grid-cols-2 gap-4">
      <Field label="Name" className="col-span-2"><Inp autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      {!fin && <Field label="Type"><Sel disabled={!!init.id} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as 'RAW' })}><option value="RAW">Raw material</option><option value="MISC">Miscellaneous (packing, wire…)</option></Sel></Field>}
      <Field label="Unit"><Inp value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field>
      <Field label="Minimum stock alert"><Inp type="number" min={0} value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} /></Field>
      {fin && <><Field label="Wattage"><Inp type="number" min={0} value={f.watt} onChange={(e) => setF({ ...f, watt: e.target.value })} /></Field>
        <Field label="Warranty (months)"><Inp type="number" min={0} value={f.warranty} onChange={(e) => setF({ ...f, warranty: e.target.value })} /></Field>
        <Field label="Default sale price (PKR)"><Inp type="number" min={0} step="0.01" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field></>}
      {!init.id ? <>
        <Field label="Opening quantity" hint="Stock you already have. Posted once."><Inp type="number" min={0} value={f.oq} onChange={(e) => setF({ ...f, oq: e.target.value })} /></Field>
        <Field label="Opening cost per unit (PKR)"><Inp type="number" min={0} step="0.01" value={f.oc} onChange={(e) => setF({ ...f, oc: e.target.value })} /></Field>
        <Field label="Opening date"><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field></>
        : <label className="flex items-center gap-2 text-sm col-span-2"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Active</label>}
    </div></Modal>;
}

interface BomLine { item_id: number; name: string; unit: string; qty: number; avg_cost: number; on_hand: number }
function BomEditor({ product, onClose }: { product: Item; onClose: () => void }) {
  const cur = useQuery<{ version: number; labour_cost_per_unit: number; overhead_cost_per_unit: number; notes?: string; lines: BomLine[] } | null>('bom:get', { productId: product.id });
  const mats = useQuery<Item[]>('items:list', { type: 'MATERIAL' });
  const { act, busy } = useAct();
  const [lines, setLines] = useState<{ itemId: number; qty: string }[] | null>(null); const [lab, setLab] = useState<string | null>(null); const [ovh, setOvh] = useState<string | null>(null);
  const L = lines ?? cur.data?.lines.map((l) => ({ itemId: l.item_id, qty: String(l.qty) })) ?? [];
  const labour = lab ?? String((cur.data?.labour_cost_per_unit ?? 0) / 100), overhead = ovh ?? String((cur.data?.overhead_cost_per_unit ?? 0) / 100);
  const cost = (id: number) => (cur.data?.lines.find((l) => l.item_id === id)?.avg_cost ?? mats.data?.find((m) => m.id === id)?.value ?? 0);
  const est = L.reduce((s, l) => { const m = mats.data?.find((x) => x.id === l.itemId); const avg = m && m.qty > 0 ? m.value / m.qty : cost(l.itemId); return s + Number(l.qty || 0) * avg; }, 0) + toPaisa(labour) + toPaisa(overhead);
  const set = (i: number, p: Partial<{ itemId: number; qty: string }>) => setLines(L.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const save = async () => {
    const r = await act('bom:save', { productId: product.id, labourCost: toPaisa(labour), overheadCost: toPaisa(overhead), lines: L.map((l) => ({ itemId: l.itemId, qty: Number(l.qty) })) }, 'New BOM version saved');
    if (r !== undefined) onClose();
  };
  return <Modal wide title={`BOM – ${product.name}${cur.data ? ` (v${cur.data.version})` : ' (none yet)'}`} onClose={onClose} footer={<><div className="mr-auto text-sm text-muted self-center">Estimated cost per bulb: <b className="text-ink">PKR {rs(Math.round(est))}</b></div><Btn onClick={onClose}>Close</Btn><Btn kind="primary" disabled={busy || !L.length || L.some((l) => !l.itemId || !(Number(l.qty) > 0))} onClick={save}>Save as new version</Btn></>}>
    <p className="text-sm text-muted mb-3">Quantities are per one finished bulb. Saving creates a new version; earlier versions stay on record for past production.</p>
    <div className="space-y-2">{L.map((l, i) => <div key={i} className="grid grid-cols-[1fr_140px_40px] gap-2">
      <Sel value={l.itemId || ''} onChange={(e) => set(i, { itemId: Number(e.target.value) })}><option value="">Select material…</option>{mats.data?.filter((m) => m.id === l.itemId || !L.some((x) => x.itemId === m.id)).map((m) => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}</Sel>
      <Inp type="number" min={0} step="any" placeholder="Qty per bulb" value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} />
      <Btn sm aria-label="Remove" onClick={() => setLines(L.filter((_, k) => k !== i))}><Trash2 size={14} /></Btn></div>)}
      <Btn sm onClick={() => setLines([...L, { itemId: 0, qty: '' }])}><Plus size={14} />Add component</Btn></div>
    <div className="grid grid-cols-2 gap-4 mt-5"><Field label="Labour cost per bulb (PKR)" hint="Only used to cost the bulb. Pay the real labour from Expenses → Labour Expense; the two are matched automatically."><Inp type="number" min={0} step="0.01" value={labour} onChange={(e) => setLab(e.target.value)} /></Field>
      <Field label="Overhead per bulb (PKR)"><Inp type="number" min={0} step="0.01" value={overhead} onChange={(e) => setOvh(e.target.value)} /></Field></div></Modal>;
}

function StockLedger({ item, onClose }: { item: Item; onClose: () => void }) {
  const q = useQuery<{ txn_date: string; warehouse: string; qty_in: number; qty_out: number; unit_cost: number; ref_type: string; batch_no?: string; note?: string }[]>('items:ledger', { id: item.id });
  return <Modal wide title={`Stock ledger – ${item.name}`} onClose={onClose}><div className="flex justify-end mb-3"><PrintBar name={`Stock-ledger-${item.name}`} sub={item.name} /></div><div className="print-area"><Table dense rows={q.data ?? []} empty={q.loading ? 'Loading…' : 'No movements.'} cols={[
    { h: 'Date', k: 'txn_date' }, { h: 'Warehouse', k: 'warehouse' }, { h: 'Movement', r: (r) => r.ref_type.replace(/_/g, ' ').toLowerCase() }, { h: 'Batch', r: (r) => r.batch_no ?? '' },
    { h: 'In', right: true, r: (r) => (r.qty_in ? qty(r.qty_in) : '') }, { h: 'Out', right: true, r: (r) => (r.qty_out ? qty(r.qty_out) : '') }, { h: 'Unit cost', right: true, r: (r) => rs(r.unit_cost) }]} /></div></Modal>;
}
