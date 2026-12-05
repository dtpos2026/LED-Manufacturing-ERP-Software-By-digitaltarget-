// Creates staff users with role claims inside the LOCAL emulator only. Never run against production.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('Refusing to run: FIREBASE_AUTH_EMULATOR_HOST is not set (emulator only).'); process.exit(1); }
initializeApp({ projectId: process.env.GCLOUD_PROJECT ?? 'led-manufacturing-erp-dt' });
const auth = getAuth();
for (const [email, role] of [['super@dt.test', 'superAdmin'], ['admin@dt.test', 'admin'], ['support@dt.test', 'support'], ['billing@dt.test', 'billing']]) {
  const u = await auth.createUser({ email, password: 'Passw0rd!test', displayName: role }).catch(async () => auth.getUserByEmail(email));
  await auth.setCustomUserClaims(u.uid, { role }); console.log('seeded', email, role);
}
await auth.createUser({ email: 'norole@dt.test', password: 'Passw0rd!test' }).catch(() => undefined);
