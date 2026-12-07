// Runs before every software build. Asks the server for the PUBLIC licence key and writes it into desktop/cloud.config.json,
// so a build can never ship without licence checking (extracting a ZIP over the old folder used to blank this value).
import { readFileSync, writeFileSync } from 'node:fs';
const CFG = new URL('../desktop/cloud.config.json', import.meta.url);
const cfg = JSON.parse(readFileSync(CFG, 'utf8'));
let key = '';
try {
  const r = await fetch(`${cfg.supabaseUrl}/functions/v1/app`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fn: 'publicKey', data: {} }), signal: AbortSignal.timeout(20000) });
  key = (await r.json())?.result?.publicKey ?? '';
} catch (e) { console.warn('Could not reach the server for the licence key (' + e.message + ').'); }
if (key.includes('BEGIN PUBLIC KEY')) {
  if (cfg.licensePublicKey !== key) { cfg.licensePublicKey = key; writeFileSync(CFG, JSON.stringify(cfg, null, 2) + '\n'); console.log('Licence public key updated from the server.'); } else console.log('Licence public key OK.');
} else if (cfg.licensePublicKey && cfg.licensePublicKey.includes('BEGIN PUBLIC KEY')) console.log('Using the licence public key already in cloud.config.json.');
else { console.error('\nSTOP: this build would have NO licence check. Connect to the internet (or run npm run setup:licence) and build again.'); process.exit(1); }
