// One command for the owner: makes the licence key pair (once), writes the PUBLIC key into desktop/cloud.config.json and
// sends the PRIVATE key straight to Supabase as the secret LICENSE_SIGNING_KEY, using the owner's own Supabase login on this computer.
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const REF = 'uxudgunabtlugubnswkj', PEM = 'license-private.pem', CFG = 'desktop/cloud.config.json';
const cfg = JSON.parse(readFileSync(CFG, 'utf8'));
const save = () => writeFileSync(CFG, JSON.stringify(cfg, null, 2) + '\n');
let priv;
if (existsSync(PEM)) { priv = readFileSync(PEM, 'utf8'); console.log('Using the existing licence key (' + PEM + ').'); }
else {
  if (cfg.licensePublicKey) { console.error('cloud.config.json already has a public key but ' + PEM + ' is missing. Put your old ' + PEM + ' in this folder, or clear "licensePublicKey" to make a new pair.'); process.exit(1); }
  const kp = generateKeyPairSync('ed25519'); priv = kp.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  writeFileSync(PEM, priv, { mode: 0o600 }); console.log('New licence key created. Keep ' + PEM + ' safe and never share it.');
}
const pub = createPublicKey(createPrivateKey(priv)).export({ type: 'spki', format: 'pem' }).toString();
if (cfg.licensePublicKey !== pub) { cfg.licensePublicKey = pub; save(); console.log('Public key written into ' + CFG + '.'); }

const env = '.licence-secret.tmp';
writeFileSync(env, 'LICENSE_SIGNING_KEY="' + priv.trim().replace(/\r?\n/g, '\\n') + '"\n', { mode: 0o600 });
console.log('Sending the private key to Supabase (secret LICENSE_SIGNING_KEY) ...');
const r = spawnSync('npx', ['--yes', 'supabase@latest', 'secrets', 'set', '--env-file', env, '--project-ref', REF], { stdio: 'inherit', shell: true });
rmSync(env, { force: true });
if (r.status !== 0) { console.error('\nCould not send the key. Run  npm run login:supabase  first, then  npm run setup:licence  again.'); process.exit(1); }
console.log('\nDONE. Licence key is ready. Now build the software:  npm run dist');
