import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { generateKeyPairSync, sign } from 'node:crypto';
import { openDb, migrate } from '../electron/db/database';
import { SYSTEM } from '../electron/services/core';
import { DEFAULT_THEME } from '@dt/contracts';
import * as L from '../electron/services/license';
import { dispatch } from '../electron/ipc/registry';

const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 5);
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const other = generateKeyPairSync('ed25519').privateKey;
const cfg: L.CloudConfig = { supabaseUrl: 'https://x.supabase.co', productId: 'led-erp', licensePublicKey: pem, syncMinutes: 5 };
const mk = () => { const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations')); return db; };
const signed = (payload: object, key = privateKey) => { const p = Buffer.from(JSON.stringify(payload)).toString('base64url'); return { payload: p, signature: sign(null, Buffer.from(p), key).toString('base64url') }; };
const payload = (db: ReturnType<typeof mk>, over: Record<string, unknown> = {}) => ({ licenseKeyRef: 'x', companyId: 'c1', productId: 'led-erp', deviceId: L.deviceId(db), plan: 'annual', status: 'active', expiresAt: NOW + 30 * DAY, modules: ['dashboard', 'settings', 'backup', 'sales'], themeVersion: 1, issuedAt: NOW, validUntil: NOW + 14 * DAY, ...over });
const vault: L.Vault = { encrypt: (s) => Buffer.from(s).toString('base64'), decrypt: (s) => Buffer.from(s, 'base64').toString() };
const resp = (db: ReturnType<typeof mk>, over: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({ code: 'OK', message: 'ok', license: signed(payload(db, over)), serverTime: NOW, ...extra }) as never;
const env = (db: ReturnType<typeof mk>, post: L.Post): L.SyncEnv => ({ cfg, vault, post, appVersion: '1', computerName: 'PC', windowsVersion: 'Win', now: () => NOW });

describe('licence evaluation', () => {
  it('standalone builds (no public key) enforce nothing', () => {
    const db = mk(); expect(L.evaluate(db, { ...cfg, licensePublicKey: '' }, NOW)).toMatchObject({ enforced: false, state: 'disabled', modules: null });
  });
  it('is unlicensed until a licence is cached', () => { expect(L.evaluate(mk(), cfg, NOW).state).toBe('unlicensed'); });
  it('accepts a genuine signed licence and reports days left', async () => {
    const db = mk(); await L.activate(db, env(db, async () => resp(db)), 'LED-AAAA-BBBB-CCCC-DDDD', SYSTEM);
    expect(L.evaluate(db, cfg, NOW)).toMatchObject({ state: 'active', daysLeft: 30, plan: 'annual' });
  });
  it('rejects a response signed with a different key', async () => {
    const db = mk(); const bad = { code: 'OK', message: 'ok', license: signed(payload(db), other), serverTime: NOW } as never;
    await expect(L.activate(db, env(db, async () => bad), 'LED-AAAA-BBBB-CCCC-DDDD', SYSTEM)).rejects.toThrow();
    expect(L.evaluate(db, cfg, NOW).state).toBe('unlicensed');
  });
  it('rejects a licence copied from another computer', () => {
    const db = mk(); db.exec(`INSERT INTO app_meta(key,value) VALUES ('license_signed','${JSON.stringify(signed(payload(db, { deviceId: 'some-other-pc' }))).replace(/'/g, "''")}')`);
    expect(L.evaluate(db, cfg, NOW).state).toBe('unlicensed');
  });
  it('detects expiry, suspension, revocation and offline grace overrun', async () => {
    const db = mk(), e = env(db, async () => resp(db)); await L.activate(db, e, 'LED-AAAA-BBBB-CCCC-DDDD', SYSTEM);
    expect(L.evaluate(db, cfg, NOW + 31 * DAY).state).toBe('expired');
    expect(L.evaluate(db, cfg, NOW + 15 * DAY).state).toBe('offline-expired');
    L.applyResponse(db, e, resp(db, { status: 'suspended' })); expect(L.evaluate(db, cfg, NOW).state).toBe('suspended');
    L.applyResponse(db, e, resp(db, { status: 'revoked' })); expect(L.evaluate(db, cfg, NOW).state).toBe('revoked');
  });
  it('lifetime licences never expire by date', async () => {
    const db = mk(); await L.activate(db, env(db, async () => resp(db, { plan: 'lifetime', expiresAt: null, validUntil: NOW + 14 * DAY })), 'LED-AAAA-BBBB-CCCC-DDDD', SYSTEM);
    expect(L.evaluate(db, cfg, NOW + 10 * DAY)).toMatchObject({ state: 'active', daysLeft: null });
  });
  it('detects the clock being set back', async () => {
    const db = mk(); await L.activate(db, env(db, async () => resp(db)), 'LED-AAAA-BBBB-CCCC-DDDD', SYSTEM);
    expect(L.evaluate(db, cfg, NOW - 5 * DAY).state).toBe('clock');
  });
  it('wrong key and blocked device are reported without caching a licence', async () => {
    const db = mk();
    await expect(L.activate(db, env(db, async () => ({ code: 'INVALID_KEY', message: 'bad key', serverTime: NOW }) as never), 'LED-AAAA-BBBB-CCCC-DDDD', SYSTEM)).rejects.toThrow('bad key');
    const db2 = mk(); await L.activate(db2, env(db2, async () => ({ code: 'DEVICE_BLOCKED', message: 'blocked', serverTime: NOW }) as never), 'LED-AAAA-BBBB-CCCC-DDDD', SYSTEM);
    expect(L.evaluate(db2, cfg, NOW).state).toBe('blocked');
  });
  it('offline server error keeps the cached licence working', async () => {
    const db = mk(); await L.activate(db, env(db, async () => resp(db)), 'LED-AAAA-BBBB-CCCC-DDDD', SYSTEM);
    const r = await L.refresh(db, env(db, async () => { throw new Error('offline'); }));
    expect(r.ok).toBe(false); expect(L.evaluate(db, cfg, NOW)).toMatchObject({ state: 'active', offline: true });
  });
  it('stores the key encrypted, never in plain text', async () => {
    const db = mk(); await L.activate(db, env(db, async () => resp(db)), 'LED-AAAA-BBBB-CCCC-DDDD', SYSTEM);
    const row = db.prepare("SELECT value FROM app_meta WHERE key='license_key'").get() as { value: string };
    expect(row.value).not.toContain('LED-AAAA'); expect(vault.decrypt(row.value)).toBe('LED-AAAA-BBBB-CCCC-DDDD');
  });
  it('applies a newer cloud theme once, ignores older', async () => {
    const db = mk(), e = env(db, async () => resp(db)); await L.activate(db, e, 'LED-AAAA-BBBB-CCCC-DDDD', SYSTEM);
    const cfgT = { ...DEFAULT_THEME, primary: '#112233', appName: 'Acme' };
    const r1 = L.applyResponse(db, e, resp(db, {}, { theme: { version: 3, config: cfgT } })); expect(r1.themeChanged).toBe(true);
    const r2 = L.applyResponse(db, e, resp(db, {}, { theme: { version: 2, config: cfgT } })); expect(r2.themeChanged).toBe(false);
    expect(L.evaluate(db, cfg, NOW).themeVersion).toBe(3);
  });
});

describe('module gate', () => {
  const active = (modules: string[]) => ({ enforced: true, state: 'active', message: '', modules, deviceId: 'd', themeVersion: 0, offline: false }) as L.LicenseInfo;
  it('blocks channels of modules that are not enabled but keeps core channels', () => {
    const i = active(['dashboard', 'settings', 'backup', 'sales']);
    expect(L.gate(i, 'sales:save')).toBeNull(); expect(L.gate(i, 'purchases:save')).toMatch(/not included/); expect(L.gate(i, 'backup:create')).toBeNull(); expect(L.gate(i, 'dashboard:summary')).toBeNull();
  });
  it('blocks everything except sign-in, backup and licence when not active', () => {
    const i = { ...active([]), state: 'expired', message: 'Your licence has expired.' } as L.LicenseInfo;
    expect(L.gate(i, 'sales:save')).toMatch(/expired/); expect(L.gate(i, 'backup:create')).toBeNull(); expect(L.gate(i, 'auth:login')).toBeNull(); expect(L.gate(i, 'license:activate')).toBeNull();
  });
  it('is inert for standalone builds', () => { expect(L.gate({ ...active([]), enforced: false } as L.LicenseInfo, 'sales:save')).toBeNull(); });
  it('is enforced by the IPC dispatcher itself, not only the UI', async () => {
    const db = mk(); const info = { ...active([]), state: 'suspended', message: 'This licence is suspended.' } as L.LicenseInfo;
    const env2 = { db, session: { userId: 1, username: 'a', fullName: 'A', role: 'Owner', permissions: ['*'] }, setSession() {}, license: { info: () => info } } as never;
    expect(await dispatch(env2, 'sales:list', {})).toMatchObject({ ok: false, error: 'This licence is suspended.' });
  });
});
