// Generates the Ed25519 key pair used to sign licences.
//   node firebase/scripts/gen-license-keys.mjs
// - license-private.pem  : keep ONLY on your computer, then store it as the Functions secret LICENSE_SIGNING_KEY. Never commit it.
// - the PUBLIC key printed below goes into desktop/cloud.config.json ("licensePublicKey"); it is safe to ship in the app.
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

const out = 'license-private.pem';
if (existsSync(out)) { console.error(`${out} already exists. Refusing to overwrite a signing key; move it first.`); process.exit(1); }
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
writeFileSync(out, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
console.log(`Private key written to ./${out} (do not share or commit).\n`);
console.log('Next:\n  1) npx firebase functions:secrets:set LICENSE_SIGNING_KEY < license-private.pem\n  2) paste the public key below into desktop/cloud.config.json as one line ("\\n" for line breaks):\n');
console.log(publicKey.export({ type: 'spki', format: 'pem' }).toString());
console.log('JSON-ready:\n' + JSON.stringify(publicKey.export({ type: 'spki', format: 'pem' }).toString()));
