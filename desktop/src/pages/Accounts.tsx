import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { DeleteRecord, Btn, Field, Inp, Sel, Modal, Table, Tabs, Toolbar, DateRange, Stat, ReasonDialog, DeleteBtn, useQuery, useAct, rs, toPaisa, iso, monthStart, statusChip } from '@/components/kit';
import { PrintBar } from '@/components/PrintBar';
import { longDate } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { useUiMode, ADVANCED_ACCOUNT_TABS } from '@/lib/prefs';

export default function Accounts() {
  const [tab, setTab] = useState('coa'); const { can } = useAuth(); const { simple } = useUiMode();
  const tabs: [string, string][] = [['coa', 'Chart of accounts'], ['ledger', 'General ledger'], ['cash', 'Cash book'], ['bank', 'Bank book'], ['day', 'Day book'], ['tb', 'Trial balance'], ['vouchers', 'Vouchers'], ['journal', 'Journal entry']];
  return (<><PageTitle title="Accounts" sub="Double-entry books. Every transaction in the software posts here automatically; nothing is ever deleted, only reversed." />
    <Tabs value={tab} onChange={setTab} tabs={tabs.filter(([k]) => (k !== 'journal' || can('accounts.post')) && !(simple && ADVANCED_ACCOUNT_TABS.includes(k)))} />
    {tab === 'coa' && <Coa />}{tab === 'ledger' && <Ledger />}{tab === 'cash' && <Book kind="cash" />}{tab === 'bank' && <Book kind="bank" />}{tab === 'day' && <DayBook />}{tab === 'tb' && <Trial />}{tab === 'vouchers' && <Vouchers />}{tab === 'journal' && <Journal />}</>);
}

function Coa() {
  const q = useQuery<{ id: number; is_system: number; code: string; name: string; type: string; balance: number }[]>('accounts:list'); const banks = useQuery<BankRow[]>('banks:list'); const { can } = useAuth(); const [add, setAdd] = useState<false | 'new' | BankRow>(false);
  return <><Toolbar><div className="flex-1" />{can('accounts.post') && <Btn onClick={() => setAdd('new')}><Plus size={16} />Add bank account</Btn>}</Toolbar>
    <Table dense rows={q.data ?? []} cols={[{ h: 'Code', k: 'code', w: 80 }, { h: 'Account', r: (r) => <b>{r.name}</b> }, { h: 'Type', r: (r) => r.type.toLowerCase() }, { h: 'Balance (PKR)', right: true, r: (r) => rs(r.balance) }, { h: '', r: (r: any) => r.type === 'EXPENSE' && !r.is_system && can('expenses.manage') ? <DeleteRecord sm channel="expenses:deleteAccount" id={r.id} what="expense account" onDone={() => q.reload()} /> : '' }]} />
    {!!banks.data?.length && <div className="mt-4"><div className="font-bold mb-2">Bank accounts</div><Table dense rows={banks.data} cols={[{ h: 'Name', k: 'name' }, { h: 'Account no.', r: (r) => r.account_no ?? '' }, { h: 'Balance (PKR)', right: true, r: (r) => rs(r.balance) }, { h: '', r: (r) => can('accounts.post') ? <span className="flex gap-1"><Btn sm onClick={() => setAdd(r)}>Edit / opening balance</Btn><DeleteRecord sm channel="banks:delete" id={r.id} what="bank account" onDone={() => { q.reload(); banks.reload(); }} /></span> : '' }]} /></div>}
    {add && <BankForm edit={add === 'new' ? undefined : add} onClose={() => setAdd(false)} onSaved={() => { setAdd(false); q.reload(); banks.reload(); }} />}</>;
}
interface BankRow { id: number; name: string; account_no?: string; bank_name?: string; opening_balance: number; balance: number }
function BankForm({ edit, onClose, onSaved }: { edit?: BankRow; onClose: () => void; onSaved: () => void }) {
  const { act, busy } = useAct(); const [f, setF] = useState({ name: edit?.name ?? '', accountNo: edit?.account_no ?? '', bankName: edit?.bank_name ?? '', opening: edit?.opening_balance ? String(edit.opening_balance / 100) : '', date: iso() });
  return <Modal title={edit ? `Edit ${edit.name}` : 'New bank account'} onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !f.name.trim()} onClick={async () => { const r = edit ? await act('banks:update', { id: edit.id, data: { name: f.name, accountNo: f.accountNo, bankName: f.bankName, openingBalance: toPaisa(f.opening), openingDate: f.date } }, 'Bank account updated') : await act('banks:save', { name: f.name, accountNo: f.accountNo, bankName: f.bankName, openingBalance: toPaisa(f.opening) }, 'Bank account added'); if (r !== undefined) onSaved(); }}>Save</Btn></>}>
    <div className="grid grid-cols-2 gap-4"><Field label="Account title" className="col-span-2"><Inp autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Bank"><Inp value={f.bankName} onChange={(e) => setF({ ...f, bankName: e.target.value })} /></Field><Field label="Account number"><Inp value={f.accountNo} onChange={(e) => setF({ ...f, accountNo: e.target.value })} /></Field>
      <Field label="Opening balance (PKR)"><Inp type="number" min={0} step="0.01" value={f.opening} onChange={(e) => setF({ ...f, opening: e.target.value })} /></Field>
      {edit && <Field label="Opening balance as of" hint="Use a date on or before the first payment from this account."><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>}</div></Modal>;
}

interface LRow { ref_type?: string; date: string; entry_no: string; description: string; status: string; debit: number; credit: number; balance: number; id?: number }
interface LData { account: { code: string; name: string }; opening: number; closing: number; rows: LRow[] }
function LedgerTable({ d }: { d?: LData }) {
  const [open, setOpen] = useState<number | null>(null);
  return <div className="print-area"><Table dense rows={d?.rows ?? []} onRow={(r) => r.id && setOpen(r.id)} empty="No entries in this period." cols={[{ h: 'Date', r: (r) => longDate(r.date) }, { h: 'Entry', k: 'entry_no' }, { h: 'Description', r: (r) => <span className={r.status === 'REVERSED' ? 'line-through text-muted' : ''}>{r.description}</span> }, { h: 'Debit', right: true, r: (r) => (r.debit ? rs(r.debit) : '') }, { h: 'Credit', right: true, r: (r) => (r.credit ? rs(r.credit) : '') }, { h: 'Balance', right: true, r: (r) => <b>{rs(r.balance)}</b> }]}
    foot={d && <tr><td colSpan={5} className="px-3 py-2 font-bold">Opening {rs(d.opening)} · Closing balance</td><td className="px-3 py-2 r font-bold">{rs(d.closing)}</td></tr>} />{open && <JournalView id={open} onClose={() => setOpen(null)} />}<p className="text-xs text-muted mt-2 print:hidden">Click any row to open the entry — manual entries can be edited right there; entries made by a sale, purchase, voucher or expense are corrected by editing that document.</p></div>;
}
function Ledger() {
  const accs = useQuery<{ code: string; name: string }[]>('accounts:list'); const [code, setCode] = useState('1000'), [from, setFrom] = useState(monthStart()), [to, setTo] = useState(iso());
  const q = useQuery<LData>('accounts:ledger', { code, from, to });
  return <><Toolbar><Sel style={{ width: 340 }} value={code} onChange={(e) => setCode(e.target.value)}>{accs.data?.map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}</Sel><DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} /><div className="flex-1" /><PrintBar name={`Ledger-${code}`} sub={`${accs.data?.find((a) => a.code === code)?.name ?? ''} · ${longDate(from)} to ${longDate(to)}`} /></Toolbar><LedgerTable d={q.data} /></>;
}
function Book({ kind }: { kind: 'cash' | 'bank' }) {
  const banks = useQuery<{ id: number; name: string }[]>('banks:list'); const [bank, setBank] = useState(0), [from, setFrom] = useState(monthStart()), [to, setTo] = useState(iso());
  const id = bank || banks.data?.[0]?.id || 0; const q = useQuery<LData>(kind === 'cash' ? 'accounts:cashbook' : 'accounts:bankbook', { bankId: id, from, to }, kind === 'cash' || !!id);
  return <><Toolbar>{kind === 'bank' && <Sel style={{ width: 260 }} value={id} onChange={(e) => setBank(Number(e.target.value))}>{banks.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel>}<DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} /><div className="flex-1" /><PrintBar name={kind === 'cash' ? 'Cash-book' : 'Bank-book'} sub={`${longDate(from)} to ${longDate(to)}`} /></Toolbar>
    {kind === 'bank' && !banks.data?.length ? <div className="card p-8 text-center text-muted">No bank account yet. Add one under “Chart of accounts”.</div> : <LedgerTable d={q.data} />}</>;
}
function DayBook() {
  const [from, setFrom] = useState(iso()), [to, setTo] = useState(iso()); const q = useQuery<{ id: number; date: string; entry_no: string; description: string; status: string; amount: number }[]>('accounts:daybook', { from, to }); const [open, setOpen] = useState<number | null>(null);
  return <><Toolbar><DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} /><div className="flex-1" /><PrintBar name="Day-book" sub={`${longDate(from)} to ${longDate(to)}`} /></Toolbar>
    <div className="print-area"><Table dense rows={q.data ?? []} onRow={(r) => setOpen(r.id)} empty="No entries." cols={[{ h: 'Date', r: (r) => longDate(r.date) }, { h: 'Entry', k: 'entry_no' }, { h: 'Description', k: 'description' }, { h: 'Amount', right: true, r: (r) => rs(r.amount) }, { h: 'Status', r: (r) => statusChip(r.status) }]} /></div>
    {open && <JournalView id={open} onClose={() => setOpen(null)} />}</>;
}
function JournalView({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useQuery<{ entry: { entry_no: string; description: string; entry_date: string; status: string; ref_type: string }; lines: { code: string; name: string; debit: number; credit: number }[] }>('accounts:journal', { id }); const { can } = useAuth(); const { act } = useAct(); const nav = useNavigate(); const [rev, setRev] = useState(false), [ed, setEd] = useState(false); const e = q.data?.entry;
  const manual = e?.ref_type === 'MANUAL', live = e?.status === 'POSTED';
  const src: Record<string, [string, string]> = { PURCHASE: ['/purchases', 'Purchases'], SALE: ['/sales', 'Sales & Invoices'], PRODUCTION: ['/production', 'Production'], EXPENSE: ['/expenses', 'Expenses'], PAYMENT: ['/accounts', 'Accounts → Vouchers'], RECEIPT: ['/accounts', 'Accounts → Vouchers'] };
  const go = e?.ref_type ? src[e.ref_type] : undefined;
  return <Modal title={e ? `${e.entry_no} · ${longDate(e.entry_date)}` : 'Entry'} onClose={onClose} footer={e && live ? <>{manual && can('accounts.post') && <Btn onClick={() => setEd(true)}>Edit entry</Btn>}{manual && can('transactions.reverse') && <Btn kind="danger" onClick={() => setRev(true)}>Reverse entry</Btn>}{!manual && go && <Btn onClick={() => { onClose(); nav(go[0]); }}>Open {go[1]} to edit</Btn>}</> : undefined}>
    <p className="text-sm mb-3">{e?.description}{e && !live && <span className="ml-2">{statusChip(e.status)}</span>}</p><Table dense rows={q.data?.lines ?? []} cols={[{ h: 'Account', r: (l) => `${l.code} – ${l.name}` }, { h: 'Debit', right: true, r: (l) => (l.debit ? rs(l.debit) : '') }, { h: 'Credit', right: true, r: (l) => (l.credit ? rs(l.credit) : '') }]} />
    {e && !manual && <p className="text-xs text-muted mt-3">This entry was created by a document ({e.ref_type?.toLowerCase()}). To correct it, edit that document — this entry is cancelled and re-posted automatically.</p>}
    {ed && e && <Modal wide title={`Edit ${e.entry_no}`} onClose={() => setEd(false)}><Journal initial={{ id, date: e.entry_date, desc: e.description, lines: q.data!.lines }} onDone={() => { setEd(false); onClose(); }} /></Modal>}
    {rev && <ReasonDialog danger title="Reverse journal entry" confirm="Reverse" onClose={() => setRev(false)} onSubmit={async (reason) => { await act('accounts:reverseEntry', { id, reason }, 'Entry reversed'); setRev(false); onClose(); }} />}</Modal>;
}
function Trial() {
  const [asOf, setAsOf] = useState(iso()), [acc, setAcc] = useState<string | null>(null); const q = useQuery<{ rows: { code: string; name: string; balanceDr: number; balanceCr: number }[]; totalDebit: number; totalCredit: number; balanced: boolean }>('reports:trialBalance', { asOf }); const d = q.data;
  return <><Toolbar><span className="text-sm text-muted">As of</span><Inp type="date" style={{ width: 160 }} value={asOf} onChange={(e) => setAsOf(e.target.value)} /><div className="flex-1" />{d && <span className={`text-sm font-bold ${d.balanced ? 'text-emerald-600' : 'text-red-600'}`}>{d.balanced ? '✓ Books are balanced' : '✗ Out of balance'}</span>}<PrintBar name="Trial-balance" sub={`As of ${longDate(asOf)}`} /></Toolbar>
    <div className="print-area"><h2 className="font-bold text-lg mb-2 hidden print:block">Trial Balance as of {asOf}</h2><Table dense rows={d?.rows ?? []} onRow={(r) => setAcc(r.code)} empty="No entries yet." cols={[{ h: 'Code', k: 'code', w: 80 }, { h: 'Account', k: 'name' }, { h: 'Debit', right: true, r: (r) => (r.balanceDr ? rs(r.balanceDr) : '') }, { h: 'Credit', right: true, r: (r) => (r.balanceCr ? rs(r.balanceCr) : '') }]}
      foot={d && <tr><td colSpan={2} className="px-3 py-2 font-bold">Total</td><td className="px-3 py-2 r font-bold">{rs(d.totalDebit)}</td><td className="px-3 py-2 r font-bold">{rs(d.totalCredit)}</td></tr>} />{acc && <AccountModal code={acc} to={asOf} onClose={() => setAcc(null)} />}<p className="text-xs text-muted mt-2 print:hidden">Click an account to see every entry behind its balance.</p></div></>;
}
function AccountModal({ code, to, onClose }: { code: string; to: string; onClose: () => void }) {
  const q = useQuery<LData>('accounts:ledger', { code, from: '2000-01-01', to });
  return <Modal wide title={q.data ? `${q.data.account.code} – ${q.data.account.name}` : 'Account'} onClose={onClose}><LedgerTable d={q.data} /></Modal>;
}
function Vouchers() {
  const [from, setFrom] = useState(monthStart()), [to, setTo] = useState(iso()); const q = useQuery<{ payments: any[]; receipts: any[] }>('vouchers:list', { from, to }); const { can } = useAuth(); const { act } = useAct(); const [rev, setRev] = useState<{ kind: string; id: number } | null>(null), [edit, setEdit] = useState<{ kind: string; v: any } | null>(null);
  const cols = (kind: string) => [{ h: 'Voucher', r: (r: any) => <b>{r.voucher_no}</b> }, { h: 'Date', r: (r: any) => longDate(r.voucher_date) }, { h: kind === 'PAYMENT' ? 'Paid to' : 'Received from', k: 'party' as const }, { h: 'Method', k: 'method' as const }, { h: 'Amount (PKR)', right: true, r: (r: any) => rs(r.amount) }, { h: 'Status', r: (r: any) => statusChip(r.status) },
    { h: '', r: (r: any) => r.status === 'POSTED' && can('transactions.reverse') ? <span className="flex gap-1">{can('accounts.post') && <Btn sm onClick={() => setEdit({ kind, v: r })}>Edit</Btn>}<Btn sm onClick={() => setRev({ kind, id: r.id })}>Reverse</Btn><DeleteBtn sm kind={kind === 'PAYMENT' ? 'payment' : 'receipt'} id={r.id} onDone={() => q.reload()} /></span> : '' }];
  return <><Toolbar><DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} /></Toolbar>
    <div className="font-bold mb-2">Payment vouchers (to suppliers)</div><Table dense rows={q.data?.payments ?? []} cols={cols('PAYMENT')} empty="None." />
    <div className="font-bold mb-2 mt-5">Receipt vouchers (from customers)</div><Table dense rows={q.data?.receipts ?? []} cols={cols('RECEIPT')} empty="None." />
    <p className="text-xs text-muted mt-2">Create vouchers from Purchases (Pay supplier) and Sales (Receive payment).</p>
    {edit && <VoucherEdit kind={edit.kind} v={edit.v} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
    {rev && <ReasonDialog danger title="Reverse voucher" confirm="Reverse" onClose={() => setRev(null)} onSubmit={async (reason) => { await act('vouchers:reverse', { ...rev, reason }, 'Voucher reversed'); setRev(null); q.reload(); }} />}</>;
}
function VoucherEdit({ kind, v, onClose, onSaved }: { kind: string; v: any; onClose: () => void; onSaved: () => void }) {
  const pay = kind === 'PAYMENT', partyId = pay ? v.supplier_id : v.customer_id, curInv = pay ? v.purchase_invoice_id : v.sales_invoice_id;
  const inv = useQuery<{ id: number; no: string; date: string; total: number; paid: number }[]>('vouchers:invoices', { kind, partyId, keepId: curInv || undefined });
  const banks = useQuery<{ id: number; name: string }[]>('banks:list'); const { act, busy } = useAct();
  const [f, setF] = useState({ invoiceId: curInv || 0, amount: String(v.amount / 100), date: v.voucher_date, method: v.method, bankId: v.bank_account_id ?? 0, notes: v.notes ?? '' });
  const due = (o: { id: number; total: number; paid: number }) => o.total - o.paid + (o.id === curInv ? v.amount : 0);
  const go = async () => { const r = await act('vouchers:update', { kind, id: v.id, data: { partyId, invoiceId: f.invoiceId || null, amount: toPaisa(f.amount), date: f.date, method: f.method, bankAccountId: f.method === 'BANK' && f.bankId ? f.bankId : null, notes: f.notes || undefined } }, 'Voucher corrected'); if (r !== undefined) onSaved(); };
  return <Modal title={`Edit ${v.voucher_no} · ${v.party}`} onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !(Number(f.amount) > 0)} onClick={go}>Save changes</Btn></>}>
    <div className="grid grid-cols-2 gap-4"><Field label="Against invoice" className="col-span-2"><Sel value={f.invoiceId || ''} onChange={(e) => setF({ ...f, invoiceId: Number(e.target.value) })}><option value="">Automatic (oldest unpaid invoice first)</option>{inv.data?.map((o) => <option key={o.id} value={o.id}>{o.no} · {longDate(o.date)} · due PKR {rs(due(o))}</option>)}</Sel></Field>
      <Field label="Amount (PKR)"><Inp type="number" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field><Field label="Date"><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
      <Field label={pay ? 'Paid by' : 'Received by'}><Sel value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="CASH">Cash</option><option value="BANK">Bank</option></Sel></Field>
      {f.method === 'BANK' && <Field label="Bank account"><Sel value={f.bankId || ''} onChange={(e) => setF({ ...f, bankId: Number(e.target.value) })}><option value="">Default bank</option>{banks.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel></Field>}
      <Field label="Notes" className="col-span-2"><Inp value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field></div>
    <p className="text-xs text-muted mt-3">The voucher number stays. The old entry is cancelled and the corrected one posted automatically.</p></Modal>;
}
function Journal({ initial, onDone }: { initial?: { id: number; date: string; desc: string; lines: { code: string; debit: number; credit: number }[] }; onDone?: () => void }) {
  const accs = useQuery<{ code: string; name: string }[]>('accounts:list'); const { act, busy } = useAct(); const blocked = ['1100', '2000', '1200', '1210', '1230'];
  const blank = () => [{ code: '', dr: '', cr: '' }, { code: '', dr: '', cr: '' }];
  const [date, setDate] = useState(initial?.date ?? iso()), [desc, setDesc] = useState(initial?.desc ?? ''); const [L, setL] = useState(initial ? initial.lines.map((l) => ({ code: l.code, dr: l.debit ? String(l.debit / 100) : '', cr: l.credit ? String(l.credit / 100) : '' })) : blank());
  const dr = L.reduce((s, l) => s + toPaisa(l.dr), 0), cr = L.reduce((s, l) => s + toPaisa(l.cr), 0); const set = (i: number, p: Partial<(typeof L)[0]>) => setL(L.map((l, k) => (k === i ? { ...l, ...p } : l)));
  // Choosing an account on an empty line pre-fills the opposite side with whatever is still needed to balance.
  const pick = (i: number, code: string) => { const l = L[i], diff = dr - cr; if (!l.dr && !l.cr && diff !== 0) set(i, diff > 0 ? { code, cr: String(diff / 100) } : { code, dr: String(-diff / 100) }); else set(i, { code }); };
  const used = L.filter((l) => l.code && (toPaisa(l.dr) > 0 || toPaisa(l.cr) > 0));
  // The button is always visible; if something is missing it says exactly what.
  const problem = !desc.trim() ? 'Write a description' : used.length < 2 ? 'Choose at least two accounts and enter an amount on each' : L.some((l) => (toPaisa(l.dr) > 0 || toPaisa(l.cr) > 0) && !l.code) ? 'Choose an account for every amount' : dr !== cr ? `Debit and credit must be equal (difference PKR ${rs(Math.abs(dr - cr))})` : dr === 0 ? 'Enter an amount' : '';
  const post = async () => {
    if (problem) return;
    const data = { date, description: desc, lines: used.map((l) => ({ accountCode: l.code, debit: toPaisa(l.dr), credit: toPaisa(l.cr) })) };
    const r = initial ? await act('accounts:updateJournal', { id: initial.id, data }, 'Entry corrected') : await act('accounts:manualJournal', data, 'Journal posted');
    if (r !== undefined) { if (initial) onDone?.(); else { setDesc(''); setL(blank()); } }
  };
  return <div className={initial ? '' : 'card p-5'}><div className="grid grid-cols-4 gap-4 mb-4"><Field label="Date"><Inp type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field><Field label="Description" className="col-span-3"><Inp value={desc} placeholder="e.g. Opening balance of cash" onChange={(e) => setDesc(e.target.value)} /></Field></div>
    <table className="tbl"><thead><tr><th>Account</th><th className="r" style={{ width: 160 }}>Debit</th><th className="r" style={{ width: 160 }}>Credit</th><th style={{ width: 44 }} /></tr></thead><tbody>{L.map((l, i) => <tr key={i}><td><Sel value={l.code} onChange={(e) => pick(i, e.target.value)}><option value="">Select account…</option>{accs.data?.filter((a) => !blocked.includes(a.code)).map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}</Sel></td>
      <td><Inp type="number" min={0} step="0.01" value={l.dr} onChange={(e) => set(i, { dr: e.target.value, cr: '' })} /></td><td><Inp type="number" min={0} step="0.01" value={l.cr} onChange={(e) => set(i, { cr: e.target.value, dr: '' })} /></td><td>{L.length > 2 && <Btn sm aria-label="Remove" onClick={() => setL(L.filter((_, k) => k !== i))}><Trash2 size={14} /></Btn>}</td></tr>)}</tbody></table>
    <div className="flex items-center gap-3 mt-3"><Btn sm onClick={() => setL([...L, { code: '', dr: '', cr: '' }])}><Plus size={14} />Add line</Btn><div className="flex-1" /><span className={`text-sm font-semibold ${dr === cr && dr > 0 ? 'text-emerald-600' : 'text-red-600'}`}>Debit {rs(dr)} · Credit {rs(cr)}</span><Btn kind="primary" disabled={busy} onClick={post} title={problem}>{initial ? 'Save changes' : 'Post journal'}</Btn></div>
    {problem && <p className="text-sm text-amber-700 mt-2">To post: {problem}.</p>}
    {L.some((l) => l.code === '5400') && <p className="text-sm text-amber-700 mt-2">5400 is an automatic account used by Production. To record labour you paid, debit “6000 – Labour Expense” and credit Cash / Bank instead.</p>}
    <p className="text-xs text-muted mt-3">Example opening balance: Debit “Cash in Hand” 5,000 and Credit “Owner Capital” (or Opening Balance Equity) 5,000. Customer, supplier and inventory accounts are not available here; they are posted through Sales, Purchases and Production so the sub-ledgers always agree.</p></div>;
}
export { Stat };
