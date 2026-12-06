import { useState } from 'react';
import { UserCog } from 'lucide-react';
import { call } from '@/lib/api';
import { useAuth, type Session } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { useCompany } from '@/lib/company';
import { Btn, Field, Inp } from '@/components/kit';

/** Shown once, right after the default admin / 123 sign-in: the customer chooses their own username and password (and an optional 4-digit PIN). */
export default function FirstSetup() {
  const { session, signIn, signOut } = useAuth(); const { theme } = useTheme(); const co = useCompany();
  const [f, setF] = useState({ fullName: '', username: '', password: '', confirm: '', pin: '' }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (f.password !== f.confirm) return setErr('The two passwords do not match');
    if (f.pin && !/^\d{4}$/.test(f.pin)) return setErr('The PIN must be exactly 4 digits');
    setBusy(true); try { signIn(await call<Session>('auth:completeSetup', { fullName: f.fullName, username: f.username, password: f.password, pin: f.pin || undefined })); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="h-full grid place-items-center" style={{ background: `linear-gradient(135deg, ${theme.sidebar}, ${theme.primary})` }}>
      <form onSubmit={submit} className="card w-[470px] p-8 pop" style={{ animationDelay: '0s' }}>
        <div className="flex items-center gap-3 mb-1"><span className="h-11 w-11 rounded-xl grid place-items-center text-white" style={{ background: 'var(--primary)' }}><UserCog size={24} /></span><div><h1 className="text-xl font-extrabold">Set up your own login</h1><p className="text-xs text-muted">{co.name || theme.appName}</p></div></div>
        <p className="text-sm text-muted my-4">You signed in with the default account ({session?.username}). Choose your own username and password now. This keeps your business data private.</p>
        <div className="space-y-3">
          <Field label="Your name"><Inp autoFocus value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
          <Field label="New username" hint="Letters and numbers, no spaces. Example: owner or ali123"><Inp autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="New password" hint="At least 6 characters"><Inp type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
            <Field label="Confirm password"><Inp type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field></div>
          <Field label="4-digit PIN (optional)" hint="Next time you can open the software with just this PIN."><Inp inputMode="numeric" maxLength={4} placeholder="e.g. 1234" value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></Field>
          {err && <div role="alert" className="text-sm font-medium text-red-600 bg-red-50 rounded-lg px-3 py-2">{err}</div>}
          <Btn kind="primary" type="submit" disabled={busy || !f.fullName.trim() || !f.username.trim() || f.password.length < 6} className="w-full justify-center py-2.5">Save and continue</Btn>
          <button type="button" className="block mx-auto text-xs text-muted" onClick={() => void signOut()}>Sign out</button></div>
      </form>
    </div>);
}
