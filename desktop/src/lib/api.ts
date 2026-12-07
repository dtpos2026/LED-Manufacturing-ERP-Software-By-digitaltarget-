import type { Channel, DashboardSummary, IpcResult } from '@shared/channels';
import { mockDashboard } from './mock';

declare global { interface Window { erp?: { invoke: (c: Channel, p?: unknown) => Promise<IpcResult<unknown>>; onChanged?: (cb: (e: { kind: string; themeChanged: boolean }) => void) => () => void } } }

export const inElectron = typeof window !== 'undefined' && !!window.erp;

const BRIDGE = import.meta.env.VITE_BRIDGE_URL as string | undefined;
export async function call<T>(channel: Channel, payload?: unknown): Promise<T> {
  if (!window.erp && BRIDGE) {   // development only: runs the real UI against the real services in a normal browser
    const r = (await (await fetch(BRIDGE, { method: 'POST', body: JSON.stringify({ channel, payload }) })).json()) as IpcResult<T>;
    if (!r.ok) throw new Error(r.error); return r.data;
  }
  if (!window.erp) {
    // Browser preview only (design review / screenshots). The packaged app always has window.erp.
    if (channel === 'auth:status') return { needsSetup: false, session: { userId: 1, username: 'demo', fullName: 'Demo User', role: 'Owner', permissions: ['*'] } } as T;
    if (channel === 'dashboard:summary') return mockDashboard((payload as { range?: 'month' | 'week' } | undefined)?.range) as T;
    if (channel === 'settings:get') return { name: 'Demo', themeJson: localStorage.getItem('theme'), plan: { name: 'Basic Plan', price: 1200000 } } as T;
    if (channel === 'settings:saveTheme') { localStorage.setItem('theme', JSON.stringify(payload)); return payload as T; }
    return {} as T;
  }
  const r = (await window.erp.invoke(channel, payload)) as IpcResult<T>;
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
export type { DashboardSummary };
