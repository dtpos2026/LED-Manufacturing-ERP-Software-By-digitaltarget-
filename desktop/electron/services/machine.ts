/** A stable, private id for THIS computer that survives clearing the app data (Windows MachineGuid / Linux machine-id), hashed with a purpose label so the raw value never leaves the computer. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

let cached: string | null | undefined;
function raw(): string | null {
  if (cached !== undefined) return cached;
  cached = null;
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', timeout: 5000, windowsHide: true });
      cached = /MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]{16,})/.exec(out)?.[1]?.toLowerCase() ?? null;
    } else if (process.platform === 'linux') { const t = fs.readFileSync('/etc/machine-id', 'utf8').trim(); cached = /^[0-9a-f]{16,}$/i.test(t) ? t.toLowerCase() : null; }
  } catch { cached = null; }
  return cached;
}
export const machineKey = (purpose: string): string | null => { const r = raw(); return r ? createHash('sha256').update(`dt-led-erp|${purpose}|${r}`).digest('hex').slice(0, 32) : null; };
