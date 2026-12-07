import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { generateKeyPairSync, sign as edSign } from 'node:crypto';
import { openDb, migrate } from '../electron/db/database';
import { dispatch } from '../electron/ipc/registry';
import * as LIC from '../electron/services/license';
import * as auth from '../electron/services/auth';

const mk = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-')); const db = openDb(path.join(dir, 'erp.db')); migrate(db, path.join(__dirname, '../electron/db/migrations')); return db; };
const envOf = (db: any, license?: any) => { let sess: any = null; const env: any = { db, get session() { return sess; }, setSession: (s: any) => { sess = s; }, license }; return env; };
const call = async (env: any, ch: string, p?: any) => (await dispatch(env, ch, p)) as any;

describe('default login, own login, PIN', () => {
  it('a new installation has admin / 123 and must choose its own login before anything else', async () => {
    const db = mk(); auth.ensureDefaultOwner(db); const env = envOf(db);
    expect((await call(env, 'auth:status')).data).toMatchObject({ defaultAccount: true, needsSetup: false });
    expect((await call(env, 'auth:login', { username: 'admin', password: 'wrong' })).ok).toBe(false);
    const s = await call(env, 'auth:login', { username: 'admin', password: '123' }); expect(s.ok).toBe(true); expect(s.data.mustChange).toBe(true);
    const blocked = await call(env, 'customers:list'); expect(blocked.ok).toBe(false); expect(blocked.error).toMatch(/own username/i);
    expect((await call(env, 'auth:completeSetup', { fullName: 'Ali', username: 'ali', password: '123' })).ok).toBe(false);          // too short / default
    expect((await call(env, 'auth:completeSetup', { fullName: 'Ali', username: 'a b', password: 'secret1' })).ok).toBe(false);       // space in username
    expect((await call(env, 'auth:completeSetup', { fullName: 'Ali', username: 'ali', password: 'secret1', pin: '12' })).ok).toBe(false);
    const done = await call(env, 'auth:completeSetup', { fullName: 'Ali', username: 'ali', password: 'secret1', pin: '4821' }); expect(done.ok).toBe(true); expect(done.data).toMatchObject({ username: 'ali', mustChange: false, hasPin: true });
    expect((await call(env, 'auth:status')).data.defaultAccount).toBe(false);
    await call(env, 'auth:logout'); expect((await call(env, 'auth:login', { username: 'admin', password: '123' })).ok).toBe(false);   // default login is gone
    expect((await call(env, 'auth:login', { username: 'ali', password: 'secret1' })).ok).toBe(true);
  });
  it('PIN sign-in works, wrong PINs lock after 5 tries, and a PIN can be changed or removed', async () => {
    const db = mk(); auth.ensureDefaultOwner(db); const env = envOf(db);
    await call(env, 'auth:login', { username: 'admin', password: '123' }); await call(env, 'auth:completeSetup', { fullName: 'Sara', username: 'sara', password: 'secret1' });
    expect((await call(env, 'auth:setPin', { password: 'nope', pin: '1111' })).ok).toBe(false);
    expect((await call(env, 'auth:setPin', { password: 'secret1', pin: '1234' })).ok).toBe(true);
    await call(env, 'auth:logout');
    expect((await call(env, 'auth:loginPin', { username: 'sara', pin: '1234' })).data.username).toBe('sara');
    await call(env, 'auth:logout');
    for (let i = 0; i < 5; i++) expect((await call(env, 'auth:loginPin', { username: 'sara', pin: '0000' })).ok).toBe(false);
    expect((await call(env, 'auth:loginPin', { username: 'sara', pin: '1234' })).error).toMatch(/Too many/);   // locked even for the right PIN
    const t = Date.now() + 31_000; expect(auth.loginPin(db, 'sara', '1234', t).username).toBe('sara');
    await call(env, 'auth:login', { username: 'sara', password: 'secret1' }); await call(env, 'auth:setPin', { password: 'secret1' }); expect((auth.sessionFor(db, 1)).hasPin).toBe(false);
    await call(env, 'auth:logout'); expect((await call(env, 'auth:loginPin', { username: 'sara', pin: '1234' })).ok).toBe(false);
  });
});

describe('Super Admin approved password reset', () => {
  const kp = generateKeyPairSync('ed25519'); const pub = kp.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const cfg: LIC.CloudConfig = { supabaseUrl: 'https://x.supabase.co', productId: 'led-erp', licensePublicKey: pub, syncMinutes: 5 };
  const signed = (p: object) => { const payload = Buffer.from(JSON.stringify(p)).toString('base64url'); return { payload, signature: edSign(null, Buffer.from(payload), kp.privateKey).toString('base64url') }; };
  it('forgot-password only works after a signed reset arrives, once, and only for Owner accounts', async () => {
    const db = mk(); auth.ensureDefaultOwner(db); const id = LIC.deviceId(db), now = Date.now();
    const lic = { resetPending: () => LIC.resetPending(db, cfg), consumeReset: () => LIC.consumeReset(db, cfg), info: () => LIC.evaluate(db, cfg), activate: async () => LIC.evaluate(db, cfg), refresh: async () => undefined };
    const env = envOf(db, lic);
    const reply = (extra: object) => ({ code: 'OK', message: '', serverTime: now, license: signed({ licenseKeyRef: 'abcd', companyId: 'c1', productId: 'led-erp', deviceId: id, plan: 'annual', status: 'active', expiresAt: now + 9e9, modules: ['dashboard'], themeVersion: 0, issuedAt: now, validUntil: now + 9e9, ...extra }) });
    expect(LIC.resetPending(db, cfg)).toBe(0);
    LIC.applyResponse(db, { cfg, vault: { encrypt: (s) => s, decrypt: (s) => s }, post: async () => ({}) as any, appVersion: '1', computerName: 'pc', windowsVersion: 'w' }, reply({}) as any);
    expect((await call(env, 'auth:resetWithApproval', { username: 'admin', password: 'newpass1' })).error).toMatch(/approved/i);
    const env2 = { cfg, vault: { encrypt: (s: string) => s, decrypt: (s: string) => s }, post: async () => ({}) as any, appVersion: '1', computerName: 'pc', windowsVersion: 'w' };
    LIC.applyResponse(db, env2, reply({ resetAt: now }) as any);
    expect((await call(env, 'auth:status')).data).toMatchObject({ resetAvailable: true, owners: ['admin'] });
    expect((await call(env, 'auth:resetWithApproval', { username: 'admin', password: '12' })).ok).toBe(false);          // too short
    expect((await call(env, 'auth:resetWithApproval', { username: 'ghost', password: 'newpass1' })).ok).toBe(false);
    expect((await call(env, 'auth:resetWithApproval', { username: 'admin', password: 'newpass1' })).ok).toBe(true);
    expect((await call(env, 'auth:login', { username: 'admin', password: 'newpass1' })).ok).toBe(true);
    expect((await call(env, 'auth:status')).data.resetAvailable).toBe(false);                                              // used up
    expect((await call(env, 'auth:resetWithApproval', { username: 'admin', password: 'again123' })).ok).toBe(false);
    LIC.applyResponse(db, env2, reply({ resetAt: now }) as any); expect(LIC.resetPending(db, cfg)).toBe(0);               // the same approval cannot be replayed
    LIC.applyResponse(db, env2, reply({ resetAt: now + 5000 }) as any); expect(LIC.resetPending(db, cfg)).toBe(now + 5000);  // a new approval works again
  });
});

describe('theme saved on this computer stays', () => {
  it('settings:get works before sign-in (so the saved theme loads at start-up) and a local save beats an older server theme', async () => {
    const db = mk(); const env = envOf(db);
    expect((await call(env, 'settings:get')).ok).toBe(true);
    LIC.applyResponse(db, { cfg: { supabaseUrl: '', productId: 'p', licensePublicKey: '', syncMinutes: 5 }, vault: { encrypt: (s) => s, decrypt: (s) => s }, post: async () => ({}) as any, appVersion: '1', computerName: 'pc', windowsVersion: 'w' },
      { code: 'OK', message: '', serverTime: 1, theme: { version: 3, config: { presetId: 'emerald-green', mode: 'light', primary: '#059669', secondary: '#10B981', background: '#F2F8F5', sidebar: '#064E3B', text: '#0B1F18', appName: 'Server theme', footerText: 'x', loginTitle: '', loginSubtitle: '', logoUrl: null, dashboardLayout: 'simple', brandName: 'S', brandTagline: '', headerSlogan: '' } } } as any);
    env.setSession({ userId: 1, username: 'o', fullName: 'o', role: 'Owner', permissions: ['settings.manage'] });
    const mine = { presetId: 'corporate-blue', mode: 'light', primary: '#1D4ED8', secondary: '#0EA5E9', background: '#F3F6FB', sidebar: '#0F2A5C', text: '#0F172A', appName: 'My own theme', footerText: 'Powered by Digital Target', loginTitle: '', loginSubtitle: '', logoUrl: null, dashboardLayout: 'vibrant-light', brandName: 'M', brandTagline: '', headerSlogan: '' };
    expect((await call(env, 'settings:saveTheme', mine)).ok).toBe(true);
    // the server later sends the SAME (old) theme version again: must not replace the local choice
    LIC.applyResponse(db, { cfg: { supabaseUrl: '', productId: 'p', licensePublicKey: '', syncMinutes: 5 }, vault: { encrypt: (s) => s, decrypt: (s) => s }, post: async () => ({}) as any, appVersion: '1', computerName: 'pc', windowsVersion: 'w' },
      { code: 'OK', message: '', serverTime: 2, theme: { version: 3, config: { ...mine, appName: 'Server theme' } } } as any);
    expect(JSON.parse((await call(env, 'settings:get')).data.themeJson).appName).toBe('My own theme');
  });

  it('failed sign-ins are written to the audit log, the lock survives a restart, and the PIN switches off after 10 wrong tries', async () => {
    const db = mk(); auth.ensureDefaultOwner(db); const env = envOf(db);
    await call(env, 'auth:login', { username: 'admin', password: '123' }); await call(env, 'auth:completeSetup', { fullName: 'Sara', username: 'sara', password: 'secret1', pin: '1234' }); await call(env, 'auth:logout');
    for (let i = 0; i < 5; i++) await call(env, 'auth:login', { username: 'sara', password: 'wrong' });
    expect((db.prepare("SELECT COUNT(*) c FROM audit_logs WHERE action='login.failed'").get() as { c: number }).c).toBe(5);
    const env2 = envOf(db);   // "restart": a brand-new session object on the same database file
    expect((await call(env2, 'auth:login', { username: 'sara', password: 'secret1' })).error).toMatch(/Too many/);
    const t = Date.now(); for (let i = 0; i < 5; i++) { try { auth.login(db, 'sara', 'wrong', t + 31_000 * (i + 1) * 40); } catch { /* expected */ } }
    expect(() => auth.login(db, 'sara', 'secret1', t + 31_000 * 6 * 40)).not.toThrow();   // right password after the wait works and clears the counters
    for (let i = 0; i < 10; i++) { try { auth.loginPin(db, 'sara', '0000', t + 1e9 * (i + 1)); } catch { /* expected */ } }
    expect(() => auth.loginPin(db, 'sara', '1234', t + 1e11)).toThrow(/switched off/);
    auth.login(db, 'sara', 'secret1');
    expect(auth.loginPin(db, 'sara', '1234').username).toBe('sara');
  });
});

describe('every layout shows the same menu', () => {
  it('Simple layout has exactly the entries of the Vibrant layout', async () => {
    const n = await import('../src/components/nav');
    expect(JSON.stringify(n.NAV_SIMPLE)).toBe(JSON.stringify(n.NAV_VIBRANT));
  });
});
