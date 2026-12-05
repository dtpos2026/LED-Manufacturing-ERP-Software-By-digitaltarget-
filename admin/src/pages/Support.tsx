import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { COLLECTIONS } from '@dt/contracts';
import { db, auth } from '@/firebase';
import { useAuth } from '@/auth';
import { useLive, tsMs } from '@/lib/data';
import { logActivity } from '@/lib/log';
import { Empty, Pill, Title } from '@/components/ui';

interface Ticket { id: string; companyId: string; subject: string; status: string; createdAt?: unknown }
interface Msg { id: string; from: string; text: string; createdAt?: unknown }
interface Co { id: string; name: string }
export default function Support() {
  const { role } = useAuth(); const can = role === 'superAdmin' || role === 'admin' || role === 'support';
  const t = useLive<Ticket>(query(collection(db, COLLECTIONS.supportTickets), orderBy('createdAt', 'desc')));
  const cos = useLive<Co>(query(collection(db, COLLECTIONS.companies))); const name = useMemo(() => Object.fromEntries(cos.rows.map((c) => [c.id, c.name])), [cos.rows]);
  const [sel, setSel] = useState<Ticket | null>(null); const [text, setText] = useState('');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  useEffect(() => {
    setMsgs([]); if (!sel) return;
    return onSnapshot(query(collection(db, COLLECTIONS.supportTickets, sel.id, 'messages'), orderBy('createdAt')), (s) => setMsgs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Msg, 'id'>) }))));
  }, [sel?.id]);
  const send = async () => { if (!sel || !text.trim()) return; await addDoc(collection(db, COLLECTIONS.supportTickets, sel.id, 'messages'), { from: 'staff', text: text.trim(), adminId: auth.currentUser!.uid, createdAt: serverTimestamp() }); setText(''); await logActivity('ticket.reply', {}, sel.companyId); };
  const setStatus = async (s: string) => { if (!sel) return; await updateDoc(doc(db, COLLECTIONS.supportTickets, sel.id), { status: s }); setSel({ ...sel, status: s }); await logActivity(`ticket.${s}`, { subject: sel.subject }, sel.companyId); };
  const live = t.rows.find((x) => x.id === sel?.id) ?? sel;
  return (<><Title title="Support" sub="Tickets raised by customers; reply here and close when solved." />
    <div className="grid grid-cols-5 gap-5"><div className="card col-span-2 overflow-hidden fade-up">{t.error ? <Empty text={t.error} /> : t.rows.length === 0 ? <Empty text="No tickets." /> : t.rows.map((x) => (
      <button key={x.id} onClick={() => setSel(x)} className={`w-full text-left px-5 py-3 border-b border-line hover:bg-soft/60 ${sel?.id === x.id ? 'bg-soft' : ''}`}><div className="flex justify-between"><span className="font-semibold">{x.subject}</span><Pill tone={x.status === 'open' ? 'orange' : x.status === 'closed' ? 'grey' : 'green'}>{x.status}</Pill></div><div className="text-xs text-muted">{name[x.companyId] ?? x.companyId} · {tsMs(x.createdAt) ? new Date(tsMs(x.createdAt)).toLocaleDateString('en-GB') : ''}</div></button>))}</div>
      <div className="card col-span-3 p-5 fade-up">{!live ? <Empty text="Select a ticket." /> : (<><div className="flex justify-between items-center mb-3"><h3 className="font-bold text-lg">{live.subject}</h3>{can && <div className="space-x-2">{live.status !== 'solved' && <button className="btn btn-ghost" onClick={() => setStatus('solved')}>Mark solved</button>}{live.status !== 'closed' && <button className="btn btn-ghost" onClick={() => setStatus('closed')}>Close</button>}{live.status !== 'open' && <button className="btn btn-ghost" onClick={() => setStatus('open')}>Reopen</button>}</div>}</div>
        <div className="space-y-2 max-h-[45vh] overflow-y-auto">{msgs.map((m) => <div key={m.id} className={`rounded-lg px-3 py-2 text-sm max-w-[80%] ${m.from === 'staff' ? 'ml-auto bg-brand/15' : 'bg-soft'}`}><div className="text-xs text-muted">{m.from === 'staff' ? 'Digital Target' : 'Customer'}</div>{m.text}</div>)}</div>
        {can && live.status !== 'closed' && <div className="flex gap-2 mt-4"><input className="input" placeholder="Write a reply…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} /><button className="btn btn-primary" onClick={send}>Send</button></div>}</>)}</div></div></>);
}
