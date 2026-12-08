import { useState, type FormEvent } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { GeoMark } from '@/components/art';
import { useLicense } from '@/lib/license';

/** Shown instead of the app when the licence is missing, expired, suspended, revoked or the device is blocked. Data is never deleted. */
export default function LicenseScreen() {
  const { info, activate, recheck, setBackupOnly } = useLicense();
  const [key, setKey] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => { e.preventDefault(); setErr(''); setBusy(true); try { await activate(key); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); } };
  const check = async () => { setBusy(true); setErr(''); try { await recheck(); } finally { setBusy(false); } };
  const blocked = info && ['suspended', 'revoked', 'blocked'].includes(info.state); const pending = info?.state === 'pending';
  return (
    <div className="h-full grid place-items-center p-6" style={{ background: 'var(--bg)' }}>
      <div className="card p-10 w-full max-w-lg text-center">
        {blocked ? <ShieldAlert size={44} className="mx-auto text-orange-500" /> : <div className="h-16 w-16 rounded-2xl grid place-items-center mx-auto" style={{ background: 'var(--primary)' }}><GeoMark size={38} /></div>}
        <h1 className="text-2xl font-extrabold mt-4">{info?.state === 'unlicensed' ? 'Activate your software' : pending ? 'Waiting for approval' : 'Licence needs attention'}</h1>
        <p role="status" className="text-muted mt-2">{info?.message}</p>
        {pending && <p className="text-sm mt-3">Give this computer\u2019s code to Digital Target. As soon as they approve it, this screen opens the software by itself.</p>}
        {!pending && <form onSubmit={submit} className="mt-6 space-y-3 text-left">
          <label className="block text-sm font-medium">Licence key<input className="inp mt-1 font-mono tracking-wider" value={key} onChange={(e) => setKey(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" autoFocus /></label>
          {err && <div role="alert" className="text-sm text-red-600 bg-red-500/10 rounded-lg px-3 py-2">{err}</div>}
          <button className="btn btn-primary w-full" disabled={busy || key.trim().length < 8}>{busy ? 'Please wait…' : 'Activate'}</button>
        </form>}
        <button className="btn btn-ghost mt-3" onClick={check} disabled={busy}><RefreshCw size={16} />Check again</button>
        {info?.state !== 'unlicensed' && <div className="mt-6 text-xs text-muted">Your data is safe and untouched. You can still sign in to take a backup.<br /><button className="underline mt-1" onClick={() => setBackupOnly(true)}>Continue to backup only</button></div>}
        <div className="mt-6 text-[11px] text-muted font-mono">Computer code: {info?.deviceId.slice(0, 8).toUpperCase()}</div>
      </div>
    </div>
  );
}
