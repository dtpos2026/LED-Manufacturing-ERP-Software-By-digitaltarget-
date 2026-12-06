# DT Super Admin - setup & deployment
Project: `led-manufacturing-erp-dt` (see `.firebaserc`). The Windows ERP stays **fully offline**; Firebase is used only by
this web portal and by the licence / theme / module sync of the Windows app (a small background check; the ERP and all its data keep working offline).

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

## 3. Licence signing key (once)
```bash
node firebase/scripts/gen-license-keys.mjs                                  # creates license-private.pem (git-ignored) and prints the public key
npx firebase functions:secrets:set LICENSE_SIGNING_KEY < license-private.pem   # private key lives only in Functions secrets
```
Paste the printed **public** key into `desktop/cloud.config.json` → `licensePublicKey` (JSON string with `\n`) and rebuild the installer.
While `licensePublicKey` is empty the Windows app runs as a standalone build and enforces nothing. Back up `license-private.pem` safely:
if it is lost, every installed app must be re-issued with a new public key.

## 4. Deploy (Blaze plan required for Cloud Functions)
```bash
npm install
npm run build:contracts
npm run build -w admin
npx firebase login
npx firebase deploy --only firestore:rules,firestore:indexes,functions,hosting
```
Optional hardening once the web app is registered in **App Check** (reCAPTCHA v3 key): set `ENFORCE_APP_CHECK=true` for the functions.
`verifyLicense` (called by the Windows app) intentionally does not require App Check because a desktop app cannot attest; it is protected by
signed responses, hashed keys, per-device throttling (10 failures / 15 min) and device limits.
Config values live in `admin/.env.local` (git-ignored; template: `admin/.env.example`). They are public web identifiers.

## 5. Local development against emulators (no production data touched)
```bash
npx firebase emulators:start --only auth,firestore --project led-manufacturing-erp-dt
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node firebase/scripts/seed-emulator.mjs   # super@dt.test / Passw0rd!test ...
VITE_USE_EMULATORS=true npm run dev -w admin
```
Rules tests: `npm test -w firebase` (starts the emulator itself).

## Daily use (panel)
- **Companies** → add the customer. **Modules** → tick what they bought. **Themes** → their branding (Super Admin).
- **Licenses → Generate**: choose company, plan, max devices. The key (`LED-XXXX-XXXX-XXXX-XXXX`) is shown **once**; give it to the customer.
- Customer enters the key in the Windows app (first launch). The app caches a **signed** licence valid offline for 14 days
  (never beyond the licence expiry) and re-checks about every 5 minutes while online (near real-time: suspend, module and theme changes arrive within minutes, not instantly).
- **Suspend / Revoke / Reactivate / Renew** and **Devices → Block / Remove** take effect at the app's next check. Data is never deleted; the app shows a
  licence screen and still allows sign-in and backup.
- **Billing**: invoices (sequential numbers), payments, printable invoice. **Support**: ticket replies. **Activity Log**: audit trail (server-written for functions).
- **Admins & Roles** (Super Admin): create the Firebase Auth user first (Console), then assign a role by email.

## Known limits
- Theme/module/licence sync is polling (about 5 min), not a live socket.
- Customers' tickets are read/written by Firestore rules for a verified device; the Windows app has no ticket screen yet (staff can still create/answer tickets).
- The Windows `.exe` is produced by CI (`desktop-build.yml`, windows-latest); it cannot be built on Linux.

## Security model (summary)
- Default-deny Firestore rules; staff access by role claim; a Windows device gets a short-lived custom token carrying only
  its `companyId` + `deviceId` (minted by a Cloud Function after licence verification) and can read only its own company docs.
- Licences and devices are written only by Cloud Functions (clients can never write them).
- Themes are written by Super Admin only, and the version must increase by exactly 1 (the Windows app's listener uses it).
- Activity log is append-only; entries must be recorded as the signed-in admin with a server timestamp.
- Company data is archived, never deleted. Disabling a module never deletes customer data.

## Short commands (from the repository root)
```bash
npm install            # also builds the shared package
npm run build          # builds contracts, admin panel, functions and desktop app
npm run dist           # Windows installer -> desktop/release (run on Windows)
npm run login          # firebase login
npm run deploy         # firestore rules + indexes + panel hosting
npm run deploy:functions   # licence Cloud Functions (needs Blaze plan + LICENSE_SIGNING_KEY secret)
```

## Free Spark plan (no Blaze)
Works on Spark: Authentication, Firestore, Hosting (panel), companies, themes, modules, support tickets, activity log, settings.
Needs Blaze (Cloud Functions): licence generate/renew/suspend/revoke, device block, invoices/payments, staff roles by email.
Those screens show a "view only" notice while `VITE_FUNCTIONS_ENABLED=false` (default in `admin/.env.local`). Cloud Storage is not used anywhere
(logos are stored inside Firestore). Staff roles still work on Spark via `node firebase/scripts/set-role.mjs email role`.
The Windows app runs standalone (no licence check) until `licensePublicKey` is filled in `desktop/cloud.config.json`.
When you upgrade to Blaze: set `VITE_FUNCTIONS_ENABLED=true`, run 3-SETUP-LICENSE-KEY.bat, rebuild the panel and deploy.

## Support chat, device locations, clearing history (free Spark plan)

These work **without Cloud Functions**, so they run on the free plan. After updating, deploy the rules once, from the `admin` folder:

```
npx firebase deploy --only firestore:rules
npx firebase deploy --only hosting
```

- **Support**: the Windows app (Support screen) writes messages to Firestore; they appear in the panel under *Support*. Admins/Super Admin can **Clear chat** (deletes the messages) or **Delete chat** (deletes the ticket too).
- **Locations** (new panel page): each computer reports once when the software opens. If the customer allows it, the position is a GPS fix when Windows provides one (*Exact*), otherwise the city is found from the internet address (*Approx.*). If the customer says "Not now", only the computer name is reported, never a location. Map: OpenStreetMap, with a Google Maps link.
- **Activity Log → Clear history** (Super Admin only). The clearing itself is recorded afterwards.
- **In the Windows app** the Owner can clear the audit history (Settings → Audit log). A reason is required and the clearing is recorded.

Security note (Spark plan): the Windows app has no login, so Firestore rules allow it only to (1) create/read a support chat identified by a random 32-character id, and (2) write its own heartbeat. Every field is validated and size-limited, the app cannot list or read anything else, and no business data is ever sent. With the Blaze plan this can be tightened further with Cloud Functions.

## Panel says "No access"

The panel opens only for accounts with a role. Run once on your computer (with your service-account JSON): `node firebase/scripts/set-role.mjs digitaltarget.digital@gmail.com superAdmin`, then sign out and in again.

## User guides

`docs/USER-GUIDE-EN.pdf` and `docs/USER-GUIDE-UR.pdf` (also `.html`). The Urdu guide uses **Jameel Noori Nastaleeq** if it is installed on the computer, and otherwise an embedded Nastaliq font. They also open from the app: Settings → About → User guide. To edit: change `docs/guide/content.mjs`, then `node docs/guide/build.mjs`.
