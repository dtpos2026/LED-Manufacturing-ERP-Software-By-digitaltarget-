import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { ADMIN_ROLES, type AdminRole } from '@dt/contracts';
import { ZodError } from 'zod';
import { FnError, makeSigner, type Actor, type Deps } from './core/shared';
import * as L from './core/licensing';
import * as A from './core/admin';
import * as B from './core/billing';

initializeApp();
/** Ed25519 PRIVATE key (PEM). Set with: firebase functions:secrets:set LICENSE_SIGNING_KEY. It never leaves the server. */
const SIGNING_KEY = defineSecret('LICENSE_SIGNING_KEY');
const deps = (): Deps => ({ db: getFirestore(), auth: getAuth(), sign: makeSigner(SIGNING_KEY.value()), now: () => Date.now() });
const actorOf = (r: CallableRequest): Actor | null => { const role = r.auth?.token?.role as AdminRole | undefined; return r.auth && role && (ADMIN_ROLES as readonly string[]).includes(role) ? { uid: r.auth.uid, role, email: r.auth.token.email } : null; };
/** Maps domain errors to HttpsError so the client sees friendly messages and unexpected errors are not leaked. */
async function guard<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) {
    if (e instanceof FnError) throw new HttpsError(e.code, e.message);
    if (e instanceof ZodError) throw new HttpsError('invalid-argument', e.issues.map((i) => i.message).join('; '));
    console.error(e); throw new HttpsError('internal', 'Something went wrong. Please try again.');
  }
}
// Staff panel calls enforce App Check once the web app is registered (set ENFORCE_APP_CHECK=true in the functions environment).
const opts = { region: 'asia-south1', secrets: [SIGNING_KEY] };
const staffOpts = { ...opts, enforceAppCheck: process.env.ENFORCE_APP_CHECK === 'true' };
const staff = <T>(fn: (d: Deps, a: Actor | null, data: unknown) => Promise<T>) => onCall(staffOpts, (r) => guard(() => fn(deps(), actorOf(r), r.data)));

export const generateLicense = staff(L.generateLicense);
export const renewLicense = staff(L.renewLicense);
export const suspendLicense = staff((d, a, x) => L.setLicenseStatus(d, a, x, 'suspended'));
export const revokeLicense = staff((d, a, x) => L.setLicenseStatus(d, a, x, 'revoked'));
export const reactivateLicense = staff((d, a, x) => L.setLicenseStatus(d, a, x, 'active'));
export const setDeviceStatus = staff(L.setDeviceStatus);
export const setMaxDevices = staff(L.setMaxDevices);
export const setAdminRole = staff(A.setAdminRole);
export const createInvoice = staff(B.createInvoice);
export const recordPayment = staff(B.recordPayment);
export const voidInvoice = staff(B.voidInvoice);
/** Public (called by the Windows app). The desktop app cannot attest to App Check, so it is not enforced here; brute force is throttled per device inside verifyLicense. */
export const verifyLicense = onCall(opts, (r) => guard(() => L.verifyLicense(deps(), r.data)));
