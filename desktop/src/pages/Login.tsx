import { useState } from 'react';
import { GeoMark } from '@/components/art';
import { call } from '@/lib/api';
import { useAuth, type Session } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { Btn, Field, Inp } from '@/components/kit';

/** First run creates the Owner; afterwards the same screen is the sign-in. */
export default function Login() {
  const { needsSetup, signIn } = useAuth(); const { theme } = useTheme();
  const [f, setF] = useState({ username: '', fullName: '', password: '', confirm: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (needsSetup && f.password !== f.confirm) return setErr('Passwords do not match');
    setBusy(true);
    try { signIn(await call<Session>(needsSetup ? 'auth:setup' : 'auth:login', f)); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="h-full grid place-items-center" style={{ background: `linear-gradient(135deg, ${theme.sidebar}, ${theme.primary})` }}>
      <form onSubmit={submit} className="card w-[430px] p-8 pop" style={{ animationDelay: '0s' }}>
        <div className="flex flex-col items-center text-center mb-6">
          <div className="h-16 w-16 rounded-2xl grid place-items-center mb-3 shadow-lg" style={{ background: 'var(--primary)' }}>{theme.logoUrl ? <img src={theme.logoUrl} alt="" className="h-10 object-contain" /> : <GeoMark size={38} />}</div>
          <h1 className="text-xl font-extrabold">{theme.loginTitle || theme.appName}</h1>
          <p className="text-sm text-muted mt-1">{needsSetup ? 'Welcome. Create the Owner account to begin.' : theme.loginSubtitle || 'Sign in to continue'}</p></div>
        <div className="space-y-3">
          {needsSetup && <Field label="Full name"><Inp autoFocus value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>}
          <Field label="Username" hint={needsSetup ? 'No spaces. Example: admin or admin123' : undefined}><Inp autoFocus={!needsSetup} autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
          <Field label="Password" hint={needsSetup ? 'At least 8 characters.' : undefined}><Inp type="password" autoComplete={needsSetup ? 'new-password' : 'current-password'} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          {needsSetup && <Field label="Confirm password"><Inp type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>}
          {err && <div role="alert" className="text-sm font-medium text-red-600 bg-red-50 rounded-lg px-3 py-2">{err}</div>}
          <Btn kind="primary" type="submit" disabled={busy} className="w-full justify-center py-2.5">{needsSetup ? 'Create owner account' : 'Sign in'}</Btn>
        </div>
        <p className="text-center text-xs text-muted mt-6">{theme.footerText}</p>
      </form>
    </div>
  );
}
