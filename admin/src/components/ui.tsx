import { useState, type ReactNode } from 'react';
import { Check, Copy, X } from 'lucide-react';

export const Title = ({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) => (
  <div className="flex items-end justify-between mb-6 fade-up"><div><h2 className="text-[34px] font-extrabold tracking-tight leading-tight">{title}</h2>{sub && <p className="text-lg text-muted mt-0.5">{sub}</p>}<div className="mt-2 h-[3px] w-14 rounded bg-brand-2" /></div>{right}</div>
);
export const Panel = ({ title, right, children, className = '' }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`card overflow-hidden fade-up ${className}`}><div className="flex items-center justify-between px-6 pt-5 pb-3"><h3 className="text-xl font-bold flex items-center gap-3"><span className="h-6 w-1.5 rounded bg-brand" />{title}</h3>{right}</div><div className="px-6 pb-5">{children}</div></section>
);
const TONES: Record<string, string> = { green: 'bg-emerald-500/15 text-emerald-600', orange: 'bg-orange-500/15 text-orange-600', red: 'bg-red-500/15 text-red-600', grey: 'bg-slate-500/15 text-slate-500', purple: 'bg-brand/15 text-brand-2' };
export const Pill = ({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) => <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{children}</span>;
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (<div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-6" onMouseDown={onClose}><div className={`card w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} max-h-[90vh] overflow-y-auto fade-up`} onMouseDown={(e) => e.stopPropagation()}>
    <div className="flex items-center justify-between px-6 py-4 border-b border-line"><h3 className="text-lg font-bold">{title}</h3><button onClick={onClose} className="p-1 rounded hover:bg-soft"><X size={20} /></button></div><div className="p-6">{children}</div></div></div>);
}
export const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => (<label className="block text-sm font-medium">{label}<div className="mt-1">{children}</div>{hint && <div className="text-xs text-muted mt-1">{hint}</div>}</label>);
export const Empty = ({ text }: { text: string }) => <div className="py-10 text-center text-muted text-sm">{text}</div>;

/** Kept so older screens compile; everything now runs on Supabase so there is nothing to warn about. */
export const FunctionsNotice = () => null;

/** Click-to-copy text. */
export function Copyable({ text, children }: { text: string; children?: ReactNode }) {
  const [ok, setOk] = useState(false);
  return (<button type="button" title="Copy" className="inline-flex items-center gap-1.5 hover:text-brand-2 text-left" onClick={() => { void navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1200); }}>
    {children ?? text}{ok ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} className="opacity-50" />}</button>);
}
