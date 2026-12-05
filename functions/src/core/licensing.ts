import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { COLLECTIONS, CORE_MODULES, ERP_MODULES, LICENSE_PLANS, OFFLINE_GRACE_DAYS, VerifyLicenseRequestSchema, type LicensePayload, type ModuleKey, type VerifyLicenseResponse } from '@dt/contracts';
import { Actor, DAY, Deps, FnError, logActivity, newLicenseKey, normalizeKey, requireRole, sha256 } from './shared';

const PLAN_DAYS: Record<string, number | null> = { trial: 14, monthly: 30, annual: 365, lifetime: null };

const GenerateSchema = z.object({ companyId: z.string().min(1), productId: z.string().min(1), plan: z.enum(LICENSE_PLANS), maxDevices: z.number().int().min(1).max(500).default(1), days: z.number().int().min(1).max(3650).optional(), notes: z.string().max(300).optional() });

/** Creates a licence. The raw key is returned ONCE here and never stored; only its SHA-256 hash is kept. */
export async function generateLicense(d: Deps, actor: Actor | null, input: unknown) {
  const a = requireRole(actor, ['superAdmin', 'admin']); const x = GenerateSchema.parse(input);
  if (!(await d.db.doc(`${COLLECTIONS.companies}/${x.companyId}`).get()).exists) throw new FnError('not-found', 'Company not found');
  const key = newLicenseKey(), days = x.plan === 'lifetime' ? null : x.days ?? PLAN_DAYS[x.plan];
  const ref = d.db.collection(COLLECTIONS.licenses).doc();
  await ref.set({ companyId: x.companyId, productId: x.productId, plan: x.plan, status: 'active', maxDevices: x.maxDevices, keyHash: sha256(normalizeKey(key)), keyHint: key.slice(-4), startsAt: d.now(), expiresAt: days == null ? null : d.now() + days * DAY, notes: x.notes ?? '', createdAt: d.now(), createdBy: a.uid, history: [] });
  await logActivity(d, a, 'license.generate', 'licenses', ref.id, x.companyId, { plan: x.plan, maxDevices: x.maxDevices });
  return { licenseId: ref.id, licenseKey: key };
}

async function load(d: Deps, id: string) { const s = await d.db.doc(`${COLLECTIONS.licenses}/${id}`).get(); if (!s.exists) throw new FnError('not-found', 'Licence not found'); return s; }
const stamp = (action: string, actor: Actor, now: number, reason?: string) => FieldValue.arrayUnion({ action, by: actor.uid, at: now, reason: reason ?? null });

/** Renew extends from the later of now and the current expiry, so early renewal never loses days. */
export async function renewLicense(d: Deps, actor: Actor | null, input: unknown) {
  const a = requireRole(actor, ['superAdmin', 'admin', 'billing']); const x = z.object({ licenseId: z.string(), plan: z.enum(LICENSE_PLANS).optional(), days: z.number().int().min(1).max(3650).optional() }).parse(input);
  const s = await load(d, x.licenseId), l = s.data()!; if (l.status === 'revoked') throw new FnError('failed-precondition', 'A revoked licence cannot be renewed. Generate a new one.');
  const plan = x.plan ?? l.plan, days = plan === 'lifetime' ? null : x.days ?? PLAN_DAYS[plan];
  const base = l.expiresAt && l.expiresAt > d.now() ? l.expiresAt : d.now();
  const expiresAt = days == null ? null : base + days * DAY;
  await s.ref.update({ plan, expiresAt, status: l.status === 'expired' ? 'active' : l.status, history: stamp('renew', a, d.now()) });
  await logActivity(d, a, 'license.renew', 'licenses', s.id, l.companyId, { plan, expiresAt });
  return { expiresAt };
}
export async function setLicenseStatus(d: Deps, actor: Actor | null, input: unknown, to: 'suspended' | 'revoked' | 'active') {
  const a = requireRole(actor, ['superAdmin', 'admin']); const x = z.object({ licenseId: z.string(), reason: z.string().trim().max(300).optional() }).parse(input);
  if (to !== 'active' && !x.reason) throw new FnError('invalid-argument', 'A reason is required');
  const s = await load(d, x.licenseId), l = s.data()!;
  if (l.status === 'revoked') throw new FnError('failed-precondition', 'A revoked licence is permanent. Generate a new one.');
  if (to === 'active' && l.status !== 'suspended') throw new FnError('failed-precondition', 'Only suspended licences can be reactivated');
  await s.ref.update({ status: to, statusReason: x.reason ?? null, history: stamp(to === 'active' ? 'reactivate' : to === 'suspended' ? 'suspend' : 'revoke', a, d.now(), x.reason) });
  await logActivity(d, a, `license.${to === 'active' ? 'reactivate' : to === 'suspended' ? 'suspend' : 'revoke'}`, 'licenses', s.id, l.companyId, { reason: x.reason ?? null });
  return { status: to };
}
export async function setDeviceStatus(d: Deps, actor: Actor | null, input: unknown) {
  const a = requireRole(actor, ['superAdmin', 'admin']); const x = z.object({ deviceId: z.string(), status: z.enum(['active', 'blocked', 'removed']), reason: z.string().max(300).optional() }).parse(input);
  const ref = d.db.doc(`${COLLECTIONS.devices}/${x.deviceId}`); const s = await ref.get(); if (!s.exists) throw new FnError('not-found', 'Device not found');
  await ref.update({ status: x.status, statusReason: x.reason ?? null, statusChangedAt: d.now() });
  await logActivity(d, a, `device.${x.status}`, 'devices', x.deviceId, s.data()!.companyId, { reason: x.reason ?? null });
  return { status: x.status };
}
export async function setMaxDevices(d: Deps, actor: Actor | null, input: unknown) {
  const a = requireRole(actor, ['superAdmin', 'admin']); const x = z.object({ licenseId: z.string(), maxDevices: z.number().int().min(1).max(500) }).parse(input);
  const s = await load(d, x.licenseId); await s.ref.update({ maxDevices: x.maxDevices });
  await logActivity(d, a, 'license.maxDevices', 'licenses', s.id, s.data()!.companyId, { maxDevices: x.maxDevices }); return { maxDevices: x.maxDevices };
}

/** Modules a company may use: explicit configuration, else the product's defaults, else everything. Core modules are always on. */
export async function enabledModules(d: Deps, companyId: string, productId: string): Promise<ModuleKey[]> {
  const cfg = await d.db.doc(`${COLLECTIONS.moduleConfigurations}/${companyId}`).get();
  let list: string[] | undefined = cfg.exists ? cfg.data()!.enabled : undefined;
  if (!list) list = (await d.db.doc(`${COLLECTIONS.softwareProducts}/${productId}`).get()).data()?.defaultModules;
  const valid = (list ?? [...ERP_MODULES]).filter((m): m is ModuleKey => (ERP_MODULES as readonly string[]).includes(m));
  return [...new Set([...CORE_MODULES, ...valid])];
}

const MAX_FAILS = 10, FAIL_WINDOW = 15 * 60_000;
/** Called by the Windows app to activate and, every few minutes, to refresh. Public endpoint: never reveals whether a key exists. */
export async function verifyLicense(d: Deps, input: unknown): Promise<VerifyLicenseResponse> {
  const r = VerifyLicenseRequestSchema.parse(input), now = d.now(), reply = (code: VerifyLicenseResponse['code'], message: string, extra: Partial<VerifyLicenseResponse> = {}): VerifyLicenseResponse => ({ code, message, serverTime: now, ...extra });
  const attemptRef = d.db.doc(`licenseAttempts/${sha256(r.deviceId)}`), att = (await attemptRef.get()).data();
  if (att && att.count >= MAX_FAILS && now - att.firstAt < FAIL_WINDOW) return reply('RATE_LIMITED', 'Too many attempts. Please try again in a few minutes.');
  const q = await d.db.collection(COLLECTIONS.licenses).where('keyHash', '==', sha256(normalizeKey(r.licenseKey))).limit(1).get();
  if (q.empty || q.docs[0].data().productId !== r.productId) {
    const fresh = !att || now - att.firstAt >= FAIL_WINDOW; await attemptRef.set({ count: fresh ? 1 : att!.count + 1, firstAt: fresh ? now : att!.firstAt });
    return reply('INVALID_KEY', 'This licence key is not valid.');
  }
  if (att) await attemptRef.delete();
  const lsnap = q.docs[0], l = lsnap.data(), companyId: string = l.companyId;
  const dev = d.db.doc(`${COLLECTIONS.devices}/${r.deviceId}`), ds = await dev.get();
  if (ds.exists && ds.data()!.companyId !== companyId) return reply('DEVICE_BOUND', 'This computer is registered to a different company.');
  if (ds.exists && ['blocked', 'removed'].includes(ds.data()!.status)) return reply('DEVICE_BLOCKED', 'This computer has been blocked. Contact Digital Target support.');
  const expired = l.expiresAt != null && l.expiresAt <= now;
  const status = l.status === 'active' && expired ? 'expired' : l.status;
  if (status === 'active' && !ds.exists) {
    const used = (await d.db.collection(COLLECTIONS.devices).where('licenseId', '==', lsnap.id).where('status', 'in', ['active', 'pending']).count().get()).data().count;
    if (used >= l.maxDevices) return reply('DEVICE_LIMIT', `This licence allows ${l.maxDevices} computer${l.maxDevices === 1 ? '' : 's'} and all are in use.`);
  }
  const base = { computerName: r.computerName, windowsVersion: r.windowsVersion, appVersion: r.appVersion, licenseId: lsnap.id, companyId, productId: r.productId };
  if (!ds.exists) await dev.set({ ...base, deviceId: r.deviceId, status: 'active', firstSeen: now, lastSeen: now });
  else if (now - (ds.data()!.lastSeen ?? 0) > 5 * 60_000 || ds.data()!.appVersion !== r.appVersion) await dev.update({ ...base, lastSeen: now });
  const modules = await enabledModules(d, companyId, r.productId), themeSnap = await d.db.doc(`${COLLECTIONS.themes}/${companyId}`).get(), theme = themeSnap.exists ? { version: themeSnap.data()!.version as number, config: themeSnap.data()!.config as Record<string, unknown> } : null;
  const payload: LicensePayload = { licenseKeyRef: sha256(l.keyHash).slice(0, 16), companyId, productId: r.productId, deviceId: r.deviceId, plan: l.plan, status, expiresAt: l.expiresAt ?? null, modules, themeVersion: theme?.version ?? 0, issuedAt: now, validUntil: Math.min(now + OFFLINE_GRACE_DAYS * DAY, l.expiresAt ?? Infinity) };
  const signed = d.sign(payload);
  if (status !== 'active') return reply(status === 'suspended' ? 'SUSPENDED' : status === 'revoked' ? 'REVOKED' : 'EXPIRED', status === 'expired' ? 'This licence has expired. Please renew.' : `This licence is ${status}. Contact Digital Target support.`, { license: signed });
  const customToken = await d.auth.createCustomToken(`device:${r.deviceId}`, { companyId, deviceId: r.deviceId });
  return reply('OK', 'Licence verified.', { license: signed, customToken, theme });
}
