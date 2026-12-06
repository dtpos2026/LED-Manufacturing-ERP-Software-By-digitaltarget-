import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/supabase';
import { useAuth } from '@/auth';
import { useLive, tsMs } from '@/lib/data';
import { logActivity } from '@/lib/log';
import { Empty, Pill, Title } from '@/components/ui';

interface Ticket { id: string; companyId: string; company?: string; subject: string; status: string; createdAt?: unknown }
interface Msg { id: string; from: string; text: string; createdAt?: unknown }
interface Row { id: string; sender: string; body: string; created_at: number }
interface Co { id: string; name: string }
export default function Support() {
  const { role, user } = useAuth(); const can = role === 'superAdmin' || role === 'admin' || role === 'support'; const canDelete = role === 'superAdmin' || role === 'admin';
  const t = useLive<Ticket>('support_tickets', { order: 'last_message_at' });
  const cos = useLive<Co>('companies'); const name = useMemo(() => Object.fromEntries(cos.rows.map((c) => [c.id, c.name])), [cos.rows]);
  const [sel, setSel] = useState<Ticket | null>(null); const [text, setText] = useState('');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const loadMsgs = async (id: string) => { const { data } = await supabase.from('support_messages').select('id,sender,body,created_at').eq('ticket_id', id).order('created_at'); setMsgs(((data ?? []) as unknown as Row[]).map((m) => ({ id: m.id, from: m.sender, text: m.body, createdAt: m.created_at }))); };
  useEffect(() => {
    setMsgs([]); if (!sel) return; const id = sel.id; void loadMsgs(id);
    void supabase.from('support_tickets').update({ unread_staff: false }).eq('id', id);
    const ch = supabase.channel(`msgs-${id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'support_messages', filter: `ticket_id=eq.${id}` }, () => void loadMsgs(id)).subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [sel?.id]);
  const send = async () => { if (!sel || !text.trim()) return; const now = Date.now(); const { error } = await supabase.from('support_messages').insert({ ticket_id: sel.id, sender: 'staff', body: text.trim(), staff_email: user?.email ?? null, created_at: now }); if (error) return alert(error.message); await supabase.from('support_tickets').update({ last_message_at: now, unread_staff: false }).eq('id', sel.id); setText(''); void loadMsgs(sel.id); await logActivity('ticket.reply', {}, sel.companyId); };
  const setStatus = async (s: string) => { if (!sel) return; await supabase.from('support_tickets').update({ status: s }).eq('id', sel.id); setSel({ ...sel, status: s }); await logActivity(`ticket.${s}`, { subject: sel.subject }, sel.companyId); };
  const clearChat = async () => { if (!sel || !confirm('Clear every message in this chat? The ticket stays; the customer sees an empty chat.')) return;
    const { count } = await supabase.from('support_messages').delete({ count: 'exact' }).eq('ticket_id', sel.id); void loadMsgs(sel.id);
    await logActivity('ticket.chat.cleared', { subject: sel.subject, messages: count ?? 0 }, sel.companyId); };
  const deleteChat = async () => { if (!sel || !confirm('Delete this whole chat and ticket permanently?')) return;
    await supabase.from('support_tickets').delete().eq('id', sel.id); await logActivity('ticket.deleted', { subject: sel.subject }, sel.companyId); setSel(null); };
  const live = t.rows.find((x) => x.id === sel?.id) ?? sel;
  return (<><Title title="Support" sub="Tickets raised by customers; reply here and close when solved." />
    <div className="grid grid-cols-5 gap-5"><div className="card col-span-2 overflow-hidden fade-up">{t.error ? <Empty text={t.error} /> : t.rows.length === 0 ? <Empty text="No tickets." /> : t.rows.map((x) => (
      <button key={x.id} onClick={() => setSel(x)} className={`w-full text-left px-5 py-3 border-b border-line hover:bg-soft/60 ${sel?.id === x.id ? 'bg-soft' : ''}`}><div className="flex justify-between"><span className="font-semibold">{x.subject}</span><Pill tone={x.status === 'open' ? 'orange' : x.status === 'closed' ? 'grey' : 'green'}>{x.status}</Pill></div><div className="text-xs text-muted">{x.company || name[x.companyId ?? ''] || ''} · {tsMs(x.createdAt) ? new Date(tsMs(x.createdAt)).toLocaleDateString('en-GB') : ''}</div></button>))}</div>
      <div className="card col-span-3 p-5 fade-up">{!live ? <Empty text="Select a ticket." /> : (<><div className="flex justify-between items-center mb-3"><h3 className="font-bold text-lg">{live.subject}</h3>{can && <div className="space-x-2">{live.status !== 'solved' && <button className="btn btn-ghost" onClick={() => setStatus('solved')}>Mark solved</button>}{live.status !== 'closed' && <button className="btn btn-ghost" onClick={() => setStatus('closed')}>Close</button>}{live.status !== 'open' && <button className="btn btn-ghost" onClick={() => setStatus('open')}>Reopen</button>}{canDelete && <><button className="btn btn-ghost" onClick={() => void clearChat()}>Clear chat</button><button className="btn btn-ghost !text-red-600" onClick={() => void deleteChat()}>Delete chat</button></>}</div>}</div>
        <div className="space-y-2 max-h-[45vh] overflow-y-auto">{msgs.map((m) => <div key={m.id} className={`rounded-lg px-3 py-2 text-sm max-w-[80%] ${m.from === 'staff' ? 'ml-auto bg-brand/15' : 'bg-soft'}`}><div className="text-xs text-muted">{m.from === 'staff' ? 'Digital Target' : 'Customer'}</div>{m.text}</div>)}</div>
        {can && live.status !== 'closed' && <div className="flex gap-2 mt-4"><input className="input" placeholder="Write a reply…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} /><button className="btn btn-primary" onClick={send}>Send</button></div>}</>)}</div></div></>);
}
