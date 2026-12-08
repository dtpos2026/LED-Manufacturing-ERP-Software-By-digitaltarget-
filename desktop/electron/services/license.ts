import { machineKey } from './machine';
import { createPublicKey, randomUUID, verify as edVerify } from 'node:crypto';
import { LicensePayloadSchema, ThemeConfigSchema, isModuleEnabled, type LicensePayload, type ModuleKey, type VerifyLicenseResponse } from '@dt/contracts';
import type { Db } from '../db/database';
import { AppError, Ctx, all, one, run, audit } from './core';

/** Cloud settings. With no public key configured the build is a development/standalone build and no licence is enforced. */
export interface CloudConfig { supabaseUrl: string; productId: string; licensePublicKey: string; syncMinutes: number; realtimeKey?: string }
/** Company this computer is licensed to (used to listen for live changes from Digital Target). */
export const companyIdOf = (db: Db): string | null => one<{ value: string }>(db, "SELECT value FROM app_meta WHERE key='company_id'")?.value ?? null;
export const enforced = (c: CloudConfig) => c.licensePublicKey.trim().length > 0;

export type LicenseState = 'disabled' | 'unlicensed' | 'active' | 'expired' | 'suspended' | 'revoked' | 'blocked' | 'pending' | 'offline-expired' | 'clock';
export interface LicenseInfo { enforced: boolean; state: LicenseState; message: string; plan?: string; expiresAt?: number | null; daysLeft?: number | null; validUntil?: number; modules: ModuleKey[] | null; deviceId: string; themeVersion: number; lastVerified?: number; offline: boolean }

const meta = (db: Db, k: string) => one<{ value: string }>(db, 'SELECT value FROM app_meta WHERE key=?', k)?.value;
const setMeta = (db: Db, k: string, v: string) => run(db, 'INSERT INTO app_meta(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, v);
const delMeta = (db: Db, k: string) => run(db, 'DELETE FROM app_meta WHERE key=?', k);
const DAY = 86_400_000;

/** Stable per-installation id, created on first run. Sent to the server so it can count and block computers. */
export function deviceId(db: Db): string { let id = meta(db, 'device_id'); if (!id) { id = machineKey('licence') ?? randomUUID(); setMeta(db, 'device_id', id); } return id; }   // derived from the computer itself when possible, so clearing the app data gives the SAME id back

/** Key storage. In the app this wraps Electron safeStorage (Windows DPAPI) so the licence key is never kept in plain text. */
export interface Vault { encrypt(s: string): string; decrypt(s: string): string }

export function verifySignature(pem: string, signed: { payload: string; signature: string }): LicensePayload | null {
  try {
    if (!edVerify(null, Buffer.from(signed.payload), createPublicKey(pem), Buffer.from(signed.signature, 'base64url'))) return null;
    const p = LicensePayloadSchema.safeParse(JSON.parse(Buffer.from(signed.payload, 'base64url').toString())); return p.success ? p.data : null;
  } catch { return null; }
}

/** Works out what the app is allowed to do right now, using only local data (so it works fully offline). */
export function evaluate(db: Db, cfg: CloudConfig, now = Date.now()): LicenseInfo {
  const id = deviceId(db), base = { deviceId: id, themeVersion: Number(meta(db, 'theme_version') ?? 0), offline: meta(db, 'license_offline') === '1' };
  if (!enforced(cfg)) return { ...base, enforced: false, state: 'disabled', message: 'Standalone build (licence not required).', modules: null };
  const raw = meta(db, 'license_signed'), denied = meta(db, 'license_denied');
  const hw = Number(meta(db, 'clock_high_water') ?? 0);
  if (denied) { const d = JSON.parse(denied) as { code: string; message: string }; if (d.code === 'DEVICE_PENDING') return { ...base, enforced: true, state: 'pending', message: d.message, modules: [] }; if (d.code === 'DEVICE_BLOCKED' || d.code === 'DEVICE_BOUND') return { ...base, enforced: true, state: 'blocked', message: d.message, modules: [] }; }
  if (!raw) return { ...base, enforced: true, state: 'unlicensed', message: 'Enter your licence key to activate this software.', modules: [] };
  const p = verifySignature(cfg.licensePublicKey, JSON.parse(raw));
  if (!p || p.deviceId !== id) return { ...base, enforced: true, state: 'unlicensed', message: 'The saved licence is not valid for this computer. Please activate again.', modules: [] };
  const info = { ...base, enforced: true, plan: p.plan, expiresAt: p.expiresAt, validUntil: p.validUntil, modules: p.modules, daysLeft: p.expiresAt == null ? null : Math.ceil((p.expiresAt - now) / DAY), lastVerified: p.issuedAt };
  if (hw && now < hw - DAY) return { ...info, state: 'clock', message: 'The computer date appears to have been set back. Connect to the internet to re-verify the licence.', modules: [] };
  if (p.status === 'suspended' || p.status === 'revoked') return { ...info, state: p.status, message: `This licence is ${p.status}${p.notice ? `: ${p.notice}` : ''}. Please contact Digital Target support.`, modules: [] };
  if (p.status === 'expired' || (p.expiresAt != null && p.expiresAt <= now)) return { ...info, state: 'expired', message: 'Your licence has expired. Please renew to continue.', modules: [] };
  if (now > p.validUntil) return { ...info, state: 'offline-expired', message: 'This computer has been offline too long. Connect to the internet to re-verify the licence.', modules: [] };
  return { ...info, state: 'active', message: p.expiresAt == null ? 'Lifetime licence.' : `Licence valid for ${info.daysLeft} more day${info.daysLeft === 1 ? '' : 's'}.` };
}

export type Post = (fn: string, data: unknown) => Promise<VerifyLicenseResponse>;
export interface SyncEnv { cfg: CloudConfig; vault: Vault; post: Post; appVersion: string; computerName: string; windowsVersion: string; now?: () => number }
const PLAN_LABEL: Record<string, string> = { trial: 'Trial', monthly: 'Monthly Plan', annual: 'Annual Plan', lifetime: 'Lifetime' };

/** Applies a server answer: caches the signed licence (so the app works offline), then the company theme. Returns what changed. */
export function applyResponse(db: Db, env: SyncEnv, r: VerifyLicenseResponse): { themeChanged: boolean } {
  const now = (env.now ?? Date.now)();
  if (r.license) {
    const p = verifySignature(env.cfg.licensePublicKey, r.license);
    if (!p || p.deviceId !== deviceId(db)) throw new AppError('BAD_SIGNATURE', 'The licence server response could not be verified.');
    setMeta(db, 'license_signed', JSON.stringify(r.license)); delMeta(db, 'license_denied'); setMeta(db, 'plan_name', PLAN_LABEL[p.plan] ?? p.plan); setMeta(db, 'company_id', p.companyId);
  } else if (r.code !== 'OK' && r.code !== 'RATE_LIMITED') {
    setMeta(db, 'license_denied', JSON.stringify({ code: r.code, message: r.message }));
    if (r.code === 'INVALID_KEY') { delMeta(db, 'license_signed'); delMeta(db, 'license_key'); }
  }
  setMeta(db, 'clock_high_water', String(Math.max(now, Number(meta(db, 'clock_high_water') ?? 0)))); setMeta(db, 'license_offline', '0');
  let themeChanged = false;
  if (r.theme) setMeta(db, 'theme_server_seen', String(r.theme.version));
  if (r.theme && r.theme.version > Number(meta(db, 'theme_version') ?? 0)) {
    const t = ThemeConfigSchema.safeParse(r.theme.config);
    if (t.success) { run(db, "UPDATE company_settings SET theme_json=?, updated_at=datetime('now') WHERE id=1", JSON.stringify(t.data)); setMeta(db, 'theme_version', String(r.theme.version)); themeChanged = true; }
  }
  return { themeChanged };
}

const req = (db: Db, env: SyncEnv, key: string) => ({ licenseKey: key, deviceId: deviceId(db), computerName: env.computerName, windowsVersion: env.windowsVersion, appVersion: env.appVersion, productId: env.cfg.productId });

/** First-time activation with a key typed by the customer. */
export async function activate(db: Db, env: SyncEnv, key: string, ctx: Ctx): Promise<LicenseInfo> {
  if (!key.trim()) throw new AppError('KEY', 'Enter your licence key');
  let r: VerifyLicenseResponse; try { r = await env.post('verifyLicense', req(db, env, key.trim())); } catch (e) { const m = (e as Error).message ?? ''; throw new AppError('OFFLINE', m.startsWith('SERVER:') ? m.slice(7) : 'Could not reach the licence server. Check your internet connection and try again.'); }
  if (r.code === 'RATE_LIMITED' || r.code === 'INVALID_KEY') { if (r.code === 'INVALID_KEY') setMeta(db, 'license_denied', JSON.stringify({ code: r.code, message: r.message })); throw new AppError(r.code, r.message); }
  applyResponse(db, env, r);
  if (r.code === 'OK' || r.code === 'DEVICE_PENDING') setMeta(db, 'license_key', env.vault.encrypt(key.trim()));   // a computer waiting for approval keeps checking by itself
  audit(db, ctx, 'license.activate', 'license', undefined, { code: r.code });
  return evaluate(db, env.cfg, (env.now ?? Date.now)());
}

/** Background refresh. Never throws: offline simply keeps the cached licence until its grace deadline. */
export async function refresh(db: Db, env: SyncEnv): Promise<{ ok: boolean; themeChanged: boolean }> {
  const enc = meta(db, 'license_key'); if (!enforced(env.cfg) || !enc) return { ok: false, themeChanged: false };
  try { const r = await env.post('verifyLicense', req(db, env, env.vault.decrypt(enc))); return { ok: r.code === 'OK', ...applyResponse(db, env, r) }; }
  catch { setMeta(db, 'license_offline', '1'); return { ok: false, themeChanged: false }; }
}

/** Which module(s) a channel belongs to. A channel is allowed if ANY listed module is enabled; unlisted channels are always allowed. */
const PREFIX: [RegExp, ModuleKey[]][] = [
  [/^(suppliers|customers):/, ['parties']], [/^(purchases|payments):/, ['purchases']], [/^warehouses:/, ['warehouses']], [/^items:save$/, ['rawMaterials', 'products']],
  [/^bom:(save|list)$/, ['products', 'bom']], [/^production:/, ['production']], [/^sales:(create|list|get|batch)$/, ['sales', 'pos']], [/^pos:/, ['pos']], [/^whatsapp:/, ['whatsapp']], [/^(sales|receipts):/, ['sales']], [/^returns:/, ['salesReturn']], [/^replacements:/, ['replacement']],
  [/^warranty:/, ['warranty']], [/^(accounts|vouchers|expenses):/, ['accounts']], [/^banks:save$/, ['accounts']], [/^reports:/, ['reports']], [/^audit:/, ['auditLogs']],
];
export const modulesFor = (channel: string): ModuleKey[] | null => PREFIX.find(([re]) => re.test(channel))?.[1] ?? null;
const ALWAYS = /^(auth|app|license|backup|closing|demo|maint):|^settings:get$|^dashboard:/;

/** Returns an error message when the licence blocks this channel, else null. Backups and sign-in stay available so customers can always reach their own data. */
export function gate(info: LicenseInfo, channel: string): string | null {
  if (!info.enforced || ALWAYS.test(channel)) return null;
  if (info.state !== 'active') return info.message;
  const need = modulesFor(channel);
  if (need && !need.some((m) => isModuleEnabled(info.modules ?? [], m))) return 'This feature is not included in your plan. Contact Digital Target to enable it.';
  return null;
}
/** Digital Target (Super Admin) can approve a password reset for one computer. It arrives inside the signed licence as `resetAt`. Returns that stamp while it has not been used yet. */
export function resetPending(db: Db, cfg: CloudConfig): number {
  if (!enforced(cfg)) return 0; const raw = meta(db, 'license_signed'); if (!raw) return 0;
  const p = verifySignature(cfg.licensePublicKey, JSON.parse(raw)); if (!p || p.deviceId !== deviceId(db) || !p.resetAt) return 0;
  return p.resetAt > Number(meta(db, 'reset_applied') ?? 0) ? p.resetAt : 0;
}
export function consumeReset(db: Db, cfg: CloudConfig): void { const r = resetPending(db, cfg); if (r) setMeta(db, 'reset_applied', String(r)); }
export const _all = all;
