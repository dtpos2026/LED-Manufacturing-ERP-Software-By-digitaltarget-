import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { TrendingUp } from 'lucide-react';

export function PageTitle({ title, sub }: { title: string; sub?: string }) {
  return <div className="mb-5 page-title"><h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>{sub && <p className="text-muted text-sm mt-0.5">{sub}</p>}</div>;
}
export function Panel({ title, icon: Icon, action, children, className = '' }: { title: string; icon?: LucideIcon; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card overflow-hidden ${className}`}>
      <div className="flex items-center justify-between px-5 py-3 text-white" style={{ background: 'var(--primary)' }}>
        <h2 className="flex items-center gap-2 font-bold text-[15px]">{Icon && <Icon size={18} />}{title}</h2>{action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}
export function Kpi({ label, value, change, icon: Icon }: { label: string; value: string; change?: number | null; icon: LucideIcon }) {
  return (
    <div className="card p-4 flex items-center gap-3 border-b-[3px]" style={{ borderBottomColor: 'var(--primary)' }}>
      <div className="h-12 w-12 rounded-full grid place-items-center text-white shrink-0" style={{ background: 'var(--primary)' }}><Icon size={23} /></div>
      <div className="min-w-0"><div className="text-sm text-muted">{label}</div>
        <div className="text-xl font-extrabold leading-tight whitespace-nowrap">{value}</div>
        {change != null && <div className={`text-xs font-semibold flex items-center gap-1 ${change >= 0 ? 'text-emerald-600' : 'text-red-600'}`}><TrendingUp size={13} />{change >= 0 ? '+' : ''}{change}%</div>}</div>
    </div>
  );
}
export function StockBar({ qty, min }: { qty: number; min: number }) {
  const low = min > 0 && qty <= min, near = min > 0 && qty <= min * 2;
  const pct = Math.min(100, min > 0 ? (qty / (min * 4)) * 100 : 70);
  return <div className="h-2 w-36 rounded-full bg-line overflow-hidden"><div className="h-full rounded-full" style={{ width: pct + '%', background: low ? '#DC2626' : near ? '#F59E0B' : '#16A34A' }} /></div>;
}
const BADGE: Record<string, string> = { Sale: 'bg-emerald-500', Purchase: 'bg-blue-600', Production: 'bg-indigo-600', Return: 'bg-orange-500' };
export const TypeBadge = ({ t }: { t: string }) => <span className={`text-white text-xs font-semibold rounded px-2 py-0.5 ${BADGE[t] ?? 'bg-gray-500'}`}>{t}</span>;
