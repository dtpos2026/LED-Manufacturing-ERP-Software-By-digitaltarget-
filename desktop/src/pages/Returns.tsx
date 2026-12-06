import { useState } from 'react';
import { Plus } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { DeleteRecord, Btn, Field, Inp, Sel, Modal, Table, Toolbar, Chip, ReasonDialog, useQuery, useAct, rs, qty, iso, statusChip } from '@/components/kit';
import { longDate } from '@/lib/format';
import { useAuth } from '@/lib/auth';

interface Ret { id: number; return_no: string; invoice_no: string; customer_name: string; return_date: string; reason: string; items: string; inspection_status: string; approval_status: string; credit_amount: number; resolution?: string }

/** Returns are checked first (saleable → Trade, damaged → Defective). Nothing moves until a manager approves. */
export default function Returns() {
  const list = useQuery<Ret[]>('returns:list'); const { can } = useAuth(); const { act } = useAct();
  const [form, setForm] = useState(false), [approve, setApprove] = useState<Ret | null>(null), [reject, setReject] = useState<Ret | null>(null);
  return (<>
    <PageTitle title="Sales Returns" sub="Record a return against an invoice, inspect the goods, then approve to credit the customer." />
    <Toolbar><div className="flex-1" /><Btn kind="primary" onClick={() => setForm(true)}><Plus size={16} />New return</Btn></Toolbar>
    <Table<Ret> rows={list.data ?? []} empty={list.loading ? 'Loading…' : 'No returns yet.'} cols={[
      { h: 'Return', r: (r) => <b>{r.return_no}</b> }, { h: 'Date', r: (r) => longDate(r.return_date) }, { h: 'Invoice', k: 'invoice_no' }, { h: 'Customer', k: 'customer_name' }, { h: 'Goods', k: 'items' }, { h: 'Reason', k: 'reason' },
      { h: 'Inspection', r: (r) => r.inspection_status === 'AWAITING_INSPECTION' ? <Chip tone="amber">Awaiting</Chip> : r.inspection_status === 'SALEABLE' ? <Chip tone="green">Saleable</Chip> : <Chip tone="red">Damaged</Chip> },
      { h: 'Credit (PKR)', right: true, r: (r) => rs(r.credit_amount) }, { h: 'Status', r: (r) => <>{statusChip(r.approval_status)}{r.resolution && <div className="text-xs text-muted">{r.resolution.replace(/_/g, ' ').toLowerCase()}</div>}</> },
      { h: '', r: (r) => r.approval_status !== 'PENDING' ? '' : <div className="flex gap-1 justify-end">
        {can('salesReturn.approve') && r.inspection_status === 'AWAITING_INSPECTION' && <><Btn sm onClick={async () => { await act('returns:inspect', { id: r.id, result: 'SALEABLE' }, 'Marked saleable'); list.reload(); }}>Saleable</Btn><Btn sm onClick={async () => { await act('returns:inspect', { id: r.id, result: 'DAMAGED' }, 'Marked damaged'); list.reload(); }}>Damaged</Btn></>}
        {can('salesReturn.approve') && r.inspection_status !== 'AWAITING_INSPECTION' && <Btn sm kind="primary" onClick={() => setApprove(r)}>Approve</Btn>}{can('salesReturn.approve') && <Btn sm onClick={() => setReject(r)}>Reject</Btn>}</div> },
      { h: '', r: (r) => r.approval_status !== 'APPROVED' && can('salesReturn.manage') ? <DeleteRecord sm channel="returns:delete" id={r.id} what="return" onDone={() => list.reload()} /> : '' }]} />
    {form && <ReturnForm onClose={() => setForm(false)} onSaved={() => { setForm(false); list.reload(); }} />}
    {approve && <ApproveForm r={approve} onClose={() => setApprove(null)} onDone={() => { setApprove(null); list.reload(); }} />}
    {reject && <ReasonDialog title={`Reject ${reject.return_no}`} confirm="Reject" danger onClose={() => setReject(null)} onSubmit={async (reason) => { await act('returns:reject', { id: reject.id, reason }, 'Return rejected'); setReject(null); list.reload(); }} />}
  </>);
}

function ReturnForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const invs = useQuery<{ id: number; invoice_no: string; customer_name: string; status: string; invoice_date: string }[]>('sales:list', {}); const { act, busy } = useAct();
  const [invId, setInvId] = useState(0); const inv = useQuery<any>('sales:get', { id: invId }, !!invId);
  const [reason, setReason] = useState(''), [date, setDate] = useState(iso()), [q, setQ] = useState<Record<number, string>>({});
  const lines = Object.entries(q).filter(([, v]) => Number(v) > 0).map(([k, v]) => ({ productId: Number(k), qty: Number(v) }));
  const go = async () => { const r = await act('returns:create', { invoiceId: invId, reason, date, lines }, 'Return recorded. Inspect it next.'); if (r !== undefined) onSaved(); };
  return <Modal title="New sales return" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !invId || !lines.length || !reason.trim()} onClick={go}>Save return</Btn></>}>
    <div className="grid grid-cols-2 gap-4"><Field label="Invoice" className="col-span-2"><Sel value={invId || ''} onChange={(e) => { setInvId(Number(e.target.value)); setQ({}); }}><option value="">Select invoice…</option>{invs.data?.filter((i) => i.status === 'POSTED').map((i) => <option key={i.id} value={i.id}>{i.invoice_no} · {i.customer_name} · {longDate(i.invoice_date)}</option>)}</Sel></Field>
      {inv.data && <div className="col-span-2"><Table dense rows={inv.data.lines} cols={[{ h: 'Product', r: (l: any) => l.name }, { h: 'Sold', right: true, r: (l: any) => qty(l.qty) }, { h: 'Already returned', right: true, r: (l: any) => qty(l.returned_qty) }, { h: 'Return qty', w: 120, r: (l: any) => <Inp type="number" min={0} max={l.qty - l.returned_qty} value={q[l.product_item_id] ?? ''} onChange={(e) => setQ({ ...q, [l.product_item_id]: e.target.value })} /> }]} /></div>}
      <Field label="Reason" className="col-span-2"><Inp value={reason} onChange={(e) => setReason(e.target.value)} /></Field><Field label="Date"><Inp type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field></div></Modal>;
}
function ApproveForm({ r, onClose, onDone }: { r: Ret; onClose: () => void; onDone: () => void }) {
  const [res, setRes] = useState('CREDIT_NOTE'), [method, setMethod] = useState('CASH'); const { act, busy } = useAct();
  const go = async () => { const x = await act('returns:approve', { id: r.id, resolution: res, refund: { method } }, 'Return approved and posted'); if (x !== undefined) onDone(); };
  return <Modal title={`Approve ${r.return_no}`} onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy} onClick={go}>Approve & post</Btn></>}>
    <p className="text-sm mb-3">Credit to customer: <b>PKR {rs(r.credit_amount)}</b>. Goods go to <b>{r.inspection_status === 'SALEABLE' ? 'the Trade warehouse' : 'the Defective warehouse'}</b>.</p>
    <div className="grid grid-cols-2 gap-4"><Field label="Resolution"><Sel value={res} onChange={(e) => setRes(e.target.value)}><option value="CREDIT_NOTE">Credit note (reduces what they owe)</option><option value="ACCOUNT_ADJUSTMENT">Account adjustment</option><option value="REFUND">Cash / bank refund</option></Sel></Field>
      {res === 'REFUND' && <Field label="Refund by"><Sel value={method} onChange={(e) => setMethod(e.target.value)}><option value="CASH">Cash</option><option value="BANK">Bank</option></Sel></Field>}</div></Modal>;
}
