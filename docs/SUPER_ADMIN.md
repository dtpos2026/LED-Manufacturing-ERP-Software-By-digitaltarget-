# DT Super Admin - setup & deployment
Project: `led-manufacturing-erp-dt` (see `.firebaserc`). The Windows ERP stays **fully offline**; Firebase is used only by
this web portal and (later) by the optional licence/theme/module sync in the Windows app.

## 1. One-time Firebase console steps (you)
1. **Authentication > Sign-in method**: enable **Email/Password**.
2. **Authentication > Users > Add user**: create your own account (this becomes the first Super Admin).
3. **Firestore Database**: create the database (production mode) in your preferred region.
4. **Project settings > Service accounts > Generate new private key**: save the JSON on YOUR computer only
   (it is git-ignored; never upload it to the repo, chat or an app).

## 2. Make yourself Super Admin (on your computer)
```bash
npm install
GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node firebase/scripts/set-role.mjs you@email.com superAdmin
```
Sign out/in once. Roles are Firebase **custom claims** (`superAdmin`, `admin`, `support`, `billing`) - the web app cannot grant them.

## 3. Deploy
```bash
npm install
npm run build -w admin
npx firebase login
npx firebase deploy --only firestore:rules,firestore:indexes
npx firebase deploy --only hosting
```
(`firebase deploy --only functions` is added with the Cloud Functions in Phase B.)
Config values live in `admin/.env.local` (git-ignored; template: `admin/.env.example`). They are public web identifiers.

## 4. Local development against emulators (no production data touched)
```bash
npx firebase emulators:start --only auth,firestore --project led-manufacturing-erp-dt
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node firebase/scripts/seed-emulator.mjs   # super@dt.test / Passw0rd!test ...
VITE_USE_EMULATORS=true npm run dev -w admin
```
Rules tests: `npm test -w firebase` (starts the emulator itself).

## Security model (summary)
- Default-deny Firestore rules; staff access by role claim; a Windows device gets a short-lived custom token carrying only
  its `companyId` + `deviceId` (minted by a Cloud Function after licence verification) and can read only its own company docs.
- Licences and devices are written only by Cloud Functions (clients can never write them).
- Themes are written by Super Admin only, and the version must increase by exactly 1 (the Windows app's listener uses it).
- Activity log is append-only; entries must be recorded as the signed-in admin with a server timestamp.
- Company data is archived, never deleted. Disabling a module never deletes customer data.
