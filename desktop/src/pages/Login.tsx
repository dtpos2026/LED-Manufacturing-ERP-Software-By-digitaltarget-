import { useEffect, useRef, useState } from 'react';
import { Delete, KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react';
import { GeoMark } from '@/components/art';
import { call } from '@/lib/api';
import { forgetPin, pinUser, useAuth, type Session } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { useBrand } from '@/lib/brand';
import { Btn, Field, Inp } from '@/components/kit';

/** Sign-in: quick 4-digit PIN (if the user made one), normal username + password, and the "forgot password" reset that Digital Target approves from the Super Admin panel. */
export default function Login() {
  const { needsSetup, defaultAccount, resetAvailable, owners, signIn, refresh } = useAuth(); const { theme } = useTheme();
  const [mode, setMode] = useState<'pick' | 'pin' | 'password' | 'reset' | 'request'>('pick');
  interface Choice { username: string; fullName: string; role: string; hasPin: boolean }
  const [users, setUsers] = useState<Choice[] | null>(null); const [sel, setSel] = useState<Choice | null>(null);
  const loadUsers = () => call<Choice[]>('auth:users').then((u) => { const last = localStorage.getItem('dt-last-user'); setUsers([...u].sort((a, b) => Number(b.username === last) - Number(a.username === last))); }).catch(() => setUsers([]));
  useEffect(() => { void loadUsers(); }, []);
  const choose = (u: Choice) => { setSel(u); setF((x) => ({ ...x, username: u.username, password: defaultAccount && u.username === 'admin' ? '123' : '' })); setPin(''); setErr(''); setMode(u.hasPin ? 'pin' : 'password'); };
  useEffect(() => { if (users && users.length === 1 && !sel && mode === 'pick' && !needsSetup) choose(users[0]); /* a single user: no need to pick */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users, needsSetup]);
  const [f, setF] = useState({ username: defaultAccount ? 'admin' : '', fullName: '', password: defaultAccount ? '123' : '', confirm: '' });
  const [pin, setPin] = useState(''); const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false); const pu = sel?.hasPin ? { u: sel.username, n: sel.fullName } : null;
  const [rs, setRs] = useState({ username: '', password: '', confirm: '' });
  useEffect(() => { if (defaultAccount) setF((x) => ({ ...x, username: x.username || 'admin', password: x.password || '123' })); }, [defaultAccount]);
  useEffect(() => { const t = setInterval(() => void refresh(), 20_000); return () => clearInterval(t); }, [refresh]);   // a reset approved by Digital Target shows up here
  const go = async (channel: 'auth:setup' | 'auth:login' | 'auth:loginPin', body: unknown) => { setErr(''); setBusy(true); try { const sn = await call<Session>(channel, body); try { localStorage.setItem('dt-last-user', sn.username); } catch { /* private mode */ } signIn(sn); } catch (x) { setErr((x as Error).message); setPin(''); } finally { setBusy(false); } };
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (needsSetup && f.password !== f.confirm) return setErr('Passwords do not match'); void go(needsSetup ? 'auth:setup' : 'auth:login', f); };
  const press = (d: string) => { if (busy) return; const n = (pin + d).slice(0, 4); setPin(n); setErr(''); if (n.length === 4 && pu) void go('auth:loginPin', { username: pu.u, pin: n }); };
  const kb = useRef<HTMLInputElement>(null);
  const [dev, setDev] = useState(''); const [sent, setSent] = useState(false); const [chk, setChk] = useState('');
  useEffect(() => { void call<{ deviceId: string }>('cloud:status').then((r) => setDev(r.deviceId.toUpperCase())).catch(() => undefined); }, []);
  useEffect(() => window.erp?.onChanged?.(() => void refresh()), [refresh]);   // approval from Digital Target arrives instantly when the internet is on
  useEffect(() => { if (mode === 'request' && resetAvailable) { setMode('reset'); setErr(''); setRs({ username: owners[0] ?? '', password: '', confirm: '' }); } }, [mode, resetAvailable, owners]);
  const sendRequest = async () => { setErr(''); setBusy(true); try { await call('support:send', { text: `PASSWORD / PIN RESET REQUEST. Please approve a reset for this computer (code ${dev}).` }); setSent(true); } catch (x) { setErr((x as Error).message || 'Could not send. Check the internet and try again.'); } finally { setBusy(false); } };
  const checkNow = async () => { setChk('Checking…'); try { await call('license:refresh'); await refresh(); setChk('Not approved yet. Digital Target has your request. This screen updates by itself.'); } catch { setChk('Cannot reach Digital Target. Check the internet connection.'); } };
  useEffect(() => { if (mode === 'pin') kb.current?.focus(); }, [mode]);
  const doReset = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); if (rs.password !== rs.confirm) return setErr('Passwords do not match'); setBusy(true);
    try { await call('auth:resetWithApproval', { username: rs.username || owners[0], password: rs.password }); forgetPin(); setOk('Your new password is saved. Sign in with it now.'); const nm = rs.username || owners[0]; void loadUsers(); setSel({ username: nm, fullName: nm, role: 'Owner', hasPin: false }); setF({ ...f, username: nm, password: '' }); setMode('password'); void refresh(); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const br = useBrand(); const own = br.company;
  const brand = own ? (br.logo ? <img src={br.logo} alt="" className="h-12 max-w-[170px] object-contain" /> : <GeoMark size={38} color="var(--primary)" />) : theme.logoUrl ? <img src={theme.logoUrl} alt="" className="h-10 object-contain" /> : <GeoMark size={38} />;
  return (
    <div className="h-full grid place-items-center" style={{ background: `linear-gradient(135deg, ${theme.sidebar}, ${theme.primary})` }}>
      <div className="card w-[430px] p-8 pop" style={{ animationDelay: '0s' }}>
        <div className="flex flex-col items-center text-center mb-5">
          <div className={own ? 'min-h-16 min-w-16 px-3 py-2 rounded-2xl grid place-items-center mb-3 shadow-lg bg-white border border-line' : 'h-16 w-16 rounded-2xl grid place-items-center mb-3 shadow-lg'} style={own ? undefined : { background: 'var(--primary)' }}>{brand}</div>
          <h1 className="text-xl font-extrabold">{(own ? br.name : '') || theme.loginTitle || theme.appName}</h1>
          {own && <p className="text-xs text-muted mt-0.5">{theme.appName} · Powered by Digital Target</p>}
          <p className="text-sm text-muted mt-2">{needsSetup ? 'Welcome. Create the Owner account to begin.' : mode === 'pick' ? 'Choose your name to sign in' : mode === 'pin' ? `Welcome back${pu ? ', ' + pu.n : ''}. Enter your PIN.` : mode === 'reset' ? 'Choose a new password' : mode === 'request' ? 'Forgot your password or PIN?' : theme.loginSubtitle || 'Sign in to continue'}</p></div>

        {mode === 'pick' && !needsSetup && <div>
          {users === null ? <div className="text-center text-sm text-muted py-6">Loading…</div> : users.length === 0 ? <div className="text-center text-sm text-muted py-6">No users found.</div> :
            <div className="grid grid-cols-2 gap-3 max-h-[300px] overflow-y-auto pr-1">{users.map((u) => <button key={u.username} type="button" onClick={() => choose(u)} className="flex items-center gap-3 text-left rounded-xl border border-line px-3 py-3 hover:border-[var(--primary)] hover:bg-soft transition">
              <span className="h-10 w-10 shrink-0 rounded-full grid place-items-center text-white font-bold" style={{ background: 'var(--primary)' }}>{(u.fullName || u.username).trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>
              <span className="min-w-0"><span className="block font-semibold truncate">{u.fullName || u.username}</span><span className="block text-xs text-muted truncate">{u.role}{u.hasPin ? ' · PIN' : ''}</span></span></button>)}</div>}
          <button type="button" className="block mx-auto mt-4 text-sm font-semibold text-primary" onClick={() => { setErr(''); if (resetAvailable) { setMode('reset'); setRs({ username: owners[0] ?? '', password: '', confirm: '' }); } else setMode('request'); }}><KeyRound size={14} className="inline mr-1" />Forgot password / PIN?</button></div>}

        {mode === 'pin' && !needsSetup && <div>
          {sel && <div className="flex items-center justify-center gap-2 mb-4 text-sm"><b>{sel.fullName || sel.username}</b><button type="button" className="text-primary font-semibold" onClick={() => { setSel(null); setMode('pick'); setErr(''); setPin(''); }}>Not you?</button></div>}
          <input ref={kb} inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 4); setPin(d); if (d.length === 4 && pu) void go('auth:loginPin', { username: pu.u, pin: d }); }} className="absolute opacity-0 pointer-events-none" aria-label="PIN" />
          <div className="flex justify-center gap-3 mb-5" onClick={() => kb.current?.focus()}>{[0, 1, 2, 3].map((i) => <span key={i} className="h-4 w-4 rounded-full border-2" style={{ borderColor: 'var(--primary)', background: i < pin.length ? 'var(--primary)' : 'transparent' }} />)}</div>
          <div className="grid grid-cols-3 gap-2.5 max-w-[260px] mx-auto">{['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button key={d} type="button" onClick={() => press(d)} className="btn justify-center !py-3 !text-lg">{d}</button>)}
            <span /><button type="button" onClick={() => press('0')} className="btn justify-center !py-3 !text-lg">0</button><button type="button" aria-label="Delete" onClick={() => setPin(pin.slice(0, -1))} className="btn justify-center !py-3"><Delete size={18} /></button></div>
          {err && <div role="alert" className="mt-4 text-sm font-medium text-red-600 bg-red-50 rounded-lg px-3 py-2 text-center">{err}</div>}
          <button type="button" className="block mx-auto mt-5 text-sm font-semibold text-primary" onClick={() => { setMode('password'); setErr(''); setPin(''); }}>Use username &amp; password instead</button>
          <button type="button" className="block mx-auto mt-3 text-sm font-semibold text-primary" onClick={() => { setErr(''); setPin(''); if (resetAvailable) { setMode('reset'); setRs({ username: owners[0] ?? '', password: '', confirm: '' }); } else setMode('request'); }}><KeyRound size={14} className="inline mr-1" />Forgot PIN?</button></div>}

        {(mode === 'password' || needsSetup) && <form onSubmit={submit} className="space-y-3">
          {defaultAccount && !needsSetup && <div className="rounded-lg bg-primary/10 p-3 text-sm flex gap-2"><ShieldCheck size={18} className="shrink-0 mt-0.5 text-primary" /><div><b>First time on this computer?</b> Sign in with <b>admin</b> / <b>123</b>. You will then choose your own username and password.</div></div>}
          {ok && <div className="rounded-lg bg-emerald-50 text-emerald-700 text-sm font-medium px-3 py-2">{ok}</div>}
          {needsSetup && <Field label="Full name"><Inp autoFocus value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>}
          {sel && !needsSetup ? <div className="flex items-center justify-between rounded-xl border border-line px-3 py-2.5"><span className="flex items-center gap-3"><span className="h-9 w-9 rounded-full grid place-items-center text-white font-bold text-sm" style={{ background: 'var(--primary)' }}>{(sel.fullName || sel.username).trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span><span><span className="block font-semibold leading-tight">{sel.fullName || sel.username}</span><span className="block text-xs text-muted">{sel.role}</span></span></span><button type="button" className="text-sm font-semibold text-primary" onClick={() => { setSel(null); setMode('pick'); setErr(''); }}>Change user</button></div> :
          <Field label="Username" hint={needsSetup ? 'No spaces. Example: admin or admin123' : undefined}><Inp autoFocus={!needsSetup} autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>}
          <Field label="Password" hint={needsSetup ? 'At least 8 characters.' : undefined}><Inp type="password" autoFocus={!!sel && !needsSetup} autoComplete={needsSetup ? 'new-password' : 'current-password'} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          {needsSetup && <Field label="Confirm password"><Inp type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>}
          {err && <div role="alert" className="text-sm font-medium text-red-600 bg-red-50 rounded-lg px-3 py-2">{err}</div>}
          <Btn kind="primary" type="submit" disabled={busy} className="w-full justify-center py-2.5">{needsSetup ? 'Create owner account' : 'Sign in'}</Btn>
          {!needsSetup && <div className="flex justify-between text-sm font-semibold text-primary pt-1">{pu ? <button type="button" onClick={() => { setMode('pin'); setErr(''); }}><LockKeyhole size={14} className="inline mr-1" />Use PIN</button> : <span />}
            <button type="button" onClick={() => { setErr(''); if (resetAvailable) { setMode('reset'); setRs({ username: owners[0] ?? '', password: '', confirm: '' }); } else setMode('request'); }}><KeyRound size={14} className="inline mr-1" />Forgot password / PIN?</button></div>}
        </form>}

        {mode === 'request' && !needsSetup && <div className="space-y-3">
          <ol className="text-sm space-y-2 list-decimal pl-5"><li>Press <b>Send request</b>. Digital Target gets your request and this computer’s code.</li><li>They approve it from the Super Admin panel (a quick phone call can speed this up).</li><li>This screen then asks for a new password by itself. The old PIN is removed.</li></ol>
          <div className="rounded-lg bg-slate-50 border border-line px-3 py-2 text-sm">This computer’s code: <b className="font-mono tracking-wider">{dev || '…'}</b></div>
          {sent && <div className="rounded-lg bg-emerald-50 text-emerald-800 text-sm px-3 py-2">Request sent. Waiting for approval…</div>}
          {err && <div role="alert" className="text-sm font-medium text-red-600 bg-red-50 rounded-lg px-3 py-2">{err}</div>}
          <Btn kind="primary" disabled={busy || sent} onClick={() => void sendRequest()} className="w-full justify-center py-2.5">{sent ? 'Request sent' : 'Send request to Digital Target'}</Btn>
          <Btn onClick={() => void checkNow()} className="w-full justify-center py-2.5">Check approval now</Btn>
          {chk && <div className="text-xs text-muted text-center">{chk}</div>}
          <button type="button" className="block mx-auto text-sm font-semibold text-primary" onClick={() => { setMode(sel ? (pu ? 'pin' : 'password') : 'pick'); setErr(''); }}>Back to sign in</button></div>}

        {mode === 'reset' && !needsSetup && <form onSubmit={doReset} className="space-y-3">
          <div className="rounded-lg bg-emerald-50 text-emerald-800 text-sm px-3 py-2">Digital Target has approved a password reset for this computer.</div>
          <Field label="Account"><select className="inp" value={rs.username || owners[0] || ''} onChange={(e) => setRs({ ...rs, username: e.target.value })}>{owners.map((o) => <option key={o}>{o}</option>)}</select></Field>
          <Field label="New password" hint="At least 6 characters."><Inp type="password" autoFocus autoComplete="new-password" value={rs.password} onChange={(e) => setRs({ ...rs, password: e.target.value })} /></Field>
          <Field label="Confirm new password"><Inp type="password" autoComplete="new-password" value={rs.confirm} onChange={(e) => setRs({ ...rs, confirm: e.target.value })} /></Field>
          {err && <div role="alert" className="text-sm font-medium text-red-600 bg-red-50 rounded-lg px-3 py-2">{err}</div>}
          <Btn kind="primary" type="submit" disabled={busy || rs.password.length < 6} className="w-full justify-center py-2.5">Save new password</Btn>
          <button type="button" className="block mx-auto text-sm font-semibold text-primary" onClick={() => { setMode(sel ? 'password' : 'pick'); setErr(''); }}>Back to sign in</button></form>}
        <p className="text-center text-xs text-muted mt-6">{theme.footerText}</p>
      </div>
    </div>
  );
}
