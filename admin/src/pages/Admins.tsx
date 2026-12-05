import { useState } from 'react';
import { collection, query } from 'firebase/firestore';
import { ADMIN_ROLES } from '@dt/contracts';
import { db } from '@/firebase';
import { useAuth } from '@/auth';
import { useLive } from '@/lib/data';
import { callFn } from '@/lib/fn';
import { Empty, Field, Panel, Pill, Title, FunctionsNotice } from '@/components/ui';

interface Adm { id: string; email?: string; role: string }
export default function Admins() {
  const { role } = useAuth(); const sup = role === 'superAdmin';
  const a = useLive<Adm>(sup ? query(collection(db, 'admins')) : null);
  const [email, setEmail] = useState(''); const [r, setR] = useState('support'); const [msg, setMsg] = useState('');
  const set = async (em: string, rl: string) => { setMsg(''); try { await callFn('setAdminRole', { email: em, role: rl }); setMsg(rl === 'none' ? 'Access removed.' : 'Role saved. The person must sign in again to receive it.'); setEmail(''); } catch (e) { setMsg((e as Error).message); } };
  if (!sup) return <><Title title="Admins & Roles" /><div className="card"><Empty text="Only a Super Admin can manage staff accounts." /></div></>;
  return (<><FunctionsNotice /><Title title="Admins & Roles" sub="Staff must already have a Firebase Authentication account; roles are stored as secure custom claims." />
    <Panel title="Add or change a role"><div className="grid grid-cols-3 gap-4 items-end"><Field label="Staff email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label="Role"><select className="input" value={r} onChange={(e) => setR(e.target.value)}>{ADMIN_ROLES.map((x) => <option key={x}>{x}</option>)}</select></Field><button className="btn btn-primary" onClick={() => void set(email.trim(), r)} disabled={!email}>Save role</button></div>{msg && <div className="mt-3 text-sm">{msg}</div>}</Panel>
    <div className="card overflow-hidden mt-6 fade-up">{a.rows.length === 0 ? <Empty text="No staff recorded yet." /> : (<table className="w-full text-sm"><thead className="bg-soft text-left"><tr><th className="px-5 py-3">Email</th><th>Role</th><th className="pr-5 text-right">Actions</th></tr></thead><tbody>{a.rows.map((x) => <tr key={x.id} className="border-t border-line"><td className="px-5 py-3">{x.email ?? x.id}</td><td><Pill tone="purple">{x.role}</Pill></td><td className="pr-5 text-right">{x.email && <button className="btn btn-ghost !px-2.5 !py-1.5 !text-red-600" onClick={() => confirm(`Remove access for ${x.email}?`) && void set(x.email!, 'none')}>Remove</button>}</td></tr>)}</tbody></table>)}</div></>);
}
