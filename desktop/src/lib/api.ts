import type { Channel, DashboardSummary, IpcResult } from '@shared/channels';
import { mockDashboard } from './mock';

declare global { interface Window { erp?: { invoke: (c: Channel, p?: unknown) => Promise<IpcResult<unknown>> } } }

export const inElectron = typeof window !== 'undefined' && !!window.erp;

export async function call<T>(channel: Channel, payload?: unknown): Promise<T> {
  if (!window.erp) {
    // Browser preview only (design review / screenshots). The packaged app always has window.erp.
    if (channel === 'dashboard:summary') return mockDashboard() as T;
    if (channel === 'settings:get') return { name: 'Digital Target Demo', themeJson: localStorage.getItem('theme') } as T;
    if (channel === 'settings:saveTheme') { localStorage.setItem('theme', JSON.stringify(payload)); return payload as T; }
    return {} as T;
  }
  const r = (await window.erp.invoke(channel, payload)) as IpcResult<T>;
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
export type { DashboardSummary };
