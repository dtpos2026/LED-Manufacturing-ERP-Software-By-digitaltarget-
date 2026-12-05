import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { generateKeyPairSync, verify as edVerify } from 'node:crypto';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { makeSigner, FnError, type Actor, type Deps } from '../../functions/src/core/shared';
import * as L from '../../functions/src/core/licensing';
import * as A from '../../functions/src/core/admin';
import * as B from '../../functions/src/core/billing';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const PRIV = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
let clock = 1_800_000_000_000;
let d: Deps;
const sa: Actor = { uid: 'sa1', role: 'superAdmin', email: 'sa@dt.com' }, admin: Actor = { uid: 'ad1', role: 'admin' }, support: Actor = { uid: 'su1', role: 'support' }, billing: Actor = { uid: 'bi1', role: 'billing' };
const DAY = 86_400_000;
const req = (key: string, deviceId = 'device-aaaa-0001', over: object = {}) => ({ licenseKey: key, deviceId, computerName: 'PC-1', windowsVersion: 'Windows 11', appVersion: '1.0.0', productId: 'led-erp', ...over });
const rejects = async (p: Promise<unknown>, code: string) => { try { await p; } catch (e) { expect((e as FnError).code ?? (e as Error).name).toBe(code); return; } throw new Error('expected rejection ' + code); };
const decode = (s: { payload: string }) => JSON.parse(Buffer.from(s.payload, 'base64url').toString());

beforeAll(() => {
  process.env.GCLOUD_PROJECT = 'demo-dt-rules';
  if (!getApps().length) initializeApp({ projectId: 'demo-dt-rules' });
  d = { db: getFirestore(), auth: getAuth(), sign: makeSigner(PRIV), now: () => clock };
});
beforeEach(async () => {
  for (const c of ['companies', 'licenses', 'devices', 'themes', 'moduleConfigurations', 'softwareProducts', 'activityLogs', 'billing', 'payments', 'admins', 'licenseAttempts', 'systemSettings']) { const s = await d.db.collection(c).get(); await Promise.all(s.docs.map((x) => x.ref.delete())); }
  await d.db.doc('companies/c1').set({ companyId: 'c1', name: 'VIBRANT LED', archived: false });
  await d.db.doc('softwareProducts/led-erp').set({ name: 'LED ERP', defaultModules: ['sales', 'purchases'] });
});
const lic = async (over: object = {}) => (await L.generateLicense(d, admin, { companyId: 'c1', productId: 'led-erp', plan: 'annual', maxDevices: 2, ...over }));

describe('licence lifecycle', () => {
  it('generates a key once, stores only its hash, and logs it', async () => {
    const { licenseId, licenseKey } = await lic();
    expect(licenseKey).toMatch(/^LED-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const doc = (await d.db.doc(`licenses/${licenseId}`).get()).data()!;
    expect(JSON.stringify(doc)).not.toContain(licenseKey); expect(doc.keyHash).toHaveLength(64); expect(doc.expiresAt).toBe(clock + 365 * DAY);
    expect((await d.db.collection('activityLogs').get()).docs.map((x) => x.data().action)).toContain('license.generate');
  });
  it('enforces roles: support cannot generate, billing can renew but not suspend', async () => {
    await rejects(L.generateLicense(d, support, { companyId: 'c1', productId: 'led-erp', plan: 'trial' }), 'permission-denied');
    await rejects(L.generateLicense(d, null, { companyId: 'c1', productId: 'led-erp', plan: 'trial' }), 'unauthenticated');
    const { licenseId } = await lic();
    await L.renewLicense(d, billing, { licenseId });
    await rejects(L.setLicenseStatus(d, billing, { licenseId, reason: 'x' }, 'suspended'), 'permission-denied');
  });
  it('renew extends from the later of now/expiry; lifetime has no expiry; revoked cannot be renewed', async () => {
    const { licenseId } = await lic({ plan: 'monthly' });
    const before = (await d.db.doc(`licenses/${licenseId}`).get()).data()!.expiresAt;
    expect((await L.renewLicense(d, admin, { licenseId })).expiresAt).toBe(before + 30 * DAY);
    expect((await L.renewLicense(d, admin, { licenseId, plan: 'lifetime' })).expiresAt).toBeNull();
    await L.setLicenseStatus(d, admin, { licenseId, reason: 'fraud' }, 'revoked');
    await rejects(L.renewLicense(d, admin, { licenseId }), 'failed-precondition');
    await rejects(L.setLicenseStatus(d, admin, { licenseId }, 'active'), 'failed-precondition');
  });
  it('suspend needs a reason and can be reactivated', async () => {
    const { licenseId } = await lic();
    await rejects(L.setLicenseStatus(d, admin, { licenseId }, 'suspended'), 'invalid-argument');
    await L.setLicenseStatus(d, admin, { licenseId, reason: 'unpaid' }, 'suspended');
    await L.setLicenseStatus(d, admin, { licenseId }, 'active');
    expect((await d.db.doc(`licenses/${licenseId}`).get()).data()!.status).toBe('active');
  });
});

describe('verifyLicense', () => {
  it('returns a payload signed with Ed25519 that verifies with the public key, plus modules, theme and a device token', async () => {
    await d.db.doc('themes/c1').set({ companyId: 'c1', version: 4, config: { presetId: 'vibrant-red', primary: '#D90F18' } });
    await d.db.doc('moduleConfigurations/c1').set({ companyId: 'c1', enabled: ['sales', 'reports'], version: 1 });
    const { licenseKey } = await lic(); const r = await L.verifyLicense(d, req(licenseKey.toLowerCase()));
    expect(r.code).toBe('OK');
    expect(edVerify(null, Buffer.from(r.license!.payload), publicKey, Buffer.from(r.license!.signature, 'base64url'))).toBe(true);
    const bad = Buffer.from(r.license!.signature, 'base64url'); bad[0] ^= 1; expect(edVerify(null, Buffer.from(r.license!.payload), publicKey, bad)).toBe(false);
    const p = decode(r.license!); expect(p).toMatchObject({ companyId: 'c1', deviceId: 'device-aaaa-0001', status: 'active', plan: 'annual', themeVersion: 4 });
    expect(p.modules).toEqual(expect.arrayContaining(['sales', 'reports', 'dashboard', 'settings', 'backup'])); expect(p.modules).not.toContain('production');
    expect(p.validUntil).toBe(clock + 14 * DAY); expect(r.theme?.version).toBe(4); expect(r.customToken).toBeTruthy();
    const dev = (await d.db.doc('devices/device-aaaa-0001').get()).data()!; expect(dev).toMatchObject({ status: 'active', computerName: 'PC-1', companyId: 'c1' });
  });
  it('falls back to product default modules when the company has no configuration', async () => {
    const { licenseKey } = await lic(); const p = decode((await L.verifyLicense(d, req(licenseKey))).license!);
    expect(p.modules.sort()).toEqual(['backup', 'dashboard', 'purchases', 'sales', 'settings']);
  });
  it('rejects unknown keys and wrong product without revealing anything, then rate-limits a device', async () => {
    const { licenseKey } = await lic();
    expect((await L.verifyLicense(d, req('LED-AAAA-BBBB-CCCC-DDDD'))).code).toBe('INVALID_KEY');
    expect((await L.verifyLicense(d, req(licenseKey, 'device-aaaa-0001', { productId: 'other' }))).code).toBe('INVALID_KEY');
    for (let i = 0; i < 8; i++) await L.verifyLicense(d, req('LED-AAAA-BBBB-CCCC-DDDD'));
    expect((await L.verifyLicense(d, req(licenseKey))).code).toBe('RATE_LIMITED');
    clock += 16 * 60_000; expect((await L.verifyLicense(d, req(licenseKey))).code).toBe('OK');
  });
  it('limits devices per licence and keeps a known device working', async () => {
    const { licenseKey } = await lic({ maxDevices: 2 });
    expect((await L.verifyLicense(d, req(licenseKey, 'device-aaaa-0001'))).code).toBe('OK');
    expect((await L.verifyLicense(d, req(licenseKey, 'device-aaaa-0002'))).code).toBe('OK');
    expect((await L.verifyLicense(d, req(licenseKey, 'device-aaaa-0003'))).code).toBe('DEVICE_LIMIT');
    expect((await L.verifyLicense(d, req(licenseKey, 'device-aaaa-0001'))).code).toBe('OK');
  });
  it('blocked devices are refused; removing a device frees a seat only after it is deleted from use', async () => {
    const { licenseKey } = await lic({ maxDevices: 1 });
    await L.verifyLicense(d, req(licenseKey));
    await L.setDeviceStatus(d, admin, { deviceId: 'device-aaaa-0001', status: 'blocked', reason: 'stolen laptop' });
    expect((await L.verifyLicense(d, req(licenseKey))).code).toBe('DEVICE_BLOCKED');
    await rejects(L.setDeviceStatus(d, support, { deviceId: 'device-aaaa-0001', status: 'active' }), 'permission-denied');
    await L.setDeviceStatus(d, admin, { deviceId: 'device-aaaa-0001', status: 'removed' });
    expect((await L.verifyLicense(d, req(licenseKey, 'device-aaaa-0002'))).code).toBe('OK');
  });
  it('suspended / revoked / expired licences return a SIGNED status so the app can cache it', async () => {
    const { licenseId, licenseKey } = await lic({ plan: 'monthly' });
    await L.setLicenseStatus(d, admin, { licenseId, reason: 'unpaid' }, 'suspended');
    let r = await L.verifyLicense(d, req(licenseKey)); expect(r.code).toBe('SUSPENDED'); expect(decode(r.license!).status).toBe('suspended'); expect(r.customToken).toBeUndefined();
    await L.setLicenseStatus(d, admin, { licenseId }, 'active'); expect((await L.verifyLicense(d, req(licenseKey))).code).toBe('OK');
    clock += 31 * DAY; r = await L.verifyLicense(d, req(licenseKey)); expect(r.code).toBe('EXPIRED'); expect(decode(r.license!).status).toBe('expired');
    await L.renewLicense(d, admin, { licenseId }); expect((await L.verifyLicense(d, req(licenseKey))).code).toBe('OK');
    await L.setLicenseStatus(d, admin, { licenseId, reason: 'chargeback' }, 'revoked'); expect((await L.verifyLicense(d, req(licenseKey))).code).toBe('REVOKED');
  });
  it('offline grace never outlives the licence expiry', async () => {
    const { licenseKey } = await lic({ plan: 'trial', days: 3 }); expect(decode((await L.verifyLicense(d, req(licenseKey))).license!).validUntil).toBe(clock + 3 * DAY);
  });
  it('a device bound to another company is refused', async () => {
    const { licenseKey } = await lic(); await d.db.doc('companies/c2').set({ companyId: 'c2', name: 'Other', archived: false }); const l2 = await lic({ companyId: 'c2' });
    await L.verifyLicense(d, req(licenseKey)); expect((await L.verifyLicense(d, req(l2.licenseKey))).code).toBe('DEVICE_BOUND');
  });
});

describe('admins & billing', () => {
  it('Super Admin sets roles through custom claims; others cannot; the last Super Admin is protected', async () => {
    const u = await d.auth.createUser({ email: 'support@dt.com', password: 'Passw0rd!x' }); const s = await d.auth.createUser({ email: 'sa@dt.com', password: 'Passw0rd!x' });
    await d.db.doc(`admins/${s.uid}`).set({ role: 'superAdmin' });
    const me: Actor = { uid: s.uid, role: 'superAdmin', email: 'sa@dt.com' };
    await A.setAdminRole(d, me, { email: 'support@dt.com', role: 'support' });
    expect((await d.auth.getUser(u.uid)).customClaims).toEqual({ role: 'support' }); expect((await d.db.doc(`admins/${u.uid}`).get()).data()!.role).toBe('support');
    await rejects(A.setAdminRole(d, admin, { email: 'support@dt.com', role: 'superAdmin' }), 'permission-denied');
    await rejects(A.setAdminRole(d, me, { email: 'sa@dt.com', role: 'admin' }), 'failed-precondition');
    await rejects(A.setAdminRole(d, me, { email: 'nobody@dt.com', role: 'admin' }), 'not-found');
    await A.setAdminRole(d, me, { email: 'support@dt.com', role: 'none' }); expect((await d.auth.getUser(u.uid)).customClaims).toEqual({});
  });
  it('invoices get sequential numbers, payments settle them, over-payment and void-with-payments are refused', async () => {
    const a = await B.createInvoice(d, billing, { companyId: 'c1', items: [{ description: 'Annual licence', qty: 1, rate: 120000 }], discount: 20000 }); const b = await B.createInvoice(d, sa, { companyId: 'c1', items: [{ description: 'Setup', qty: 2, rate: 5000 }] });
    expect([a.invoiceNo, b.invoiceNo]).toEqual(['INV-000001', 'INV-000002']);
    expect((await d.db.doc(`billing/${a.invoiceId}`).get()).data()!.total).toBe(100000);
    expect((await B.recordPayment(d, billing, { invoiceId: a.invoiceId, amount: 40000, method: 'bank' })).status).toBe('partial');
    await rejects(B.recordPayment(d, billing, { invoiceId: a.invoiceId, amount: 70000, method: 'cash' }), 'invalid-argument');
    expect((await B.recordPayment(d, billing, { invoiceId: a.invoiceId, amount: 60000, method: 'cash' })).status).toBe('paid');
    await rejects(B.voidInvoice(d, sa, { invoiceId: a.invoiceId, reason: 'mistake' }), 'failed-precondition');
    await B.voidInvoice(d, sa, { invoiceId: b.invoiceId, reason: 'duplicate entry' }); await rejects(B.recordPayment(d, billing, { invoiceId: b.invoiceId, amount: 1, method: 'cash' }), 'failed-precondition');
    await rejects(B.createInvoice(d, support, { companyId: 'c1', items: [{ description: 'x', qty: 1, rate: 1 }] }), 'permission-denied');
    expect((await d.db.collection('payments').get()).size).toBe(2);
  });
});
