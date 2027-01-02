import { useState } from 'react';
import { PrintBar } from '@/components/PrintBar';
import { Plus, BookOpen } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { ImportButton } from '@/components/ImportDialog';
import { DeleteRecord, Btn, Field, Inp, Modal, Table, Toolbar, SearchInput, Stat, useQuery, useAct, useDebounced, rs, toPaisa, iso, DateRange, monthStart, statusChip } from '@/components/kit';
import { longDate } from '@/lib/format';
import { useAuth } from '@/lib/auth';

type Kind = 'SUPPLIER' | 'CUSTOMER';
interface Party { id: number; code: string; name: string; phone?: string; address?: string; city?: string; balance: number; is_active: number }

/** Suppliers and customers share one screen. Balance = what we owe (supplier) or what they owe (customer), straight from the ledger. */
export default function Parties({ kind }: { kind: Kind }) {
  const sup = kind === 'SUPPLIER', ch = sup ? 'suppliers' : 'customers'; const { can } = useAuth();
  const [q, setQ] = useState(''); const dq = useDebounced(q);
  const list = useQuery<Party[]>(`${ch}:list`, { q: dq, all: true });
  const [edit, setEdit] = useState<Partial<Party> | null>(null); const [ledger, setLedger] = useState<Party | null>(null);
  const rows = list.data ?? [], total = rows.reduce((s, r) => s + Math.max(0, r.balance), 0), adv = rows.reduce((s, r) => s + Math.max(0, -r.balance), 0);
  return (<>
    <PageTitle title={sup ? 'Suppliers' : 'Customers'} sub={sup ? 'Who we buy from and what we owe them.' : 'Who we sell to and what they owe us.'} />
    <div className="grid grid-cols-3 gap-4 mb-4"><Stat label={sup ? 'Total payable' : 'Total receivable'} value={'PKR ' + rs(total)} tone={total > 0 ? 'red' : undefined} />{adv > 0 ? <Stat label={sup ? 'Advance paid' : 'Advance received'} value={'PKR ' + rs(adv)} tone="green" /> : <Stat label="Active" value={rows.filter((r) => r.is_active).length} />}<Stat label="With balance" value={rows.filter((r) => r.balance !== 0).length} /></div>
    <Toolbar><SearchInput value={q} onChange={setQ} placeholder="Search name, code, phone" /><div className="flex-1" />{can('parties.manage') && <ImportButton kind={sup ? 'suppliers' : 'customers'} label={sup ? 'Suppliers' : 'Customers'} onDone={list.reload} />}<Btn kind="primary" onClick={() => setEdit({})}><Plus size={16} />New {sup ? 'supplier' : 'customer'}</Btn></Toolbar>
    {list.error ? <div className="text-red-600">{list.error}</div> : <Table<Party> rows={rows} empty={list.loading ? 'Loading…' : 'Nothing here yet. Add the first one.'} cols={[
      { h: 'Code', k: 'code', w: 90 }, { h: 'Name', r: (r) => <b>{r.name}</b> }, { h: 'Phone', r: (r) => r.phone ?? '' }, { h: sup ? 'Address' : 'City', r: (r) => (sup ? r.address : r.city) ?? '' },
      { h: 'Balance (PKR)', right: true, r: (r) => <span className={r.balance > 0 ? 'text-red-600 font-semibold' : r.balance < 0 ? 'text-emerald-600 font-semibold' : ''}>{rs(Math.abs(r.balance))}{r.balance < 0 ? ' adv' : ''}</span> },
      { h: 'Status', r: (r) => statusChip(r.is_active ? 'ACTIVE' : 'INACTIVE') },
      { h: '', r: (r) => <div className="flex gap-1 justify-end" onClick={(e) => e.stopPropagation()}><Btn sm onClick={() => setLedger(r)}><BookOpen size={14} />Ledger</Btn><Btn sm onClick={() => setEdit(r)}>Edit</Btn></div> }]} />}
    {edit && <PartyForm kind={kind} init={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); list.reload(); }} />}
    {ledger && <Ledger kind={kind} party={ledger} onClose={() => setLedger(null)} />}
  </>);
}

function PartyForm({ kind, init, onClose, onSaved }: { kind: Kind; init: Partial<Party>; onClose: () => void; onSaved: () => void }) {
  const sup = kind === 'SUPPLIER', { act, busy } = useAct(); const { can } = useAuth();
  const [f, setF] = useState({ name: init.name ?? '', phone: init.phone ?? '', address: init.address ?? '', city: init.city ?? '', opening: '', date: iso(), active: init.is_active !== 0 });
  const save = async () => {
    const r = await act(`${sup ? 'suppliers' : 'customers'}:save`, { id: init.id, name: f.name, phone: f.phone || null, address: f.address || null, city: f.city || null, openingBalance: init.id ? 0 : toPaisa(f.opening), openingDate: f.date, isActive: f.active }, 'Saved');
    if (r !== undefined) onSaved();
  };
  return <Modal title={`${init.id ? 'Edit' : 'New'} ${sup ? 'supplier' : 'customer'}`} onClose={onClose} footer={<>{init.id && can('parties.manage') && <DeleteRecord channel={`${sup ? 'suppliers' : 'customers'}:delete`} id={init.id} what={sup ? 'supplier' : 'customer'} onDone={onSaved} />}<div className="flex-1" /><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={busy || !f.name.trim() || !can('parties.manage')} onClick={save}>Save</Btn></>}>
    <div className="grid grid-cols-2 gap-4">
      <Field label="Name" className="col-span-2"><Inp autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Phone"><Inp value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      {!sup && <Field label="City"><Inp value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>}
      <Field label="Address" className={sup ? '' : 'col-span-2'}><Inp value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      {!init.id && <><Field label={`Opening balance (PKR) – ${sup ? 'we owe them' : 'they owe us'}`} hint="Posted once to the ledger. Leave 0 if none."><Inp type="number" min={0} step="0.01" value={f.opening} onChange={(e) => setF({ ...f, opening: e.target.value })} /></Field>
        <Field label="Opening balance date"><Inp type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field></>}
      {init.id && <label className="flex items-center gap-2 text-sm col-span-2"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Active</label>}
    </div></Modal>;
}

function Ledger({ kind, party, onClose }: { kind: Kind; party: Party; onClose: () => void }) {
  const [from, setFrom] = useState(monthStart()), [to, setTo] = useState(iso());
  const q = useQuery<{ opening: number; closing: number; rows: { date: string; entry_no: string; description: string; debit: number; credit: number; balance: number }[] }>(`${kind === 'SUPPLIER' ? 'suppliers' : 'customers'}:ledger`, { id: party.id, from, to });
  const d = q.data;
  return <Modal wide title={`Ledger – ${party.name}`} onClose={onClose}>
    <Toolbar><DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} /><div className="flex-1" /><PrintBar name={`${kind === 'SUPPLIER' ? 'Supplier' : 'Customer'}-ledger-${party.name}`} sub={`${party.name} · ${longDate(from)} to ${longDate(to)}`} /></Toolbar>
    <div className="print-area"><Table dense rows={d?.rows ?? []} empty="No entries in this period." cols={[{ h: 'Date', r: (r) => longDate(r.date) }, { h: 'Entry', k: 'entry_no' }, { h: 'Description', k: 'description' }, { h: 'Debit', right: true, r: (r) => (r.debit ? rs(r.debit) : '') }, { h: 'Credit', right: true, r: (r) => (r.credit ? rs(r.credit) : '') }, { h: 'Balance', right: true, r: (r) => <b>{rs(r.balance)}</b> }]}
      foot={d && <tr><td colSpan={5} className="px-3 py-2 font-bold">Opening {rs(d.opening)} → Closing</td><td className="px-3 py-2 r font-bold">{rs(d.closing)}</td></tr>} /></div>
    <p className="text-xs text-muted mt-2">{kind === 'SUPPLIER' ? 'Positive = we owe the supplier.' : 'Positive = the customer owes us.'}</p></Modal>;
}
