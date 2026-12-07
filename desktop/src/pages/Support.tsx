import { useCallback, useEffect, useRef, useState } from 'react';
import { Headphones, Send, Trash2 } from 'lucide-react';
import { PageTitle } from '@/components/ui';
import { Btn, Inp, useToast } from '@/components/kit';
import { call } from '@/lib/api';
import { CONTACT } from '@/branding.contact';

interface Msg { id: string; from: 'customer' | 'staff'; text: string; at: number }
/** Chat with Digital Target support. Needs internet only while you use this screen; the ERP itself stays offline. */
export default function Support() {
  const toast = useToast(); const [msgs, setMsgs] = useState<Msg[]>([]), [text, setText] = useState(''), [busy, setBusy] = useState(false), [offline, setOffline] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => { try { setMsgs((await call<{ messages: Msg[] }>('support:thread')).messages); setOffline(false); } catch { setOffline(true); } }, []);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 8000); return () => clearInterval(t); }, [load]);
  useEffect(() => { const f = () => void load(); window.addEventListener('dt-support-changed', f); return () => window.removeEventListener('dt-support-changed', f); }, [load]);   // staff reply arrives instantly
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs.length]);
  const send = async () => { if (!text.trim() || busy) return; setBusy(true); try { await call('support:send', { text }); setText(''); await load(); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); } };
  const clear = async () => { if (!confirm('Clear this chat from this computer? Digital Target keeps its own copy until they delete it.')) return; await call('support:clear'); await load(); };
  return (<><PageTitle title="Support" sub="Write to Digital Target. Replies appear here." />
    <div className="grid grid-cols-3 gap-5"><div className="card col-span-2 p-5 flex flex-col" style={{ minHeight: 420 }}>
      <div className="flex-1 space-y-2 overflow-y-auto max-h-[52vh]">{msgs.length === 0 && <div className="text-center text-muted py-16"><Headphones size={44} className="mx-auto mb-2 opacity-60" />{offline ? 'No internet connection right now.' : 'No messages yet. Say hello.'}</div>}
        {msgs.map((m) => <div key={m.id} className={`rounded-xl px-3 py-2 text-sm max-w-[80%] ${m.from === 'customer' ? 'ml-auto text-white' : 'bg-soft'}`} style={m.from === 'customer' ? { background: 'var(--primary)' } : undefined}><div className="text-[11px] opacity-70">{m.from === 'customer' ? 'You' : 'Digital Target'} · {m.at ? new Date(m.at).toLocaleString('en-GB') : ''}</div>{m.text}</div>)}<div ref={end} /></div>
      <div className="flex gap-2 mt-4"><Inp placeholder="Write your message…" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void send()} /><Btn kind="primary" disabled={busy || !text.trim()} onClick={() => void send()}><Send size={16} />Send</Btn><Btn onClick={() => void clear()} title="Clear chat on this computer"><Trash2 size={16} /></Btn></div></div>
      <div className="card p-5 text-sm space-y-2"><div className="font-bold">Other ways to reach us</div>{CONTACT.phones.map((p) => <div key={p}>📞 {p}</div>)}{CONTACT.emails.map((m) => <div key={m} className="break-all">✉️ {m}</div>)}<div className="text-xs text-muted pt-2">Chat needs an internet connection. Everything else in the ERP works offline.</div></div></div></>);
}
