import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { createHash, randomBytes, createPrivateKey, sign as edSign } from 'node:crypto';
import { COLLECTIONS, type AdminRole, type SignedLicense } from '@dt/contracts';

export class FnError extends Error { constructor(public code: 'invalid-argument' | 'permission-denied' | 'not-found' | 'failed-precondition' | 'already-exists' | 'unauthenticated', message: string) { super(message); } }

export interface Actor { uid: string; role: AdminRole; email?: string }
export interface Deps { db: Firestore; auth: Auth; sign: (payload: object) => SignedLicense; now: () => number }

const b64u = (b: Buffer) => b.toString('base64url');
/** Ed25519 signer. `privateKeyPem` lives only in Functions secrets; the Windows app embeds the matching PUBLIC key. */
export function makeSigner(privateKeyPem: string) {
  const key = createPrivateKey(privateKeyPem);
  return (payload: object): SignedLicense => { const p = b64u(Buffer.from(JSON.stringify(payload))); return { payload: p, signature: b64u(edSign(null, Buffer.from(p), key)) }; };
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
/** Keys look like LED-7K2M-QX9P-4RTA-WD3E (no 0/O/1/I to avoid misreading). Only the hash is stored. */
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newLicenseKey(): string {
  const g = () => Array.from(randomBytes(4), (b) => ALPHA[b % ALPHA.length]).join('');
  return `LED-${g()}-${g()}-${g()}-${g()}`;
}
export const normalizeKey = (k: string) => k.trim().toUpperCase().replace(/\s+/g, '');

export function requireRole(actor: Actor | null, allowed: AdminRole[]): Actor {
  if (!actor) throw new FnError('unauthenticated', 'Please sign in.');
  if (!allowed.includes(actor.role)) throw new FnError('permission-denied', 'Your role does not allow this action.');
  return actor;
}

/** Server-side audit trail; clients can never write or alter these through the callable API. */
export async function logActivity(d: Deps, actor: Actor | null, action: string, entity: string, entityId: string, companyId: string | null, details: Record<string, unknown> = {}) {
  await d.db.collection(COLLECTIONS.activityLogs).add({ adminId: actor?.uid ?? 'system', adminEmail: actor?.email ?? null, role: actor?.role ?? 'system', action, entity, entityId, companyId, details, createdAt: FieldValue.serverTimestamp() });
}
export const DAY = 86_400_000;
