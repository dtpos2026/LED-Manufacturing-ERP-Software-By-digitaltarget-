import { useMemo, useState, type FormEvent } from 'react';
import { DEFAULT_THEME, ERP_MODULES } from '@dt/contracts';
import { Link } from 'react-router-dom';
import { Archive, ArchiveRestore, KeyRound, Pencil, Plus, Search } from 'lucide-react';
import { CompanyResetModal } from '@/components/ResetPassword';
import { supabase } from '@/supabase';
import { can, useAuth } from '@/auth';
import { useLive, tsMs } from '@/lib/data';
import { logActivity } from '@/lib/log';
import { callFn } from '@/lib/fn';
import { Empty, Field, Modal, Pill, Title } from '@/components/ui';

interface Company { id: string; companyId: string; name: string; owner?: string; phone?: string; email?: string; address?: string; city?: string; country?: string; productName?: string; archived: boolean; createdAt?: unknown }
const blank = { name: '', owner: '', phone: '', email: '', address: '', city: '', country: 'Pakistan', productName: 'DT Enterprise ERP' };
const PRODUCTS = ['DT Enterprise ERP', 'DT Retail POS', 'DT Restaurant POS'];

export default function Companies() {
  const { role } = useAuth();
  const editable = can.manageCompanies(role);
  const { rows, loading, error } = useLive<Company>('companies', { order: 'created_at' });
  const [q, setQ] = useState(''); const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<{ id?: string; data: typeof blank } | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [reset, setReset] = useState<Company | null>(null);

  const list = useMemo(() => rows.filter((c) => c.archived === showArchived && `${c.name} ${c.owner} ${c.city} ${c.email}`.toLowerCase().includes(q.toLowerCase())), [rows, q, showArchived]);

  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!form) return; setErr('');
    const d = Object.fromEntries(Object.entries(form.data).map(([k, v]) => [k, v.trim()])) as typeof blank;
    if (d.name.length < 2) return setErr('Company name is required.');
    if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) return setErr('Enter a valid email address.');
    setBusy(true);
    try {
      const row = { name: d.name, owner: d.owner, phone: d.phone, email: d.email, address: d.address, city: d.city, country: d.country, product_name: d.productName };
      if (form.id) { const { error } = await supabase.from('companies').update(row).eq('id', form.id); if (error) throw error; await logActivity('company.updated', { name: d.name }, form.id); }
      else {
        const { data, error } = await supabase.from('companies').insert({ ...row, status: 'active' }).select('id').single(); if (error) throw error; const id = data.id as string;
        await supabase.from('module_configs').insert({ company_id: id, product_id: 'led-erp', enabled: [...ERP_MODULES], version: 1 });
        if (role === 'superAdmin') await supabase.from('themes').insert({ company_id: id, version: 1, config: { ...DEFAULT_THEME, appName: d.name } });
        await logActivity('company.created', { name: d.name }, id);
      }
      setForm(null);
    } catch (ex) { setErr((ex as Error).message.includes('row-level') ? 'You do not have permission to do this.' : (ex as Error).message); }
    finally { setBusy(false); }
  };
  const del = async (c: Company) => { if (!confirm(`DELETE "${c.name}" permanently?\n\nIts licences, computers, invoices and payments are all erased. This cannot be undone.`)) return; try { await callFn('deleteCompany', { companyId: c.id }); } catch (e) { alert((e as Error).message); } };
  const toggleArchive = async (c: Company) => {
    if (!c.archived && !confirm(`Archive "${c.name}"? Its licences and data are kept; it just leaves the active list.`)) return;
    await supabase.from('companies').update({ status: c.archived ? 'active' : 'archived' }).eq('id', c.id); await logActivity(c.archived ? 'company.restored' : 'company.archived', { name: c.name }, c.id);
  };
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form!, data: { ...form!.data, [k]: e.target.value } });

  return (<>
    <Title title="Companies" sub="Every company has its own ID, licence, theme and modules." right={editable && <button className="btn btn-primary" onClick={() => { setErr(''); setForm({ data: blank }); }}><Plus size={18} />Add Company</button>} />
    <div className="card p-4 mb-5 flex items-center gap-3 fade-up">
      <div className="relative flex-1 max-w-md"><Search size={17} className="absolute left-3 top-3 text-muted" /><input className="input pl-10" placeholder="Search name, owner, city, email…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Show archived</label>
    </div>
    <div className="card overflow-hidden fade-up">
      {error ? <Empty text={error} /> : loading ? <Empty text="Loading…" /> : list.length === 0 ? <Empty text={showArchived ? 'No archived companies.' : 'No companies yet. Click “Add Company” to create the first one.'} /> : (
        <table className="w-full text-sm"><thead className="bg-soft text-left"><tr><th className="px-5 py-3">Company</th><th>Owner</th><th>Contact</th><th>City</th><th>Product</th><th>Registered</th><th>Status</th><th className="pr-5 text-right">Actions</th></tr></thead>
          <tbody>{list.map((c) => (<tr key={c.id} className="border-t border-line hover:bg-soft/60">
            <td className="px-5 py-3"><Link to={`/companies/${c.id}`} className="font-semibold text-brand-2 hover:underline">{c.name}</Link><div className="text-xs text-muted font-mono">{c.companyId}</div></td><td>{c.owner || '-'}</td>
            <td><div>{c.phone || '-'}</div><div className="text-xs text-muted">{c.email}</div></td><td>{c.city || '-'}</td><td>{c.productName || '-'}</td>
            <td>{tsMs(c.createdAt) ? new Date(tsMs(c.createdAt)).toLocaleDateString('en-GB') : '-'}</td><td><Pill tone={c.archived ? 'grey' : 'green'}>{c.archived ? 'Archived' : 'Active'}</Pill></td>
            <td className="pr-5 text-right whitespace-nowrap">{editable && <><button className="btn btn-ghost !px-2.5 !py-1.5 mr-2" title="Password / PIN reset" onClick={() => setReset(c)}><KeyRound size={15} /></button><button className="btn btn-ghost !px-2.5 !py-1.5 mr-2" title="Edit" onClick={() => { setErr(''); setForm({ id: c.id, data: { name: c.name, owner: c.owner ?? '', phone: c.phone ?? '', email: c.email ?? '', address: c.address ?? '', city: c.city ?? '', country: c.country ?? '', productName: c.productName ?? '' } }); }}><Pencil size={15} /></button>
              <button className="btn btn-ghost !px-2.5 !py-1.5" title={c.archived ? 'Restore' : 'Archive'} onClick={() => toggleArchive(c)}>{c.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}</button>
              <button className="btn btn-ghost !px-2.5 !py-1.5 !text-red-600" title="Delete permanently" onClick={() => void del(c)}>Delete</button></>}</td></tr>))}</tbody></table>)}
    </div>
    {reset && <CompanyResetModal companyId={reset.id} name={reset.name} onClose={() => setReset(null)} />}
    {form && <Modal title={form.id ? 'Edit Company' : 'Add Company'} onClose={() => setForm(null)}>
      <form onSubmit={save} className="grid grid-cols-2 gap-4">
        <div className="col-span-2"><Field label="Company name *"><input className="input" value={form.data.name} onChange={set('name')} autoFocus /></Field></div>
        <Field label="Business owner"><input className="input" value={form.data.owner} onChange={set('owner')} /></Field><Field label="Phone"><input className="input" value={form.data.phone} onChange={set('phone')} /></Field>
        <Field label="Email"><input className="input" type="email" value={form.data.email} onChange={set('email')} /></Field><Field label="Software product"><select className="input" value={form.data.productName} onChange={set('productName')}>{PRODUCTS.map((p) => <option key={p}>{p}</option>)}</select></Field>
        <div className="col-span-2"><Field label="Address"><input className="input" value={form.data.address} onChange={set('address')} /></Field></div>
        <Field label="City"><input className="input" value={form.data.city} onChange={set('city')} /></Field><Field label="Country"><input className="input" value={form.data.country} onChange={set('country')} /></Field>
        {err && <div role="alert" className="col-span-2 text-sm text-red-600 bg-red-500/10 rounded-lg px-3 py-2">{err}</div>}
        <div className="col-span-2 flex justify-end gap-3 pt-2"><button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save company'}</button></div>
      </form></Modal>}
  </>);
}
