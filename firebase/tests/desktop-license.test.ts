import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { DEFAULT_THEME } from '@dt/contracts';
import { makeSigner, type Actor, type Deps } from '../../functions/src/core/shared';
import * as F from '../../functions/src/core/licensing';
import { openDb, migrate } from '../../desktop/electron/db/database';
import { SYSTEM } from '../../desktop/electron/services/core';
import * as D from '../../desktop/electron/services/license';

/** The real Windows licence service talking to the real server-side functions (Firestore emulator), no mocks in between. */
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
let clock = 1_800_000_000_000; let d: Deps;
const admin: Actor = { uid: 'ad1', role: 'admin' };
const cfg: D.CloudConfig = { projectId: 'demo', region: 'asia-south1', productId: 'led-erp', syncMinutes: 5, licensePublicKey: publicKey.export({ type: 'spki', format: 'pem' }).toString() };
const vault: D.Vault = { encrypt: (s) => Buffer.from(s).toString('base64'), decrypt: (s) => Buffer.from(s, 'base64').toString() };
const pc = (name: string) => { const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../../desktop/electron/db/migrations')); return { db, env: { cfg, vault, appVersion: '1.0.0', computerName: name, windowsVersion: 'Windows 11', now: () => clock, post: async (_fn: string, data: unknown) => F.verifyLicense(d, data) } as D.SyncEnv }; };

beforeAll(() => { process.env.GCLOUD_PROJECT = 'demo-dt-rules'; if (!getApps().length) initializeApp({ projectId: 'demo-dt-rules' }); d = { db: getFirestore(), auth: getAuth(), sign: makeSigner(privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()), now: () => clock }; });
beforeEach(async () => {
  for (const c of ['companies', 'licenses', 'devices', 'themes', 'moduleConfigurations', 'softwareProducts', 'activityLogs', 'licenseAttempts']) { const s = await d.db.collection(c).get(); await Promise.all(s.docs.map((x) => x.ref.delete())); }
  await d.db.doc('companies/c1').set({ companyId: 'c1', name: 'Acme LED', archived: false });
  await d.db.doc('moduleConfigurations/c1').set({ companyId: 'c1', enabled: ['sales', 'reports'], version: 1 });
  await d.db.doc('themes/c1').set({ companyId: 'c1', version: 4, config: { ...DEFAULT_THEME, appName: 'Acme ERP', primary: '#0F766E' } });
});
const newLicense = (over: object = {}) => F.generateLicense(d, admin, { companyId: 'c1', productId: 'led-erp', plan: 'annual', maxDevices: 1, ...over });

describe('desktop <-> cloud licensing', () => {
  it('activates with a real key, receives enabled modules and the company theme', async () => {
    const { licenseKey } = await newLicense(); const a = pc('PC-A');
    const info = await D.activate(a.db, a.env, licenseKey, SYSTEM);
    expect(info).toMatchObject({ state: 'active', plan: 'annual', themeVersion: 4 });
    expect(info.modules).toEqual(expect.arrayContaining(['sales', 'reports', 'dashboard', 'settings', 'backup'])); expect(info.modules).not.toContain('purchases');
    expect(D.gate(info, 'purchases:save')).toMatch(/not included/); expect(D.gate(info, 'sales:save')).toBeNull();
    expect(JSON.parse((a.db.prepare("SELECT theme_json AS t FROM company_settings WHERE id=1").get() as { t: string }).t).appName).toBe('Acme ERP');
  });
  it('a wrong key never activates', async () => { const a = pc('PC-A'); await expect(D.activate(a.db, a.env, 'LED-AAAA-BBBB-CCCC-DDDD', SYSTEM)).rejects.toThrow(); expect(D.evaluate(a.db, cfg, clock).state).toBe('unlicensed'); });
  it('suspending in the panel stops the app at the next refresh; reactivating restores it', async () => {
    const { licenseId, licenseKey } = await newLicense(); const a = pc('PC-A'); await D.activate(a.db, a.env, licenseKey, SYSTEM);
    await F.setLicenseStatus(d, admin, { licenseId, reason: 'unpaid' }, 'suspended'); await D.refresh(a.db, a.env);
    expect(D.evaluate(a.db, cfg, clock).state).toBe('suspended');
    await F.setLicenseStatus(d, admin, { licenseId }, 'active'); await D.refresh(a.db, a.env);
    expect(D.evaluate(a.db, cfg, clock).state).toBe('active');
  });
  it('a module change and a new theme version are picked up by the running app', async () => {
    const { licenseKey } = await newLicense(); const a = pc('PC-A'); await D.activate(a.db, a.env, licenseKey, SYSTEM);
    await d.db.doc('moduleConfigurations/c1').set({ companyId: 'c1', enabled: ['purchases'], version: 2 });
    await d.db.doc('themes/c1').set({ companyId: 'c1', version: 5, config: { ...DEFAULT_THEME, appName: 'Acme v2' } });
    const r = await D.refresh(a.db, a.env); expect(r).toMatchObject({ ok: true, themeChanged: true });
    const i = D.evaluate(a.db, cfg, clock); expect(i.modules).toContain('purchases'); expect(i.modules).not.toContain('sales'); expect(i.themeVersion).toBe(5);
  });
  it('enforces the device limit, and a blocked device is locked out', async () => {
    const { licenseKey } = await newLicense({ maxDevices: 1 }); const a = pc('PC-A'), b = pc('PC-B');
    await D.activate(a.db, a.env, licenseKey, SYSTEM);
    await D.activate(b.db, b.env, licenseKey, SYSTEM); expect(D.evaluate(b.db, cfg, clock).state).not.toBe('active');   // second computer refused
    await F.setDeviceStatus(d, admin, { deviceId: D.deviceId(a.db), status: 'blocked', reason: 'stolen' }); await D.refresh(a.db, a.env);
    expect(D.evaluate(a.db, cfg, clock).state).toBe('blocked');
  });
  it('expiry on the server is honoured and renewal brings the app back', async () => {
    const { licenseId, licenseKey } = await newLicense({ plan: 'trial', days: 1 }); const a = pc('PC-A'); await D.activate(a.db, a.env, licenseKey, SYSTEM);
    clock += 2 * 86_400_000; await D.refresh(a.db, a.env); expect(D.evaluate(a.db, cfg, clock).state).toBe('expired');
    await F.renewLicense(d, admin, { licenseId, days: 30 }); await D.refresh(a.db, a.env); expect(D.evaluate(a.db, cfg, clock).state).toBe('active');
  });
});
