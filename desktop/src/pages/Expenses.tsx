import { useState } from 'react';
import { Plus } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { Btn, Field, Inp, Sel, Modal, Table, Toolbar, DateRange, Stat, ReasonDialog, DeleteBtn, useQuery, useAct, rs, toPaisa, iso, monthStart, statusChip } from '@/components/kit';
import { longDate } from '@/lib/format';
import { useAuth } from '@/lib/auth';

interface Ex { id: number; expense_no: string; expense_date: string; account_code: string; account_name: string; amount: number; payment_method: string; bank_account_id?: number | null; description?: string; status: string }
export default function Expenses() {
  const [from, setFrom] = useState(monthStart()), [to, setTo] = useState(iso()); const q = useQuery<{ rows: Ex[]; accounts: { code: string; name: string }[] }>('expenses:list', { from, to }); const { can } = useAuth(); const { act } = useAct();
  const [form, setForm] = useState(false), [edit, setEdit] = useState<Ex | null>(null), [rev, setRev] = useState<Ex | null>(null); const live = (q.data?.rows ?? []).filter((r) => r.status === 'POSTED');
  const by = Object.entries(live.reduce<Record<string, number>>((m, r) => ({ ...m, [r.account_name]: (m[r.account_name] ?? 0) + r.amount }), {})).sort((a, b) => b[1] - a[1]);
  return (<><PageTitle title="Expenses" sub="Day-to-day business expenses paid from cash or bank. Each one posts to the books automatically." />
    <div className="grid grid-cols-3 gap-4 mb-4"><Stat label="Total expenses (period)" value={'PKR ' + rs(live.reduce((s, r) => s + r.amount, 0))} /><Stat label="Entries" value={live.length} /><Stat label="Largest category" value={by[0] ? `${by[0][0]}` : '—'} /></div>
    <Toolbar><DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} /><div className="flex-1" /><Btn kind="primary" onClick={() => setForm(true)}><Plus size={16} />New expense</Btn></Toolbar>
    <Table<Ex> rows={q.data?.rows ?? []} empty={q.loading ? 'Loading…' : 'No expenses in this period.'} cols={[{ h: 'No.', k: 'expense_no' }, { h: 'Date', r: (r) => longDate(r.expense_date) }, { h: 'Category', r: (r) => r.account_name }, { h: 'Description', r: (r) => r.description ?? '' }, { h: 'Paid by', k: 'payment_method' }, { h: 'Amount (PKR)', right: true, r: (r) => rs(r.amount) }, { h: 'Status', r: (r) => statusChip(r.status) },
      { h: '', r: (r) => (r.status === 'POSTED' && can('expenses.manage') ? <span className="flex gap-1"><Btn sm onClick={() => setEdit(r)}>Edit</Btn><Btn sm onClick={() => setRev(r)}>Reverse</Btn><DeleteBtn sm kind="expense" id={r.id} onDone={() => q.reload()} /></span> : '') }]} />
    {form && <ExForm accounts={q.data?.accounts ?? []} onClose={() => setForm(false)} onSaved={() => { setForm(false); q.reload(); }} />}
    {edit && <ExForm edit={edit} accounts={q.data?.accounts ?? []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
    {rev && <ReasonDialog danger title={`Reverse ${rev.expense_no}`} confirm="Reverse" onClose={() => setRev(null)} onSubmit={async (reason) => { await act('expenses:reverse', { id: rev.id, reason }, 'Expense reversed'); setRev(null); q.reload(); }} />}</>);
}
function ExForm({ edit, accounts, onClose, onSaved }: { edit?: Ex; accounts: { code: string; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const banks = useQuery<{ id: number; name: string }[]>('banks:list'); const { act, busy } = useAct(); const [f, setF] = useState(edit ? { code: edit.account_code, amount: String(edit.amount / 100), method: edit.payment_method === 'BANK' ? 'BANK' : 'CASH', bankId: edit.bank_account_id ?? 0, date: edit.expense_date, desc: edit.description ?? '', newName: '' } : { code: '6100', amount: '', method: 'CASH', bankId: 0, date: iso(), desc: '', newName: '' });
  const go = async () => {
    let code = f.code; if (code === 'NEW') { const id = await act<number>('expenses:addAccount', { name: f.newName }); if (id === undefined) return; const list = await act<{ rows: unknown[]; accounts: { code: string; name: string }[] }>('expenses:list', {}); code = list?.accounts.find((a) => a.name === f.newName.trim())?.code ?? code; }
    const data = { accountCode: code, amount: toPaisa(f.amount), method: f.method, bankAccountId: f.method === 'BANK' && f.bankId ? f.bankId : null, date: f.date, description: f.desc || undefined };
    const r = edit ? await act('expenses:update', { id: edit.id, data }, 'Expense corrected') : await act('expenses:create', data, 'Expense saved'); if (r !== undefined) onSaved();
  };
  return <Modal title={edit ? `Edit ${edit.expense_no}` : 'New expense'} onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !(Number(f.amount) > 0) || (f.code === 'NEW' && !f.newName.trim())} onClick={go}>{edit ? 'Save changes' : 'Save'}</Btn></>}>
    <div className="grid grid-cols-2 gap-4"><Field label="Category"><Sel value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })}>{accounts.filter((a) => !['5000', '5100', '5200', '5300', '5400'].includes(a.code)).map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}<option value="NEW">+ New category…</option></Sel></Field>
      {f.code === 'NEW' ? <Field label="New category name"><Inp value={f.newName} onChange={(e) => setF({ ...f, newName: e.target.value })} /></Field> : <Field label="Date"><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>}
      <Field label="Amount (PKR)"><Inp type="number" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field><Field label="Paid by"><Sel value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="CASH">Cash</option><option value="BANK">Bank</option></Sel></Field>
      {f.method === 'BANK' && <Field label="Bank account"><Sel value={f.bankId || ''} onChange={(e) => setF({ ...f, bankId: Number(e.target.value) })}><option value="">Default bank</option>{banks.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel></Field>}
      <Field label="Description" className="col-span-2"><Inp value={f.desc} onChange={(e) => setF({ ...f, desc: e.target.value })} /></Field></div></Modal>;
}
