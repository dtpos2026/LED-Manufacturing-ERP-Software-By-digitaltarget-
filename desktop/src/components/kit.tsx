import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X, Search, Trash2 } from 'lucide-react';
import { call } from '@/lib/api';

/* ---------- data hooks ---------- */
export function useQuery<T>(channel: string, payload?: unknown, enabled = true) {
  const [s, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: enabled });
  const [tick, setTick] = useState(0);
  const key = JSON.stringify(payload ?? null);
  useEffect(() => {
    if (!enabled) return; let alive = true; set((x) => ({ ...x, loading: true, error: undefined }));
    call<T>(channel, payload).then((data) => alive && set({ data, loading: false })).catch((e: Error) => alive && set({ error: e.message, loading: false }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel, key, tick, enabled]);
  return { ...s, reload: useCallback(() => setTick((t) => t + 1), []) };
}

/* ---------- toast ---------- */
const ToastCtx = createContext<(m: string, kind?: 'ok' | 'err') => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<{ id: number; m: string; kind: string }[]>([]);
  const push = useCallback((m: string, kind: 'ok' | 'err' = 'ok') => { const id = Date.now() + Math.random(); setList((l) => [...l, { id, m, kind }]); setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), kind === 'err' ? 6000 : 3000); }, []);
  return <ToastCtx.Provider value={push}>{children}
    <div className="fixed bottom-12 right-6 z-[60] space-y-2 no-print">{list.map((t) => <div key={t.id} className="pop rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-xl max-w-md" style={{ animationDelay: '0s', background: t.kind === 'err' ? '#DC2626' : '#16A34A' }}>{t.m}</div>)}</div></ToastCtx.Provider>;
}
/** Runs a mutation; failures are shown as a red toast with the friendly message, successes as green. Returns undefined on failure. */
export function useAct() {
  const toast = useToast(); const [busy, setBusy] = useState(false);
  const act = useCallback(async <T,>(channel: string, payload?: unknown, ok?: string): Promise<T | undefined> => {
    setBusy(true);
    try { const r = await call<T>(channel, payload); if (ok) toast(ok); return r; } catch (e) { toast((e as Error).message, 'err'); return undefined; } finally { setBusy(false); }
  }, [toast]);
  return { act, busy };
}

/* ---------- small building blocks ---------- */
export const Btn = ({ kind = 'ghost', sm, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'ghost' | 'danger'; sm?: boolean }) =>
  <button {...p} className={`btn ${kind === 'primary' ? 'btn-primary' : kind === 'danger' ? 'btn-danger' : ''} ${sm ? 'btn-sm' : ''} ${p.className ?? ''}`} />;
export const Field = ({ label, children, hint, className = '' }: { label: string; children: ReactNode; hint?: string; className?: string }) =>
  <label className={`block text-sm font-medium ${className}`}><span className="block mb-1 text-muted">{label}</span>{children}{hint && <span className="block text-xs text-muted mt-1">{hint}</span>}</label>;
export const Inp = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`inp ${p.className ?? ''}`} />;
export const Sel = (p: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`inp ${p.className ?? ''}`} />;
export const Chip = ({ tone, children }: { tone: 'green' | 'red' | 'amber' | 'blue' | 'gray'; children: ReactNode }) => {
  const c = { green: '#DCFCE7;#166534', red: '#FEE2E2;#991B1B', amber: '#FEF3C7;#92400E', blue: '#DBEAFE;#1E40AF', gray: '#E5E7EB;#374151' }[tone].split(';');
  return <span className="chip" style={{ background: c[0], color: c[1] }}>{children}</span>;
};
export const statusChip = (s: string) => <Chip tone={({ POSTED: 'green', COMPLETED: 'green', PAID: 'green', APPROVED: 'green', ACTIVE: 'green', PARTIAL: 'amber', PENDING: 'amber', UNPAID: 'red', REVERSED: 'red', REJECTED: 'red' } as Record<string, 'green' | 'red' | 'amber'>)[s] ?? 'gray'}>{s[0] + s.slice(1).toLowerCase()}</Chip>;

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card modal-card pop flex flex-col max-h-[88vh]" style={{ animationDelay: '0s', width: wide ? 'min(1100px, 94vw)' : 'min(640px, 94vw)' }}>
        <div className="no-print flex items-center justify-between px-5 py-3 text-white rounded-t-[13px]" style={{ background: 'var(--primary)' }}><h3 className="font-bold">{title}</h3><button onClick={onClose} aria-label="Close"><X size={20} /></button></div>
        <div className="modal-body p-5 overflow-y-auto">{children}</div>
        {footer && <div className="no-print px-5 py-3 border-t border-line flex justify-end gap-2">{footer}</div>}
      </div>
    </div>, document.body);
}
/** Asks for a reason (required for every reversal / rejection). */
export function ReasonDialog({ title, confirm = 'Confirm', danger, onClose, onSubmit }: { title: string; confirm?: string; danger?: boolean; onClose: () => void; onSubmit: (reason: string) => void }) {
  const [r, setR] = useState('');
  return <Modal title={title} onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind={danger ? 'danger' : 'primary'} disabled={!r.trim()} onClick={() => onSubmit(r.trim())}>{confirm}</Btn></>}>
    <Field label="Reason (required, saved in the audit log)"><textarea autoFocus className="inp" rows={3} value={r} onChange={(e) => setR(e.target.value)} /></Field></Modal>;
}

export interface Col<T> { h: string; k?: keyof T & string; r?: (row: T) => ReactNode; right?: boolean; w?: number | string }
export function Table<T extends object>({ cols, rows, onRow, empty = 'No records yet.', foot, dense }: { cols: Col<T>[]; rows: T[]; onRow?: (r: T) => void; empty?: string; foot?: ReactNode; dense?: boolean }) {
  return (
    <div className="overflow-auto rounded-xl border border-line"><table className="tbl" style={dense ? { fontSize: 13 } : undefined}>
      <thead><tr>{cols.map((c, ci) => <th key={ci} className={c.right ? 'r' : ''} style={{ width: c.w }}>{c.h}</th>)}</tr></thead>
      <tbody>{rows.length === 0 ? <tr><td colSpan={cols.length} className="text-center text-muted py-8">{empty}</td></tr>
        : rows.map((row, i) => <tr key={i} onClick={onRow ? () => onRow(row) : undefined} className={onRow ? 'cursor-pointer' : ''}>{cols.map((c, ci) => <td key={ci} className={c.right ? 'r' : ''}>{c.r ? c.r(row) : String((row as Record<string, unknown>)[c.k ?? ''] ?? '')}</td>)}</tr>)}</tbody>
      {foot && <tfoot>{foot}</tfoot>}</table></div>
  );
}
export const Tabs = ({ tabs, value, onChange }: { tabs: [string, string][]; value: string; onChange: (v: string) => void }) =>
  <div className="flex gap-1 border-b border-line mb-4 no-print overflow-x-auto">{tabs.map(([k, l]) => <button key={k} onClick={() => onChange(k)} className={`px-4 py-2 text-sm font-semibold whitespace-nowrap border-b-2 -mb-px ${value === k ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink'}`}>{l}</button>)}</div>;
export const SearchInput = ({ value, onChange, placeholder = 'Search...' }: { value: string; onChange: (v: string) => void; placeholder?: string }) =>
  <div className="relative w-72"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input className="inp" style={{ paddingLeft: 34 }} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} /></div>;
export const Stat = ({ label, value, tone }: { label: string; value: ReactNode; tone?: 'red' | 'green' }) =>
  <div className="card px-4 py-3"><div className="text-xs text-muted">{label}</div><div className={`text-lg font-extrabold ${tone === 'red' ? 'text-red-600' : tone === 'green' ? 'text-emerald-600' : ''}`}>{value}</div></div>;
export const Toolbar = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-3 mb-4 no-print">{children}</div>;

/* ---------- dates & money ---------- */
export const iso = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const monthStart = () => iso().slice(0, 8) + '01';
export function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  return <div className="flex items-center gap-2 text-sm"><span className="text-muted">From</span><Inp type="date" style={{ width: 150 }} value={from} onChange={(e) => onChange(e.target.value, to)} /><span className="text-muted">To</span><Inp type="date" style={{ width: 150 }} value={to} onChange={(e) => onChange(from, e.target.value)} /></div>;
}
/** Rupees (what people type) <-> paisa (what is stored). */
export const toPaisa = (v: string | number) => Math.round(Number(v || 0) * 100);
export const rs = (paisa: number) => (paisa / 100).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const qty = (n: number) => (Math.round(n * 1000) / 1000).toLocaleString('en-PK');
export const useDebounced = <T,>(v: T, ms = 250) => { const [d, set] = useState(v); useEffect(() => { const t = setTimeout(() => set(v), ms); return () => clearTimeout(t); }, [v, ms]); return d; };

/** Deletes a document for good (its stock and accounts effect is undone first). Asks to confirm. */
export function DeleteBtn({ kind, id, onDone, sm, className }: { kind: string; id: number; onDone: () => void; sm?: boolean; className?: string }) {
  const { act, busy } = useAct(); const [ask, setAsk] = useState(false);
  return <><Btn kind="danger" sm={sm} className={className} onClick={() => setAsk(true)}><Trash2 size={sm ? 13 : 16} />Delete</Btn>
    {ask && <Modal title="Delete permanently?" onClose={() => setAsk(false)} footer={<><Btn onClick={() => setAsk(false)}>Cancel</Btn><Btn kind="danger" disabled={busy} onClick={async () => { const r = await act('docs:delete', { kind, id }, 'Deleted'); setAsk(false); if (r !== undefined) onDone(); }}>Yes, delete</Btn></>}>
      <p className="text-sm">This removes the record completely. Its stock and accounts entries are undone and removed too, and it cannot be brought back. A line is kept in the audit log.</p></Modal>}</>;
}
/** Permanently deletes a master record (customer, item, user ...) or unapproved paperwork. Records already used in transactions are refused with a clear message. */
export function DeleteRecord({ channel, id, what, onDone, sm, className }: { channel: string; id: number; what: string; onDone: () => void; sm?: boolean; className?: string }) {
  const { act, busy } = useAct(); const [ask, setAsk] = useState(false);
  return <><Btn kind="danger" sm={sm} className={className} onClick={() => setAsk(true)}><Trash2 size={sm ? 13 : 16} />Delete</Btn>
    {ask && <Modal title={`Delete ${what}?`} onClose={() => setAsk(false)} footer={<><Btn onClick={() => setAsk(false)}>Cancel</Btn><Btn kind="danger" disabled={busy} onClick={async () => { const r = await act(channel as any, { id }, 'Deleted'); setAsk(false); if (r !== undefined) onDone(); }}>Yes, delete</Btn></>}>
      <p className="text-sm">This removes the {what} for good and it cannot be brought back. If it is already used in transactions it cannot be deleted - mark it inactive instead.</p></Modal>}</>;
}
export const useMemoRows = <T,>(rows: T[] | undefined, f: (r: T) => boolean) => useMemo(() => (rows ?? []).filter(f), [rows, f]);
