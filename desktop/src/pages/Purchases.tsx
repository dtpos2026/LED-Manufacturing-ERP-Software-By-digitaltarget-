import { type PriceLine, lineAmount, lineRate, amountText, fromRateDb, onQty, onRate, onTotal } from '@/lib/price';
import { useState } from 'react';
import { Plus, Trash2, Banknote } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { Btn, Field, Inp, Sel, Modal, Table, Toolbar, DateRange, Stat, ReasonDialog, DeleteBtn, useQuery, useAct, rs, qty, toPaisa, iso, monthStart, statusChip } from '@/components/kit';
import { PrintBar } from '@/components/PrintBar';
import { longDate } from '@/lib/format';
import { useAuth } from '@/lib/auth';

interface Inv { id: number; invoice_no: string; supplier_name: string; invoice_date: string; subtotal: number; freight: number; total: number; paid_amount: number; payment_status: string; status: string; supplier_invoice_ref?: string }
interface Bank { id: number; name: string }

export default function Purchases() {
  const [from, setFrom] = useState(monthStart()), [to, setTo] = useState(iso()); const { can } = useAuth();
  const list = useQuery<Inv[]>('purchases:list', { from, to });
  const [form, setForm] = useState<false | 'new' | Detail>(false), [view, setView] = useState<number | null>(null), [pay, setPay] = useState<Inv | null>(null);
  const live = (list.data ?? []).filter((r) => r.status === 'POSTED');
  return (<>
    <PageTitle title="Purchases" sub="Buy raw and miscellaneous materials from suppliers into the Assembly Unit." />
    <div className="grid grid-cols-3 gap-4 mb-4"><Stat label="Purchases (period)" value={'PKR ' + rs(live.reduce((s, r) => s + r.total, 0))} /><Stat label="Paid" value={'PKR ' + rs(live.reduce((s, r) => s + r.paid_amount, 0))} tone="green" /><Stat label="Unpaid" value={'PKR ' + rs(live.reduce((s, r) => s + r.total - r.paid_amount, 0))} tone="red" /></div>
    <Toolbar><DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} /><div className="flex-1" />{can('accounts.post') && <Btn onClick={() => setPay({ id: 0 } as Inv)}><Banknote size={16} />Pay supplier</Btn>}<Btn kind="primary" onClick={() => setForm('new')}><Plus size={16} />New purchase</Btn></Toolbar>
    <Table<Inv> rows={list.data ?? []} empty={list.loading ? 'Loading…' : 'No purchases in this period.'} onRow={(r) => setView(r.id)} cols={[
      { h: 'Invoice', k: 'invoice_no' }, { h: 'Date', r: (r) => longDate(r.invoice_date) }, { h: 'Supplier', r: (r) => <b>{r.supplier_name}</b> }, { h: 'Their ref', r: (r) => r.supplier_invoice_ref ?? '' },
      { h: 'Freight', right: true, r: (r) => rs(r.freight) }, { h: 'Total (PKR)', right: true, r: (r) => rs(r.total) }, { h: 'Paid', right: true, r: (r) => rs(r.paid_amount) }, { h: 'Payment', r: (r) => statusChip(r.payment_status) }, { h: 'Status', r: (r) => statusChip(r.status) }]} />
    {form && <PurchaseForm edit={form === 'new' ? undefined : form} onClose={() => setForm(false)} onSaved={() => { setForm(false); list.reload(); }} />}
    {view && <PurchaseView id={view} onClose={() => { setView(null); list.reload(); }} onEdit={(d) => { setView(null); setForm(d); }} onPay={(d) => { setView(null); setPay(d as unknown as Inv); }} />}
    {pay && <PayForm start={pay} onClose={() => setPay(null)} onSaved={() => { setPay(null); list.reload(); }} />}
  </>);
}

function PurchaseForm({ edit, onClose, onSaved }: { edit?: Detail; onClose: () => void; onSaved: () => void }) {
  const sups = useQuery<{ id: number; name: string }[]>('suppliers:list'), mats = useQuery<{ id: number; name: string; unit: string }[]>('items:list', { type: 'MATERIAL' }), banks = useQuery<Bank[]>('banks:list');
  const { act, busy } = useAct();
  const inlinePaid = edit ? edit.paid_amount - (edit.later_paid ?? 0) : 0, p2 = (n: number) => (n ? String(n / 100) : '');
  const [f, setF] = useState(edit ? { supplierId: edit.supplier_id, date: edit.invoice_date, ref: edit.supplier_invoice_ref ?? '', freight: p2(edit.freight), paid: p2(inlinePaid), method: edit.payment_method === 'BANK' ? 'BANK' : 'CASH', bankId: edit.bank_account_id ?? 0, notes: edit.notes ?? '' }
    : { supplierId: 0, date: iso(), ref: '', freight: '', paid: '', method: 'CASH', bankId: 0, notes: '' });
  const [L, setL] = useState(edit ? edit.lines.map((l) => ({ itemId: l.item_id, ...fromRateDb(l.qty, l.rate) })) : [{ itemId: 0, qty: '', rate: '' } as { itemId: number } & PriceLine]);
  const sub = L.reduce((s, l) => s + lineAmount(l), 0), total = sub + toPaisa(f.freight);
  const set = (i: number, p: Partial<(typeof L)[0]>) => setL(L.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const save = async () => {
    const paid = toPaisa(f.paid);
    const data = { supplierId: f.supplierId, date: f.date, supplierRef: f.ref || undefined, freight: toPaisa(f.freight), paid, method: paid > 0 ? f.method : 'CREDIT', bankAccountId: f.method === 'BANK' && f.bankId ? f.bankId : null, notes: f.notes || undefined, lines: L.map((l) => ({ itemId: l.itemId, qty: Number(l.qty), rate: lineRate(l) })) };
    const r = edit ? await act('purchases:update', { id: edit.id, data }, 'Purchase corrected') : await act('purchases:create', data, 'Purchase saved and stock updated');
    if (r !== undefined) onSaved();
  };
  const ok = f.supplierId && L.every((l) => l.itemId && Number(l.qty) > 0);
  return <Modal wide title={edit ? `Edit purchase ${edit.invoice_no}` : 'New purchase'} onClose={onClose} footer={<><div className="mr-auto self-center text-sm">Total <b className="text-lg">PKR {rs(total)}</b> · Balance due <b>PKR {rs(total - toPaisa(f.paid) - (edit?.later_paid ?? 0))}</b></div><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !ok} onClick={save}>{edit ? 'Save changes' : 'Save purchase'}</Btn></>}>
    {edit && <p className="text-sm mb-3 p-2 rounded bg-amber-50 text-amber-900">Same invoice number is kept. Stock and accounts are corrected automatically.{(edit.later_paid ?? 0) > 0 && <> Payments made later (PKR {rs(edit.later_paid ?? 0)}) stay as they are.</>}</p>}
    <div className="grid grid-cols-4 gap-4 mb-4">
      <Field label="Supplier" className="col-span-2"><Sel value={f.supplierId || ''} onChange={(e) => setF({ ...f, supplierId: Number(e.target.value) })}><option value="">Select supplier…</option>{sups.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Sel></Field>
      <Field label="Date"><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field><Field label="Supplier's invoice no."><Inp value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /></Field></div>
    <table className="tbl mb-2"><thead><tr><th>Material</th><th className="r" style={{ width: 130 }}>Qty</th><th className="r" style={{ width: 150 }}>Rate (PKR)</th><th className="r" style={{ width: 160 }}>Total (PKR)</th><th style={{ width: 44 }} /></tr></thead>
      <tbody>{L.map((l, i) => <tr key={i}><td><Sel value={l.itemId || ''} onChange={(e) => set(i, { itemId: Number(e.target.value) })}><option value="">Select…</option>{mats.data?.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}</Sel></td>
        <td><Inp type="number" min={0} step="any" value={l.qty} onChange={(e) => set(i, onQty(l, e.target.value))} /></td><td><Inp type="number" min={0} step="any" value={l.rate} onChange={(e) => set(i, onRate(l, e.target.value))} /></td>
        <td><Inp type="number" min={0} step="any" className="text-right font-semibold" value={amountText(l)} placeholder="Total" onChange={(e) => set(i, onTotal(l, e.target.value))} /></td><td>{L.length > 1 && <Btn sm onClick={() => setL(L.filter((_, k) => k !== i))} aria-label="Remove"><Trash2 size={14} /></Btn>}</td></tr>)}</tbody></table>
    <Btn sm onClick={() => setL([...L, { itemId: 0, qty: '', rate: '' }])}><Plus size={14} />Add line</Btn>
    <div className="grid grid-cols-4 gap-4 mt-5">
      <Field label="Freight / carriage (PKR)" hint="Spread over the items so it becomes part of their cost."><Inp type="number" min={0} step="0.01" value={f.freight} onChange={(e) => setF({ ...f, freight: e.target.value })} /></Field>
      <Field label={edit ? "Paid with the invoice (PKR)" : "Paid now (PKR)"}><Inp type="number" min={0} step="0.01" value={f.paid} onChange={(e) => setF({ ...f, paid: e.target.value })} /></Field>
      <Field label="Paid by"><Sel value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="CASH">Cash</option><option value="BANK">Bank</option></Sel></Field>
      {f.method === 'BANK' && <Field label="Bank account"><Sel value={f.bankId || ''} onChange={(e) => setF({ ...f, bankId: Number(e.target.value) })}><option value="">Default bank</option>{banks.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel></Field>}
      <Field label="Notes" className="col-span-4"><Inp value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field></div></Modal>;
}

interface Detail extends Inv { supplier_id: number; payment_method: string; bank_account_id: number | null; later_paid?: number; lines: { item_id: number; name: string; unit: string; qty: number; rate: number; amount: number; freight_alloc: number }[]; notes?: string }
function PurchaseView({ id, onClose, onEdit, onPay }: { id: number; onClose: () => void; onEdit: (d: Detail) => void; onPay: (d: Detail) => void }) {
  const q = useQuery<Detail>('purchases:get', { id }); const co = useQuery<{ name: string }>('settings:get'); const { act } = useAct(); const { can } = useAuth(); const [rev, setRev] = useState(false); const d = q.data;
  return <Modal wide title={d ? `Purchase ${d.invoice_no}` : 'Purchase'} onClose={onClose} footer={d && <>{d.status === 'POSTED' && can('purchases.manage') && <Btn onClick={() => onEdit(d)}>Edit</Btn>}{d.status === 'POSTED' && d.total > d.paid_amount && can('accounts.post') && <Btn onClick={() => onPay(d)}>Pay balance</Btn>}{can('transactions.reverse') && <DeleteBtn kind="purchase" id={id} onDone={onClose} />}{d.status === 'POSTED' && can('transactions.reverse') && <Btn kind="danger" onClick={() => setRev(true)}>Reverse purchase</Btn>}<div className="mr-auto" /><PrintBar name={`Purchase-${d.invoice_no}`} doc={{ kind: 'purchase', data: d }} /></>}>
    {d && <div className="print-area bg-white text-black"><div className="flex justify-between items-start border-b-2 border-black pb-2 mb-3"><div className="text-xl font-black">{co.data?.name}</div><div className="text-right"><div className="font-extrabold">PURCHASE INVOICE</div><div className="font-bold">{d.invoice_no}</div></div></div><div className="grid grid-cols-4 gap-3 mb-4 text-sm"><div><div className="text-muted">Supplier</div><b>{d.supplier_name}</b></div><div><div className="text-muted">Date</div><b>{longDate(d.invoice_date)}</b></div><div><div className="text-muted">Payment</div>{statusChip(d.payment_status)}</div><div><div className="text-muted">Status</div>{statusChip(d.status)}</div></div>
      <Table dense rows={d.lines} cols={[{ h: 'Material', r: (r) => r.name }, { h: 'Qty', right: true, r: (r) => qty(r.qty) + ' ' + r.unit }, { h: 'Rate', right: true, r: (r) => rs(r.rate) }, { h: 'Amount', right: true, r: (r) => rs(r.amount) }, { h: 'Freight share', right: true, r: (r) => rs(r.freight_alloc) }, { h: 'Landed cost / unit', right: true, r: (r) => rs(Math.round((r.amount + r.freight_alloc) / r.qty)) }]} />
      <div className="text-right mt-3 text-sm space-y-0.5"><div>Subtotal {rs(d.subtotal)}</div><div>Freight {rs(d.freight)}</div><div className="font-bold text-base">Total PKR {rs(d.total)}</div><div>Paid {rs(d.paid_amount)} · Due {rs(d.total - d.paid_amount)}</div></div></div>}
    {rev && <ReasonDialog danger title="Reverse purchase" confirm="Reverse" onClose={() => setRev(false)} onSubmit={async (reason) => { const r = await act('purchases:reverse', { id, reason }, 'Purchase reversed'); setRev(false); if (r !== undefined) onClose(); }} />}</Modal>;
}

function PayForm({ start, onClose, onSaved }: { start: Inv; onClose: () => void; onSaved: () => void }) {
  const sups = useQuery<{ id: number; name: string; balance: number }[]>('suppliers:list'), banks = useQuery<Bank[]>('banks:list'); const { act, busy } = useAct();
  const [f, setF] = useState({ partyId: (start as any).supplier_id ?? 0, invoiceId: start.id || 0, amount: start.id ? String((start.total - start.paid_amount) / 100) : '', method: 'CASH', bankId: 0, date: iso(), notes: '' });
  const inv = useQuery<Inv[]>('purchases:list', { supplierId: f.partyId || -1 });
  const open = (inv.data ?? []).filter((r) => r.status === 'POSTED' && r.total > r.paid_amount).sort((a, b) => a.invoice_date.localeCompare(b.invoice_date) || a.id - b.id);
  const bal = sups.data?.find((s) => s.id === f.partyId)?.balance;
  const pickInvoice = (id: number) => { const r = open.find((o) => o.id === id); setF({ ...f, invoiceId: id, amount: r ? String((r.total - r.paid_amount) / 100) : f.amount }); };
  const go = async () => { const r = await act('payments:create', { partyId: f.partyId, invoiceId: f.invoiceId || null, amount: toPaisa(f.amount), method: f.method, bankAccountId: f.method === 'BANK' && f.bankId ? f.bankId : null, date: f.date, notes: f.notes || undefined }, 'Payment recorded'); if (r !== undefined) onSaved(); };
  return <Modal title="Pay supplier" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !f.partyId || !(Number(f.amount) > 0)} onClick={go}>Record payment</Btn></>}>
    <div className="grid grid-cols-2 gap-4"><Field label="Supplier" className="col-span-2" hint={bal !== undefined ? `Currently owed: PKR ${rs(bal)}` : undefined}><Sel value={f.partyId || ''} onChange={(e) => setF({ ...f, partyId: Number(e.target.value), invoiceId: 0 })}><option value="">Select…</option>{sups.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Sel></Field>
      {f.partyId > 0 && <Field label="Against invoice" className="col-span-2" hint="Pick the invoice this payment is for so it shows Paid. Leave on account only for advances."><Sel value={f.invoiceId || ''} onChange={(e) => pickInvoice(Number(e.target.value))}><option value="">On account (no particular invoice)</option>{open.map((o) => <option key={o.id} value={o.id}>{o.invoice_no} · {longDate(o.invoice_date)} · due PKR {rs(o.total - o.paid_amount)}</option>)}</Sel></Field>}
      <Field label="Amount (PKR)"><Inp type="number" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field><Field label="Date"><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
      <Field label="Paid by"><Sel value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="CASH">Cash</option><option value="BANK">Bank</option></Sel></Field>
      {f.method === 'BANK' && <Field label="Bank account"><Sel value={f.bankId || ''} onChange={(e) => setF({ ...f, bankId: Number(e.target.value) })}><option value="">Default bank</option>{banks.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel></Field>}
      <Field label="Notes" className="col-span-2"><Inp value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field></div></Modal>;
}
