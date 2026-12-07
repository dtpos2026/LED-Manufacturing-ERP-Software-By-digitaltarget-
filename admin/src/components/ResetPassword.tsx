import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { callFn } from '@/lib/fn';
import { useLive, tsMs, isOnline } from '@/lib/data';
import { Empty, Modal, Pill } from '@/components/ui';

/** Approve a software password / PIN reset for one computer. An online computer's sign-in screen switches to "set a new password" within seconds. */
export async function approveReset(deviceId: string, name?: string): Promise<string> {
  if (!confirm(`Allow ${name ?? 'this computer'} to reset its software password / PIN?\n\nIf the computer is online, its sign-in screen switches to "set a new password" within seconds (the old PIN is removed). The customer sets the new password themselves.`)) return '';
  try { await callFn('resetDevicePassword', { deviceId }); return 'Password reset approved. An online computer gets it within seconds; an offline one when it next connects.'; } catch (e) { return (e as Error).message; }
}
/** Lists a company's computers with a Reset button each (opened from the Companies page). */
export function CompanyResetModal({ companyId, name, onClose }: { companyId: string; name: string; onClose: () => void }) {
  const dev = useLive<{ computerName?: string; lastSeen?: unknown; status: string; resetAt?: unknown }>('devices', { eq: ['company_id', companyId], order: 'last_seen' }); const [msg, setMsg] = useState('');
  return (<Modal title={`Password / PIN reset - ${name}`} onClose={onClose}>
    <p className="text-sm text-muted mb-4">Pick the computer whose user forgot the password or PIN. They set a new one themselves; you never see it.</p>
    {msg && <div className="card p-3 mb-3 text-sm">{msg}</div>}
    {dev.rows.length === 0 ? <Empty text="No computer has activated a licence for this company yet. A computer appears here after it is activated with a licence key." /> : dev.rows.map((d) => (
      <div key={d.id} className="flex items-center justify-between gap-3 py-2.5 border-b border-line"><div><div className="font-semibold">{d.computerName ?? d.id.slice(0, 8)}</div><div className="text-xs text-muted">{tsMs(d.resetAt) > 0 ? `Last reset approved ${new Date(tsMs(d.resetAt)).toLocaleString('en-GB')}` : 'Never reset'}</div></div>
        <div className="flex items-center gap-2"><Pill tone={isOnline(tsMs(d.lastSeen)) ? 'green' : 'grey'}>{isOnline(tsMs(d.lastSeen)) ? 'Online' : 'Offline'}</Pill><button className="btn btn-primary !px-3 !py-1.5" onClick={async () => { const m = await approveReset(d.id, d.computerName); if (m) setMsg(m); }}><KeyRound size={15} />Allow reset</button></div></div>))}
  </Modal>);
}
