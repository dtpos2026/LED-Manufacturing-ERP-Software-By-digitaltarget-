import { useState } from 'react';
import { Plus } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { DeleteRecord, Btn, Field, Inp, Sel, Modal, Table, Tabs, Toolbar, Chip, ReasonDialog, useQuery, useAct, qty, iso, statusChip } from '@/components/kit';
import { longDate } from '@/lib/format';
import { useAuth } from '@/lib/auth';

const EXCL: Record<string, string> = { NONE: 'None (valid claim)', RUST: 'Rust', WATER_MOISTURE: 'Water / moisture', PHYSICAL_DAMAGE: 'Physical damage', FIRE: 'Burnt by fire' };

export default function Warranty() {
  const [tab, setTab] = useState('claims'); const { can } = useAuth(); const { act } = useAct();
  const claims = useQuery<any[]>('warranty:list'), repl = useQuery<any[]>('replacements:list');
  const [form, setForm] = useState<'claim' | 'repl' | null>(null), [rej, setRej] = useState<{ kind: 'claim' | 'repl'; id: number } | null>(null);
  const decide = async (id: number) => { await act('warranty:decide', { id, approve: true }, 'Claim approved – replacement issued'); claims.reload(); repl.reload(); };
  return (<>
    <PageTitle title="Warranty & Replacements" sub="The expiry date printed on the bulb is final. Rust, water, physical damage and fire are not covered." />
    <Tabs value={tab} onChange={setTab} tabs={[['claims', 'Warranty claims'], ['repl', 'Replacements']]} />
    <Toolbar><div className="flex-1" />{tab === 'claims' ? can('warranty.manage') && <Btn kind="primary" onClick={() => setForm('claim')}><Plus size={16} />New claim</Btn> : can('replacement.manage') && <Btn kind="primary" onClick={() => setForm('repl')}><Plus size={16} />New replacement</Btn>}</Toolbar>
    {tab === 'claims' ? <Table<any> rows={claims.data ?? []} empty="No warranty claims." cols={[
      { h: 'Claim', r: (r) => <b>{r.claim_no}</b> }, { h: 'Date', r: (r) => longDate(r.claim_date) }, { h: 'Customer', k: 'customer_name' }, { h: 'Product', k: 'product_name' }, { h: 'Batch', r: (r) => r.batch_no ?? '' }, { h: 'Qty', right: true, r: (r) => qty(r.qty) },
      { h: 'Printed expiry', r: (r) => <span className={r.claim_date > r.printed_expiry_date ? 'text-red-600 font-semibold' : ''}>{longDate(r.printed_expiry_date)}</span> }, { h: 'Exclusion', r: (r) => (r.exclusion === 'NONE' ? <Chip tone="green">None</Chip> : <Chip tone="red">{EXCL[r.exclusion]}</Chip>) },
      { h: 'Status', r: (r) => <>{statusChip(r.status)}{r.decision_reason && <div className="text-xs text-muted max-w-48">{r.decision_reason}</div>}</> },
      { h: '', r: (r) => r.status === 'PENDING' && can('warranty.decide') ? <div className="flex gap-1 justify-end"><Btn sm kind="primary" onClick={() => void decide(r.id)}>Approve</Btn><Btn sm onClick={() => setRej({ kind: 'claim', id: r.id })}>Reject</Btn></div> : '' },
      { h: '', r: (r) => !r.replacement_id && can('warranty.manage') ? <DeleteRecord sm channel="warranty:delete" id={r.id} what="claim" onDone={() => claims.reload()} /> : '' }]} />
      : <Table<any> rows={repl.data ?? []} empty="No replacements." cols={[
        { h: 'No.', r: (r) => <b>{r.replacement_no}</b> }, { h: 'Date', r: (r) => longDate(r.replacement_date) }, { h: 'Customer', k: 'customer_name' }, { h: 'Product', k: 'product_name' }, { h: 'Qty', right: true, r: (r) => qty(r.qty_replaced) }, { h: 'Defective received', right: true, r: (r) => qty(r.defective_received_qty) },
        { h: 'Reason', k: 'reason' }, { h: 'Status', r: (r) => statusChip(r.approval_status) },
        { h: '', r: (r) => r.approval_status === 'PENDING' && can('replacement.approve') ? <div className="flex gap-1 justify-end"><Btn sm kind="primary" onClick={async () => { await act('replacements:approve', { id: r.id }, 'Replacement approved'); repl.reload(); }}>Approve</Btn><Btn sm onClick={() => setRej({ kind: 'repl', id: r.id })}>Reject</Btn></div> : '' },
        { h: '', r: (r) => r.approval_status !== 'APPROVED' && can('replacement.manage') ? <DeleteRecord sm channel="replacements:delete" id={r.id} what="replacement" onDone={() => repl.reload()} /> : '' }]} />}
    {form === 'claim' && <ClaimForm onClose={() => setForm(null)} onSaved={() => { setForm(null); claims.reload(); }} />}
    {form === 'repl' && <ReplForm onClose={() => setForm(null)} onSaved={() => { setForm(null); repl.reload(); }} />}
    {rej && <ReasonDialog danger title="Reject" confirm="Reject" onClose={() => setRej(null)} onSubmit={async (reason) => { await act(rej.kind === 'claim' ? 'warranty:decide' : 'replacements:reject', rej.kind === 'claim' ? { id: rej.id, approve: false, reason } : { id: rej.id, reason }, 'Rejected'); setRej(null); claims.reload(); repl.reload(); }} />}
  </>);
}

function CustomerProduct({ f, setF }: { f: { customerId: number; productId: number; invoiceId: number }; setF: (v: any) => void }) {
  const custs = useQuery<{ id: number; name: string }[]>('customers:list'), prods = useQuery<{ id: number; name: string }[]>('items:list', { type: 'FINISHED' }), invs = useQuery<any[]>('sales:list', { customerId: f.customerId }, !!f.customerId);
  return <><Field label="Customer"><Sel value={f.customerId || ''} onChange={(e) => setF({ ...f, customerId: Number(e.target.value), invoiceId: 0 })}><option value="">Select…</option>{custs.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Sel></Field>
    <Field label="Original invoice (optional)"><Sel value={f.invoiceId || ''} onChange={(e) => setF({ ...f, invoiceId: Number(e.target.value) })}><option value="">—</option>{invs.data?.filter((i) => i.status === 'POSTED').map((i) => <option key={i.id} value={i.id}>{i.invoice_no} · {longDate(i.invoice_date)}</option>)}</Sel></Field>
    <Field label="Product" className="col-span-2"><Sel value={f.productId || ''} onChange={(e) => setF({ ...f, productId: Number(e.target.value) })}><option value="">Select…</option>{prods.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Sel></Field></>;
}
function ClaimForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { act, busy } = useAct(); const [f, setF] = useState({ customerId: 0, productId: 0, invoiceId: 0, qty: '1', date: iso(), exclusion: 'NONE', batch: '', expiry: '' });
  const go = async () => { const r = await act('warranty:create', { customerId: f.customerId, productId: f.productId, invoiceId: f.invoiceId || null, qty: Number(f.qty), claimDate: f.date, exclusion: f.exclusion, batchNo: f.batch || null, printedExpiry: f.expiry }, 'Claim registered'); if (r !== undefined) onSaved(); };
  return <Modal title="New warranty claim" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !f.customerId || !f.productId || !f.expiry || !(Number(f.qty) > 0)} onClick={go}>Register claim</Btn></>}>
    <div className="grid grid-cols-2 gap-4"><CustomerProduct f={f} setF={setF} />
      <Field label="Quantity"><Inp type="number" min={0} value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></Field><Field label="Claim date"><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
      <Field label="Expiry date printed on the bulb"><Inp type="date" value={f.expiry} onChange={(e) => setF({ ...f, expiry: e.target.value })} /></Field><Field label="Batch (if printed)"><Inp value={f.batch} onChange={(e) => setF({ ...f, batch: e.target.value })} /></Field>
      <Field label="Condition found on inspection" className="col-span-2"><Sel value={f.exclusion} onChange={(e) => setF({ ...f, exclusion: e.target.value })}>{Object.entries(EXCL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Sel></Field></div></Modal>;
}
function ReplForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { act, busy } = useAct(); const [f, setF] = useState({ customerId: 0, productId: 0, invoiceId: 0, qty: '1', date: iso(), reason: '', remarks: '' });
  const go = async () => { const r = await act('replacements:create', { customerId: f.customerId, productId: f.productId, invoiceId: f.invoiceId || null, qty: Number(f.qty), date: f.date, reason: f.reason, remarks: f.remarks || undefined }, 'Replacement recorded. Approve it to issue stock.'); if (r !== undefined) onSaved(); };
  return <Modal title="New replacement" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !f.customerId || !f.productId || !f.reason.trim() || !(Number(f.qty) > 0)} onClick={go}>Save</Btn></>}>
    <div className="grid grid-cols-2 gap-4"><CustomerProduct f={f} setF={setF} /><Field label="Quantity"><Inp type="number" min={0} value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></Field><Field label="Date"><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
      <Field label="Reason" className="col-span-2"><Inp value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field><Field label="Remarks" className="col-span-2"><Inp value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field></div>
    <p className="text-xs text-muted mt-3">On approval a new bulb leaves Trade at cost, and the faulty one is received into the Defective warehouse.</p></Modal>;
}
