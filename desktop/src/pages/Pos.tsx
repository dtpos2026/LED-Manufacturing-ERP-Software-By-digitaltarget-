import { useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircle, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { Btn, Field, Inp, Modal, Sel, useAct, useQuery, qty, rs, toPaisa } from '@/components/kit';
import { PrintBar } from '@/components/PrintBar';
import { call } from '@/lib/api';
import { longDate } from '@/lib/format';
import { openWhatsApp } from '@/lib/whatsapp';

interface Prod { id: number; sku: string; name: string; qty: number; default_sale_price?: number }
interface Cust { id: number; name: string; phone?: string }
interface Bank { id: number; name: string }
interface Line { id: number; name: string; qty: number; rate: number }   // rate in paisa

/** Fast counter sale: scan/type a SKU, press Enter, take payment, print an 80 mm receipt. Posts a normal sales invoice, so stock and accounts stay correct. */
export default function Pos() {
  const products = useQuery<Prod[]>('items:list', { type: 'FINISHED' }), custs = useQuery<Cust[]>('customers:list'), banks = useQuery<Bank[]>('banks:list');
  const { act, busy } = useAct(); const search = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(''), [cart, setCart] = useState<Line[]>([]), [walkIn, setWalkIn] = useState(0), [cust, setCust] = useState(0), [discount, setDiscount] = useState(''), [method, setMethod] = useState('CASH'), [bank, setBank] = useState(0), [tendered, setTendered] = useState(''), [receiptId, setReceiptId] = useState(0);
  useEffect(() => { void call<number>('pos:walkin').then(setWalkIn).catch(() => undefined); search.current?.focus(); }, []);
  const list = useMemo(() => (products.data ?? []).filter((p) => `${p.name} ${p.sku}`.toLowerCase().includes(q.trim().toLowerCase())), [products.data, q]);
  const add = (p: Prod) => setCart((c) => (c.some((l) => l.id === p.id) ? c.map((l) => (l.id === p.id ? { ...l, qty: l.qty + 1 } : l)) : [...c, { id: p.id, name: p.name, qty: 1, rate: p.default_sale_price ?? 0 }]));
  const onEnter = () => { const exact = (products.data ?? []).find((p) => p.sku.toLowerCase() === q.trim().toLowerCase()) ?? (list.length === 1 ? list[0] : undefined); if (exact) { add(exact); setQ(''); } };
  const sub = cart.reduce((t, l) => t + Math.round(l.qty * l.rate), 0), disc = Math.min(toPaisa(discount), sub), total = sub - disc;
  const customerId = cust || walkIn, paid = method === 'CREDIT' ? 0 : total, given = tendered === '' ? total : toPaisa(tendered), change = Math.max(0, given - total);
  const stockOf = (id: number) => products.data?.find((p) => p.id === id)?.qty ?? 0;
  const problem = !cart.length ? 'Cart is empty' : cart.some((l) => l.qty > stockOf(l.id)) ? 'Not enough stock for some items' : method === 'CREDIT' && !cust ? 'Choose a customer for credit sales' : method === 'BANK' && !bank ? 'Choose a bank account' : method !== 'CREDIT' && given < total ? 'Amount given is less than the total' : '';
  const complete = async () => {
    const id = await act<number>('sales:create', { customerId, discount: disc, paid, method, bankAccountId: method === 'BANK' ? bank : null, notes: 'POS sale', lines: cart.map((l) => ({ productId: l.id, qty: l.qty, rate: l.rate })) });
    if (id) { setReceiptId(id); setCart([]); setDiscount(''); setTendered(''); products.reload(); search.current?.focus(); }
  };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'F9' && !problem && !busy) void complete(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });   // F9 = complete sale
  return (<><PageTitle title="POS Counter" sub="Scan or type a product code, press Enter, take payment. F9 completes the sale." />
    <div className="grid gap-4" style={{ gridTemplateColumns: '1fr 440px' }}>
      <div>
        <input ref={search} className="inp mb-3 !text-base" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onEnter()} placeholder="Scan barcode / type product code or name…" />
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
          {list.map((p) => <button key={p.id} disabled={p.qty <= 0} onClick={() => add(p)} className="card p-4 text-left hover:shadow-lg transition disabled:opacity-50"><ShoppingBag size={18} style={{ color: 'var(--primary)' }} /><div className="font-bold mt-2 leading-tight">{p.name}</div><div className="text-xs text-muted">{p.sku}</div><div className="flex justify-between mt-2"><b>Rs {rs(p.default_sale_price ?? 0)}</b><span className={`text-xs ${p.qty <= 0 ? 'text-red-600' : 'text-muted'}`}>{p.qty <= 0 ? 'Out of stock' : `${qty(p.qty)} in stock`}</span></div></button>)}
          {!list.length && <div className="text-muted p-6">No finished products found.</div>}</div>
      </div>
      <div className="card p-4 flex flex-col" style={{ minHeight: 520 }}>
        <div className="flex-1 overflow-y-auto">{!cart.length ? <div className="text-muted text-center mt-16">Cart is empty</div> : cart.map((l) => (
          <div key={l.id} className="border-b border-[var(--line)] py-2"><div className="flex justify-between gap-2"><div className="font-semibold leading-tight">{l.name}</div><button aria-label="Remove" onClick={() => setCart(cart.filter((x) => x.id !== l.id))}><Trash2 size={16} className="text-red-600" /></button></div>
            <div className="flex items-center gap-2 mt-1"><button className="btn !p-1.5" onClick={() => setCart(cart.map((x) => (x.id === l.id ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))}><Minus size={14} /></button>
              <Inp type="number" min={1} value={l.qty} onChange={(e) => setCart(cart.map((x) => (x.id === l.id ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))} className="!w-16 text-center" />
              <button className="btn !p-1.5" onClick={() => setCart(cart.map((x) => (x.id === l.id ? { ...x, qty: x.qty + 1 } : x)))}><Plus size={14} /></button><span className="text-xs text-muted">×</span>
              <Inp type="number" min={0} value={l.rate / 100} onChange={(e) => setCart(cart.map((x) => (x.id === l.id ? { ...x, rate: toPaisa(e.target.value) } : x)))} className="!w-24" /><b className="ml-auto">{rs(Math.round(l.qty * l.rate))}</b></div>
            {l.qty > stockOf(l.id) && <div className="text-xs text-red-600 mt-1">Only {qty(stockOf(l.id))} in stock</div>}</div>))}</div>
        <div className="pt-3 space-y-2 border-t border-[var(--line)]">
          <div className="grid grid-cols-2 gap-2"><Field label="Customer"><Sel value={cust} onChange={(e) => setCust(Number(e.target.value))}><option value={0}>Walk-in customer</option>{custs.data?.filter((c) => c.id !== walkIn).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Sel></Field>
            <Field label="Discount (Rs)"><Inp type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
            <Field label="Payment"><Sel value={method} onChange={(e) => setMethod(e.target.value)}><option value="CASH">Cash</option><option value="BANK">Bank / Card</option><option value="CREDIT">On credit</option></Sel></Field>
            {method === 'BANK' ? <Field label="Bank account"><Sel value={bank} onChange={(e) => setBank(Number(e.target.value))}><option value={0}>Select…</option>{banks.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel></Field>
              : method === 'CASH' ? <Field label="Amount given (Rs)"><Inp type="number" min={0} value={tendered} onChange={(e) => setTendered(e.target.value)} placeholder={rs(total)} /></Field> : <div />}</div>
          <div className="flex justify-between text-sm"><span>Subtotal</span><span>{rs(sub)}</span></div>{disc > 0 && <div className="flex justify-between text-sm"><span>Discount</span><span>-{rs(disc)}</span></div>}
          <div className="flex justify-between text-2xl font-extrabold"><span>Total</span><span>Rs {rs(total)}</span></div>{method === 'CASH' && change > 0 && <div className="flex justify-between font-bold text-green-700"><span>Change to return</span><span>Rs {rs(change)}</span></div>}
          <Btn kind="primary" className="w-full !py-3 !text-base justify-center" disabled={!!problem || busy} onClick={() => void complete()}>{problem || 'Complete sale (F9)'}</Btn></div>
      </div></div>
    {receiptId > 0 && <Receipt id={receiptId} onClose={() => setReceiptId(0)} />}</>);
}

function Receipt({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useQuery<any>('sales:get', { id }); const s = q.data;
  return <Modal title={s ? `Receipt ${s.invoice_no}` : 'Receipt'} onClose={onClose} footer={s && <><Btn onClick={() => void openWhatsApp(s.customer_phone, `Thank you for shopping at ${s.company?.name}. Receipt ${s.invoice_no}, total Rs ${rs(s.total)}.`)}><MessageCircle size={16} />WhatsApp</Btn><PrintBar name={`Receipt-${s.invoice_no}`} doc={{ kind: 'receipt', data: s }} /></>}>
    {s && <div className="print-area bg-white text-black mx-auto text-[12px] leading-snug" style={{ width: 302, padding: 10, fontFamily: 'monospace' }}>
      <div className="text-center">{s.company?.logo_path && <img src={s.company.logo_path} alt="" className="mx-auto max-h-14 object-contain mb-1" />}<div className="font-extrabold text-sm">{s.company?.name}</div><div>{s.company?.address}</div><div>{s.company?.phone}</div></div>
      <div className="border-t border-dashed border-black my-2" /><div className="flex justify-between"><span>{s.invoice_no}</span><span>{longDate(s.invoice_date)}</span></div><div>Customer: {s.customer_name}</div>
      <div className="border-t border-dashed border-black my-2" />{s.lines.map((l: any) => <div key={l.id} className="mb-1"><div>{l.name}</div><div className="flex justify-between"><span>{qty(l.qty)} × {rs(l.rate)}</span><span>{rs(l.amount)}</span></div></div>)}
      <div className="border-t border-dashed border-black my-2" />{s.discount > 0 && <div className="flex justify-between"><span>Discount</span><span>-{rs(s.discount)}</span></div>}
      <div className="flex justify-between font-extrabold text-sm"><span>TOTAL</span><span>Rs {rs(s.total)}</span></div><div className="flex justify-between"><span>Paid</span><span>{rs(s.paid_amount)}</span></div>{s.total - s.paid_amount > 0 && <div className="flex justify-between font-bold"><span>Balance due</span><span>{rs(s.total - s.paid_amount)}</span></div>}
      <div className="border-t border-dashed border-black my-2" /><div className="text-center">Thank you! Please keep this receipt for warranty.</div></div>}</Modal>;
}
