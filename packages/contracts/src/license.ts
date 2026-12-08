import { z } from 'zod';
import { ModuleKeySchema } from './modules.js';

export const LICENSE_PLANS = ['trial', 'monthly', 'annual', 'lifetime'] as const;
export const LICENSE_STATUSES = ['active', 'suspended', 'revoked', 'expired'] as const;
export const DEVICE_STATUSES = ['pending', 'active', 'suspended', 'blocked', 'removed'] as const;

/**
 * Signed payload cached by the Windows app. It is signed on the server (Ed25519) with a private key that
 * lives only in Cloud Functions secrets; the app ships only the PUBLIC key. `validUntil` bounds offline use.
 */
export const LicensePayloadSchema = z.object({
  licenseKeyRef: z.string(),          // hashed reference, never the raw secret
  companyId: z.string(),
  productId: z.string(),
  deviceId: z.string(),
  plan: z.enum(LICENSE_PLANS),
  status: z.enum(LICENSE_STATUSES),
  expiresAt: z.number().nullable(),   // null = lifetime
  modules: z.array(ModuleKeySchema),
  themeVersion: z.number().int(),
  issuedAt: z.number(),
  validUntil: z.number(),             // offline grace deadline
  resetAt: z.number().int().nonnegative().optional(), // Super Admin approved a password reset for this computer at this time
  notice: z.string().max(300).optional(), // staff reason shown to the customer when suspended / revoked (e.g. "Payment pending")
});
export type LicensePayload = z.infer<typeof LicensePayloadSchema>;

export const SignedLicenseSchema = z.object({ payload: z.string(), signature: z.string() }); // base64url
export type SignedLicense = z.infer<typeof SignedLicenseSchema>;

export const VerifyLicenseRequestSchema = z.object({
  licenseKey: z.string().min(10),
  deviceId: z.string().min(8),
  computerName: z.string().max(120),
  windowsVersion: z.string().max(80),
  appVersion: z.string().max(40),
  productId: z.string(),
});
export type VerifyLicenseRequest = z.infer<typeof VerifyLicenseRequestSchema>;

export const OFFLINE_GRACE_DAYS = 14;

/** Why a licence check did not grant access. `ok` carries a signed payload; some denials also carry one so the app can cache the new status. */
export const VERIFY_CODES = ['OK', 'INVALID_KEY', 'SUSPENDED', 'REVOKED', 'EXPIRED', 'DEVICE_BLOCKED', 'DEVICE_LIMIT', 'DEVICE_PENDING', 'DEVICE_BOUND', 'RATE_LIMITED', 'WRONG_PRODUCT'] as const;
export type VerifyCode = (typeof VERIFY_CODES)[number];
export const VerifyLicenseResponseSchema = z.object({
  code: z.enum(VERIFY_CODES), message: z.string(),
  license: SignedLicenseSchema.optional(),            // signed LicensePayload (also sent for suspended/revoked/expired so the app caches the state)
  customToken: z.string().optional(),                 // Firebase custom token (claims: companyId, deviceId) for live read access
  theme: z.object({ version: z.number().int(), config: z.record(z.string(), z.unknown()) }).nullable().optional(),
  serverTime: z.number(),
});
export type VerifyLicenseResponse = z.infer<typeof VerifyLicenseResponseSchema>;
