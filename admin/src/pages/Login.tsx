import { useState, type FormEvent } from 'react';
import { Lock, Mail, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/auth';
import { GeoMark } from '@/components/Shell';

export default function Login() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await signIn(email.trim(), pw); }
    catch (ex) { const m = (ex as { message?: string }).message ?? ''; setErr(/rate|too many/i.test(m) ? 'Too many attempts. Try again later.' : /fetch|network|load failed|timeout/i.test(m) ? 'Cannot reach the server. Check the internet connection (or a blocker/firewall), then try again.' : /invalid login|invalid_credentials|invalid email or password/i.test(m) ? 'Invalid email or password.' : `Sign-in failed: ${m || 'unknown error'}`); }
    finally { setBusy(false); }
  };
  return (
    <div className="min-h-full grid place-items-center p-6" style={{ background: 'linear-gradient(135deg, #240046, #3C096C 55%, #5A189A)' }}>
      <form onSubmit={submit} className="card w-full max-w-[420px] p-9 fade-up">
        <div className="flex flex-col items-center mb-7"><div className="h-16 w-16 rounded-2xl grid place-items-center bg-brand"><GeoMark size={40} /></div>
          <h1 className="mt-4 text-2xl font-extrabold">DT Super Admin</h1><p className="text-sm text-muted">Digital Target - Software &amp; Technologies</p></div>
        <label className="block text-sm font-medium mb-4">Email<div className="relative mt-1"><Mail size={17} className="absolute left-3 top-3 text-muted" /><input className="input pl-10" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></div></label>
        <label className="block text-sm font-medium mb-5">Password<div className="relative mt-1"><Lock size={17} className="absolute left-3 top-3 text-muted" /><input className="input pl-10" type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></div></label>
        {err && <div role="alert" className="mb-4 flex items-center gap-2 text-sm text-red-600 bg-red-500/10 rounded-lg px-3 py-2"><ShieldAlert size={16} />{err}</div>}
        <button className="btn btn-primary w-full justify-center" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="mt-6 text-center text-xs text-muted">Powered by Digital Target</p>
      </form>
    </div>
  );
}
