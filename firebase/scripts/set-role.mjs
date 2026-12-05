// Grants a staff role (custom claim) to an EXISTING Firebase Auth user in PRODUCTION.
// Usage:  GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node firebase/scripts/set-role.mjs you@email.com superAdmin
// The service-account key stays on your computer; never commit it (it is git-ignored via *.json patterns below) and never ship it in an app.
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
const [email, role] = process.argv.slice(2);
if (!email || !['superAdmin', 'admin', 'support', 'billing'].includes(role)) { console.error('Usage: node set-role.mjs <email> <superAdmin|admin|support|billing>'); process.exit(1); }
initializeApp({ credential: applicationDefault(), projectId: 'led-manufacturing-erp-dt' });
const u = await getAuth().getUserByEmail(email);
await getAuth().setCustomUserClaims(u.uid, { role });
console.log(`OK: ${email} is now ${role}. They must sign out and sign in again.`);
