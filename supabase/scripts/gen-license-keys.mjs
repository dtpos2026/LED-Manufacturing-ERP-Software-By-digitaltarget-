// Generates the Ed25519 key pair used to sign licences.   Run:  node supabase/scripts/gen-license-keys.mjs
// - license-private.pem : stays ONLY on your computer. You paste its text into Supabase > Edge Functions > Secrets (name LICENSE_SIGNING_KEY). Never commit or send it.
// - the PUBLIC key printed below goes into desktop/cloud.config.json ("licensePublicKey"); it is safe to ship in the app.
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, writeFileSync, readFileSync } from 'node:fs';

const out = 'license-private.pem';
if (existsSync(out)) { console.error(`${out} already exists. Refusing to overwrite a signing key; move it first.`); process.exit(1); }
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
writeFileSync(out, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
const pub = publicKey.export({ type: 'spki', format: 'pem' }).toString();
// Also write the public key as ready-to-paste JSON text.
writeFileSync('license-public-key.txt', JSON.stringify(pub) + '\n');
console.log(`Private key saved in ${out}  (keep it safe, never share it).`);
console.log('Public key saved in license-public-key.txt. Copy its single line and paste it in desktop\\cloud.config.json as the value of "licensePublicKey".\n');
console.log('Open license-private.pem in Notepad, select everything and copy it, then paste it in Supabase:');
console.log('  Project > Edge Functions > Secrets > Add new secret > Name: LICENSE_SIGNING_KEY\n');
console.log('Public key:\n' + pub);
void readFileSync;
