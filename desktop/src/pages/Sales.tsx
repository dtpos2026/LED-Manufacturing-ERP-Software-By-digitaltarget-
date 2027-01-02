import { type PriceLine, lineAmount, lineRate, amountText, fromRateDb, onQty, onRate, onTotal, rateText } from '@/lib/price';
import { useState } from 'react';
import { Plus, Trash2, Banknote, MessageCircle } from 'lucide-react';
import { openWhatsApp } from '@/lib/whatsapp';
import { PageTitle } from '@/components/ui';
import { Btn, Field, Inp, Sel, Modal, Table, Toolbar, DateRange, Stat, ReasonDialog, DeleteBtn, useQuery, useAct, rs, qty, toPaisa, iso, monthStart, statusChip } from '@/components/kit';
import { PrintBar } from '@/components/PrintBar';
import { longDate } from '@/lib/format';
import { call } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { useShowWarranty, useShowBatchFields } from '@/lib/prefs';

interface Inv { id: number; invoice_no: string; customer_name: string; invoice_date: string; total: number; paid_amount: number; settled: number; due: number; payment_status: string; status: string }
interface Bank { id: number; name: string }
interface Prod { id: number; name: string; qty: number; default_sale_price?: number }

export default function Sales() {
  const [from, setFrom] = useState(monthStart()), [to, setTo] = useState(iso()); const { can } = useAuth();
  const list = useQuery<Inv[]>('sales:list', { from, to });
  const [form, setForm] = useState(false), [view, setView] = useState<number | null>(null), [rcpt, setRcpt] = useState(false);
  const live = (list.data ?? []).filter((r) => r.status === 'POSTED');
  return (<>
    <PageTitle title="Sales & Invoices" sub="Sell finished bulbs from the Trade warehouse. Cost of goods sold is booked automatically." />
    <div className="grid grid-cols-3 gap-4 mb-4"><Stat label="Sales (period)" value={'PKR ' + rs(live.reduce((s, r) => s + r.total, 0))} /><Stat label="Received" value={'PKR ' + rs(live.reduce((s, r) => s + r.settled, 0))} tone="green" /><Stat label="Outstanding" value={'PKR ' + rs(live.reduce((s, r) => s + r.due, 0))} tone="red" /></div>
    <Toolbar><DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} /><div className="flex-1" />{can('accounts.post') && <Btn onClick={() => setRcpt(true)}><Banknote size={16} />Receive payment</Btn>}<Btn kind="primary" onClick={() => setForm(true)}><Plus size={16} />New invoice</Btn></Toolbar>
    <Table<Inv> rows={list.data ?? []} onRow={(r) => setView(r.id)} empty={list.loading ? 'Loading…' : 'No invoices in this period.'} cols={[
      { h: 'Invoice', r: (r) => <b>{r.invoice_no}</b> }, { h: 'Date', r: (r) => longDate(r.invoice_date) }, { h: 'Customer', r: (r) => r.customer_name }, { h: 'Total (PKR)', right: true, r: (r) => rs(r.total) }, { h: 'Received', right: true, r: (r) => rs(r.settled) },
      { h: 'Due', right: true, r: (r) => rs(r.due) }, { h: 'Payment', r: (r) => statusChip(r.payment_status) }, { h: 'Status', r: (r) => statusChip(r.status) }]} />
    <p className="text-xs text-muted mt-2">A payment received without choosing an invoice is applied to the customer's oldest unpaid invoice automatically, so these dues agree with the Customers screen.</p>
    {form && <SaleForm onClose={() => setForm(false)} onSaved={(id) => { setForm(false); list.reload(); setView(id); }} />}
    {view && <InvoiceView id={view} onClose={() => { setView(null); list.reload(); }} />}
    {rcpt && <ReceiptForm onClose={() => setRcpt(false)} onSaved={() => { setRcpt(false); list.reload(); }} />}
  </>);
}

function SaleForm({ edit, onClose, onSaved }: { edit?: any; onClose: () => void; onSaved: (id: number) => void }) {
  const showW = useShowBatchFields();
  const custs = useQuery<{ id: number; name: string; balance: number }[]>('customers:list'), prods = useQuery<Prod[]>('items:list', { type: 'FINISHED' }), banks = useQuery<Bank[]>('banks:list'); const { act, busy } = useAct();
  const p2 = (n: number) => (n ? String(n / 100) : '');
  const [f, setF] = useState(edit ? { customerId: edit.customer_id, date: edit.invoice_date, discount: p2(edit.discount), paid: p2(edit.paid_amount - (edit.later_paid ?? 0)), method: edit.payment_method === 'BANK' ? 'BANK' : 'CASH', bankId: edit.bank_account_id ?? 0, notes: edit.notes ?? '' } : { customerId: 0, date: iso(), discount: '', paid: '', method: 'CASH', bankId: 0, notes: '' });
  type SL = PriceLine & { productId: number; batch: string; expiry: string };
  const [L, setL] = useState<SL[]>(edit ? edit.lines.map((l: any) => ({ productId: l.product_item_id, ...fromRateDb(l.qty, l.rate), batch: l.batch_no ?? '', expiry: l.printed_expiry_date ?? '' })) : [{ productId: 0, qty: '', rate: '', batch: '', expiry: '' }]);
  const own = (id: number) => (edit ? edit.lines.filter((l: any) => l.product_item_id === id).reduce((s: number, l: any) => s + l.qty, 0) : 0);   // this invoice's own pieces are available again while editing
  const amt = (l: (typeof L)[0]) => lineAmount(l), sub = L.reduce((s, l) => s + amt(l), 0), total = sub - toPaisa(f.discount);
  const set = (i: number, p: Partial<(typeof L)[0]>) => setL(L.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const pick = async (i: number, id: number) => {
    const pr = prods.data?.find((x) => x.id === id); set(i, { productId: id, ...(pr?.default_sale_price ? { rate: rateText(pr.default_sale_price), exact: undefined, tot: undefined } : {}) });
    if (id) { const b = await call<{ batch_no?: string; expiry?: string }>('sales:batch', { productId: id }).catch(() => ({})) as { batch_no?: string; expiry?: string }; setL((cur: SL[]) => cur.map((l: SL, k: number) => (k === i ? { ...l, productId: id, batch: b.batch_no ?? '', expiry: b.expiry ?? '' } : l))); }
  };
  const save = async () => {
    const paid = toPaisa(f.paid);
    const data = { customerId: f.customerId, date: f.date, discount: toPaisa(f.discount), paid, method: paid > 0 ? f.method : 'CREDIT', bankAccountId: f.method === 'BANK' && f.bankId ? f.bankId : null, notes: f.notes || undefined,
      lines: L.map((l) => ({ productId: l.productId, qty: Number(l.qty), rate: lineRate(l), batchNo: l.batch || null, expiry: l.expiry || null })) };
    const r = edit ? await act<number>('sales:update', { id: edit.id, data }, 'Invoice corrected') : await act<number>('sales:create', data, 'Invoice created');
    if (r !== undefined) onSaved(edit ? edit.id : r);
  };
  const bad = L.some((l) => l.productId && prods.data && Number(l.qty) > (prods.data.find((p) => p.id === l.productId)?.qty ?? 0) + own(l.productId));
  const ok = f.customerId && L.every((l) => l.productId && Number(l.qty) > 0) && total >= 0 && !bad;
  return <Modal wide title={edit ? `Edit invoice ${edit.invoice_no}` : 'New sales invoice'} onClose={onClose} footer={<><div className="mr-auto self-center text-sm">Total <b className="text-lg">PKR {rs(total)}</b> · Due <b>PKR {rs(Math.max(0, total - toPaisa(f.paid) - (edit?.later_paid ?? 0) - (edit?.applied ?? 0)))}</b></div><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !ok} onClick={save}>{edit ? 'Save changes' : 'Create invoice'}</Btn></>}>
    {edit && <p className="text-sm mb-3 p-2 rounded bg-amber-50 text-amber-900">Same invoice number is kept. Stock and accounts are corrected automatically.{(edit.later_paid ?? 0) > 0 && <> Payments received later (PKR {rs(edit.later_paid)}) stay as they are.</>}</p>}
    <div className="grid grid-cols-4 gap-4 mb-4"><Field label="Customer" className="col-span-2"><Sel value={f.customerId || ''} onChange={(e) => setF({ ...f, customerId: Number(e.target.value) })}><option value="">Select customer…</option>{custs.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Sel></Field><Field label="Date"><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
      <Field label="Previous balance"><Inp readOnly disabled value={rs(custs.data?.find((c) => c.id === f.customerId)?.balance ?? 0)} /></Field></div>
    <table className={`tbl mb-2 ${showW ? '' : 'hide-w'}`}><thead><tr><th>Product</th><th className="r" style={{ width: 100 }}>Qty</th><th className="r" style={{ width: 130 }}>Rate (PKR)</th><th className="wcol" style={{ width: 120 }}>Batch</th><th className="wcol" style={{ width: 150 }}>Printed expiry</th><th className="r" style={{ width: 140 }}>Total (PKR)</th><th style={{ width: 44 }} /></tr></thead>
      <tbody>{L.map((l, i) => { const pr = prods.data?.find((p) => p.id === l.productId); return <tr key={i}><td><Sel value={l.productId || ''} onChange={(e) => void pick(i, Number(e.target.value))}><option value="">Select…</option>{prods.data?.map((p) => <option key={p.id} value={p.id}>{p.name} — {qty(p.qty)} in stock</option>)}</Sel></td>
        <td><Inp type="number" min={0} step="any" value={l.qty} style={Number(l.qty) > (pr ? pr.qty + own(l.productId) : Infinity) ? { borderColor: '#DC2626' } : undefined} onChange={(e) => setL(L.map((x, k) => (k === i ? { ...x, ...onQty(x, e.target.value) } : x)))} /></td><td><Inp type="number" min={0} step="any" value={l.rate} onChange={(e) => setL(L.map((x, k) => (k === i ? { ...x, ...onRate(x, e.target.value) } : x)))} /></td>
        <td className="wcol"><Inp value={l.batch} onChange={(e) => set(i, { batch: e.target.value })} /></td><td className="wcol"><Inp type="date" value={l.expiry} onChange={(e) => set(i, { expiry: e.target.value })} /></td><td><Inp type="number" min={0} step="any" className="text-right font-semibold" value={amountText(l)} placeholder="Total" onChange={(e) => setL(L.map((x, k) => (k === i ? { ...x, ...onTotal(x, e.target.value) } : x)))} /></td>
        <td>{L.length > 1 && <Btn sm aria-label="Remove" onClick={() => setL(L.filter((_, k) => k !== i))}><Trash2 size={14} /></Btn>}</td></tr>; })}</tbody></table>
    <Btn sm onClick={() => setL([...L, { productId: 0, qty: '', rate: '', batch: '', expiry: '' }])}><Plus size={14} />Add line</Btn>
    {bad && <div className="text-sm text-red-600 mt-2">Quantity is more than the stock in the Trade warehouse.</div>}
    <div className="grid grid-cols-4 gap-4 mt-5"><Field label="Discount (PKR)"><Inp type="number" min={0} step="0.01" value={f.discount} onChange={(e) => setF({ ...f, discount: e.target.value })} /></Field><Field label="Received now (PKR)"><Inp type="number" min={0} step="0.01" value={f.paid} onChange={(e) => setF({ ...f, paid: e.target.value })} /></Field>
      <Field label="Received by"><Sel value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="CASH">Cash</option><option value="BANK">Bank</option></Sel></Field>
      {f.method === 'BANK' && <Field label="Bank account"><Sel value={f.bankId || ''} onChange={(e) => setF({ ...f, bankId: Number(e.target.value) })}><option value="">Default bank</option>{banks.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel></Field>}
      <Field label="Notes" className="col-span-4"><Inp value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field></div></Modal>;
}

/** Printable invoice. Terms printed are the snapshot saved with the invoice, so later edits never change old invoices. */
function InvoiceView({ id, onClose }: { id: number; onClose: () => void }) {
  const showW = useShowWarranty();
  const q = useQuery<any>('sales:get', { id }); const { act } = useAct(); const { can } = useAuth(); const { theme } = useTheme(); const [rev, setRev] = useState(false), [ed, setEd] = useState(false); const s = q.data;
  const lang = s?.company?.invoice_footer_lang ?? 'both';
  return <Modal wide title={s ? `Invoice ${s.invoice_no}` : 'Invoice'} onClose={onClose} footer={s && <>{can('transactions.reverse') && <DeleteBtn kind="sale" id={id} onDone={onClose} />}{s.status === 'POSTED' && can('sales.manage') && <Btn onClick={() => setEd(true)}>Edit</Btn>}{s.status === 'POSTED' && can('transactions.reverse') && <Btn kind="danger" onClick={() => setRev(true)}>Reverse invoice</Btn>}<Btn onClick={() => void openWhatsApp(s.customer_phone, `Dear ${s.customer_name}, invoice ${s.invoice_no} dated ${longDate(s.invoice_date)}: total Rs ${rs(s.total)}, balance Rs ${rs(s.due)}. Thank you - ${s.company?.name}`)}><MessageCircle size={16} />WhatsApp</Btn><div className="mr-auto" /><PrintBar name={`Invoice-${s.invoice_no}`} doc={{ kind: 'sale', data: s }} /></>}>
    {s && <div className="print-area bg-white text-black p-8 text-[13px]" style={{ minHeight: 500 }}>
      <div className="flex justify-between items-start border-b-2 pb-4" style={{ borderColor: theme.primary }}>
        <div className="flex items-start gap-4">{s.company?.logo_path && <img src={s.company.logo_path} alt="" className="max-h-20 max-w-[160px] object-contain" />}<div><div className="text-2xl font-black" style={{ color: theme.primary }}>{s.company?.name}</div><div className="text-xs">{s.company?.tagline}</div><div className="text-xs mt-1">{s.company?.address} {s.company?.phone && `· ${s.company.phone}`}</div>{s.company?.ntn && <div className="text-xs">NTN: {s.company.ntn}</div>}{s.company?.email && <div className="text-xs">{s.company.email}</div>}</div></div>
        <div className="text-right"><div className="text-xl font-extrabold tracking-wide">SALES INVOICE</div><div className="font-bold">{s.invoice_no}</div><div>{longDate(s.invoice_date)}</div>{s.status === 'REVERSED' && <div className="text-red-600 font-black text-lg">REVERSED</div>}</div></div>
      <div className="my-4"><div className="text-[11px] uppercase text-gray-500">Bill to</div><div className="font-bold text-base">{s.customer_name}</div><div>{s.customer_phone} {s.customer_address}</div></div>
      <table className={`w-full border-collapse ${showW ? '' : 'hide-w'}`}><thead><tr style={{ background: theme.primary, color: '#fff' }}>{['#', 'Description', 'Batch', 'Expiry', 'Qty', 'Rate', 'Amount'].map((h, i) => <th key={h} className={`px-2 py-1.5 ${i > 3 ? 'text-right' : 'text-left'} ${h === 'Batch' || h === 'Expiry' ? 'wcol' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{s.lines.map((l: any, i: number) => <tr key={l.id} className="border-b border-gray-200"><td className="px-2 py-1.5">{i + 1}</td><td className="px-2">{l.name}</td><td className="px-2 wcol">{l.batch_no}</td><td className="px-2 wcol">{l.printed_expiry_date ? longDate(l.printed_expiry_date) : ''}</td><td className="px-2 text-right">{qty(l.qty)}</td><td className="px-2 text-right">{rs(l.rate)}</td><td className="px-2 text-right">{rs(l.amount)}</td></tr>)}</tbody></table>
      <div className="flex justify-end mt-3"><div className="w-64 space-y-1"><div className="flex justify-between"><span>Subtotal</span><span>{rs(s.subtotal)}</span></div>{s.discount > 0 && <div className="flex justify-between"><span>Discount</span><span>-{rs(s.discount)}</span></div>}
        <div className="flex justify-between font-extrabold text-base border-t border-black pt-1"><span>Total (PKR)</span><span>{rs(s.total)}</span></div><div className="flex justify-between"><span>Received</span><span>{rs(s.settled)}</span></div><div className="flex justify-between font-bold"><span>Balance due</span><span>{rs(s.total - s.settled)}</span></div></div></div>
      {(s.terms_snapshot_en || s.terms_snapshot_ur) && <div className="mt-6 pt-3 border-t border-gray-300 text-[11px] leading-relaxed"><div className="font-bold mb-1">Terms & Conditions</div>
        {lang !== 'ur' && s.terms_snapshot_en && <div className="whitespace-pre-line">{s.terms_snapshot_en}</div>}
        {lang !== 'en' && s.terms_snapshot_ur && <div dir="rtl" lang="ur" className="whitespace-pre-line mt-2 text-[13px]" style={{ fontFamily: '"Noto Nastaliq Urdu","Jameel Noori Nastaleeq","Segoe UI",serif' }}>{s.terms_snapshot_ur}</div>}</div>}
      <div className="mt-8 flex justify-between text-xs"><div className="border-t border-black pt-1 w-40 text-center">Customer signature</div><div className="border-t border-black pt-1 w-40 text-center">Authorised signature</div></div>
      <div className="text-center text-[10px] text-gray-500 mt-4">{theme.footerText}</div></div>}
    {ed && s && <SaleForm edit={s} onClose={() => setEd(false)} onSaved={() => { setEd(false); q.reload(); }} />}
    {rev && <ReasonDialog danger title="Reverse invoice" confirm="Reverse" onClose={() => setRev(false)} onSubmit={async (reason) => { const r = await act('sales:reverse', { id, reason }, 'Invoice reversed'); setRev(false); if (r !== undefined) onClose(); }} />}</Modal>;
}

function ReceiptForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const custs = useQuery<{ id: number; name: string; balance: number }[]>('customers:list'), banks = useQuery<Bank[]>('banks:list'); const { act, busy } = useAct();
  const [f, setF] = useState({ partyId: 0, invoiceId: 0, amount: '', method: 'CASH', bankId: 0, date: iso(), notes: '' }); const inv = useQuery<Inv[]>('sales:list', { customerId: f.partyId || -1 }); const open = (inv.data ?? []).filter((r) => r.status === 'POSTED' && r.due > 0).reverse(); const bal = custs.data?.find((c) => c.id === f.partyId)?.balance;
  const go = async () => { const r = await act('receipts:create', { partyId: f.partyId, invoiceId: f.invoiceId || null, amount: toPaisa(f.amount), method: f.method, bankAccountId: f.method === 'BANK' && f.bankId ? f.bankId : null, date: f.date, notes: f.notes || undefined }, 'Receipt recorded'); if (r !== undefined) onSaved(); };
  return <Modal title="Receive payment from customer" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !f.partyId || !(Number(f.amount) > 0)} onClick={go}>Record receipt</Btn></>}>
    <div className="grid grid-cols-2 gap-4"><Field label="Customer" className="col-span-2" hint={bal !== undefined ? `Currently owes: PKR ${rs(bal)}` : undefined}><Sel value={f.partyId || ''} onChange={(e) => setF({ ...f, partyId: Number(e.target.value), invoiceId: 0 })}><option value="">Select…</option>{custs.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Sel></Field>
      {f.partyId > 0 && <Field label="Against invoice" className="col-span-2" hint="Leave on Automatic for a general payment: it settles the oldest unpaid invoices first."><Sel value={f.invoiceId || ''} onChange={(e) => { const id = Number(e.target.value), r = open.find((o) => o.id === id); setF({ ...f, invoiceId: id, amount: r ? String(r.due / 100) : f.amount }); }}><option value="">Automatic (oldest unpaid invoice first)</option>{open.map((o) => <option key={o.id} value={o.id}>{o.invoice_no} · {longDate(o.invoice_date)} · due PKR {rs(o.due)}</option>)}</Sel></Field>}
      <Field label="Amount (PKR)"><Inp type="number" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field><Field label="Date"><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
      <Field label="Received by"><Sel value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="CASH">Cash</option><option value="BANK">Bank</option></Sel></Field>
      {f.method === 'BANK' && <Field label="Bank account"><Sel value={f.bankId || ''} onChange={(e) => setF({ ...f, bankId: Number(e.target.value) })}><option value="">Default bank</option>{banks.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel></Field>}
      <Field label="Notes" className="col-span-2"><Inp value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field></div></Modal>;
}
