import { useMemo, useState } from 'react';
import { collection, orderBy, query } from 'firebase/firestore';
import { COLLECTIONS } from '@dt/contracts';
import { Plus, Printer } from 'lucide-react';
import { db } from '@/firebase';
import { useAuth } from '@/auth';
import { useLive } from '@/lib/data';
import { callFn, dateOf, money } from '@/lib/fn';
import { Empty, Field, Modal, Pill, Title, FunctionsNotice } from '@/components/ui';

interface Inv { id: string; invoiceNo: string; companyId: string; items: { description: string; qty: number; rate: number }[]; subtotal: number; discount: number; total: number; paidAmount: number; status: string; issuedAt: number; dueDate: number }
interface Pay { id: string; invoiceNo: string; companyId: string; amount: number; method: string; receivedAt: number; reference?: string }
interface Co { id: string; name: string }
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export default function Billing() {
  const { role } = useAuth(); const can = role === 'superAdmin' || role === 'billing';
  const inv = useLive<Inv>(query(collection(db, COLLECTIONS.billing), orderBy('issuedAt', 'desc')));
  const pay = useLive<Pay>(query(collection(db, COLLECTIONS.payments), orderBy('receivedAt', 'desc')));
  const cos = useLive<Co>(query(collection(db, COLLECTIONS.companies)));
  const name = useMemo(() => Object.fromEntries(cos.rows.map((c) => [c.id, c.name])), [cos.rows]);
  const [form, setForm] = useState<{ companyId: string; description: string; qty: string; rate: string; discount: string } | null>(null);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const create = async () => {
    if (!form) return; setErr('');
    try { await callFn('createInvoice', { companyId: form.companyId, items: [{ description: form.description, qty: Number(form.qty), rate: Number(form.rate) }], discount: Number(form.discount || 0) }); setForm(null); } catch (e) { setErr((e as Error).message); }
  };
  const receive = async (i: Inv) => {
    const a = Number(prompt(`Amount received for ${i.invoiceNo}? (balance ${money(i.total - i.paidAmount)})`)); if (!(a > 0)) return;
    const method = (prompt('Method: cash, bank, jazzcash, easypaisa, cheque, other', 'cash') ?? 'cash').trim();
    try { await callFn('recordPayment', { invoiceId: i.id, amount: a, method }); setMsg('Payment recorded.'); } catch (e) { setMsg((e as Error).message); }
  };
  const voidIt = async (i: Inv) => { const reason = prompt(`Reason for voiding ${i.invoiceNo}?`)?.trim(); if (!reason) return; try { await callFn('voidInvoice', { invoiceId: i.id, reason }); setMsg('Invoice voided.'); } catch (e) { setMsg((e as Error).message); } };
  const print = (i: Inv) => {
    const w = window.open('', '_blank', 'width=800,height=900'); if (!w) return;
    w.document.write(`<html><head><title>${esc(i.invoiceNo)}</title><style>body{font-family:Arial;padding:32px;color:#222}h1{color:#3C096C}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border-bottom:1px solid #ddd;padding:8px;text-align:left}.r{text-align:right}</style></head><body>
      <h1>Digital Target – Software &amp; Technologies</h1><h2>Invoice ${esc(i.invoiceNo)}</h2><p>Bill to: <b>${esc(name[i.companyId] ?? i.companyId)}</b><br>Issued: ${dateOf(i.issuedAt)} &nbsp; Due: ${dateOf(i.dueDate)}</p>
      <table><tr><th>Description</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr>${i.items.map((x) => `<tr><td>${esc(x.description)}</td><td class="r">${x.qty}</td><td class="r">${money(x.rate)}</td><td class="r">${money(x.qty * x.rate)}</td></tr>`).join('')}</table>
      <p class="r">Subtotal ${money(i.subtotal)}<br>Discount ${money(i.discount)}<br><b>Total ${money(i.total)}</b><br>Paid ${money(i.paidAmount)}<br><b>Balance ${money(i.total - i.paidAmount)}</b></p></body></html>`);
    w.document.close(); w.focus(); w.print();
  };
  const tone = (s: string) => (s === 'paid' ? 'green' : s === 'partial' ? 'orange' : s === 'void' ? 'grey' : 'red') as 'green';
  const receivable = inv.rows.filter((i) => i.status !== 'void').reduce((s, i) => s + i.total - i.paidAmount, 0);
  return (<><FunctionsNotice /><Title title="Billing" sub={`Outstanding: ${money(receivable)}`} right={can && <button className="btn btn-primary" onClick={() => { setErr(''); setForm({ companyId: '', description: 'Software licence', qty: '1', rate: '', discount: '' }); }}><Plus size={18} />New Invoice</button>} />
    {msg && <div className="card p-3 mb-4 text-sm">{msg}</div>}
    <div className="card overflow-hidden fade-up mb-6">{inv.error ? <Empty text={inv.error} /> : inv.rows.length === 0 ? <Empty text="No invoices yet." /> : (
      <table className="w-full text-sm"><thead className="bg-soft text-left"><tr><th className="px-5 py-3">Invoice</th><th>Company</th><th>Issued</th><th>Due</th><th className="text-right">Total</th><th className="text-right">Paid</th><th>Status</th><th className="pr-5 text-right">Actions</th></tr></thead><tbody>
        {inv.rows.map((i) => (<tr key={i.id} className="border-t border-line hover:bg-soft/60"><td className="px-5 py-3 font-mono font-semibold">{i.invoiceNo}</td><td>{name[i.companyId] ?? i.companyId}</td><td>{dateOf(i.issuedAt)}</td><td>{dateOf(i.dueDate)}</td><td className="text-right">{money(i.total)}</td><td className="text-right">{money(i.paidAmount)}</td><td><Pill tone={tone(i.status)}>{i.status}</Pill></td>
          <td className="pr-5 text-right whitespace-nowrap space-x-1"><button className="btn btn-ghost !px-2.5 !py-1.5" title="Print" onClick={() => print(i)}><Printer size={15} /></button>
            {can && i.status !== 'paid' && i.status !== 'void' && <button className="btn btn-ghost !px-2.5 !py-1.5" onClick={() => receive(i)}>Receive</button>}
            {role === 'superAdmin' && i.paidAmount === 0 && i.status !== 'void' && <button className="btn btn-ghost !px-2.5 !py-1.5 !text-red-600" onClick={() => voidIt(i)}>Void</button>}</td></tr>))}</tbody></table>)}</div>
    <div className="card overflow-hidden fade-up"><div className="px-6 pt-4 font-bold">Payments</div>{pay.rows.length === 0 ? <Empty text="No payments yet." /> : (
      <table className="w-full text-sm"><thead className="bg-soft text-left"><tr><th className="px-5 py-3">Date</th><th>Invoice</th><th>Company</th><th>Method</th><th className="text-right pr-5">Amount</th></tr></thead><tbody>{pay.rows.map((p) => <tr key={p.id} className="border-t border-line"><td className="px-5 py-2">{dateOf(p.receivedAt)}</td><td className="font-mono">{p.invoiceNo}</td><td>{name[p.companyId] ?? p.companyId}</td><td className="capitalize">{p.method}</td><td className="text-right pr-5">{money(p.amount)}</td></tr>)}</tbody></table>)}</div>
    {form && <Modal title="New Invoice" onClose={() => setForm(null)}><div className="grid grid-cols-2 gap-4">
      <div className="col-span-2"><Field label="Company *"><select className="input" value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })}><option value="">Select…</option>{cos.rows.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field></div>
      <div className="col-span-2"><Field label="Description"><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field></div>
      <Field label="Quantity"><input className="input" type="number" min={1} value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} /></Field><Field label="Rate (Rs)"><input className="input" type="number" min={0} value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} /></Field>
      <Field label="Discount (Rs)"><input className="input" type="number" min={0} value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} /></Field>
      {err && <div role="alert" className="col-span-2 text-sm text-red-600 bg-red-500/10 rounded-lg px-3 py-2">{err}</div>}
      <div className="col-span-2 flex justify-end gap-3"><button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn btn-primary" onClick={create}>Create invoice</button></div></div></Modal>}</>);
}
