// Cross-platform build (Windows, macOS, Linux): no rm/echo shell commands.
import { rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
rmSync(path.join(here, 'dist'), { recursive: true, force: true });
for (const cfg of ['tsconfig.cjs.json', 'tsconfig.esm.json']) {
  // shell:true so that npx.cmd is found on Windows
  const r = spawnSync('npx', ['tsc', '-p', cfg], { cwd: here, stdio: 'inherit', shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
for (const [dir, type] of [['cjs', 'commonjs'], ['esm', 'module']]) {
  mkdirSync(path.join(here, 'dist', dir), { recursive: true });
  writeFileSync(path.join(here, 'dist', dir, 'package.json'), JSON.stringify({ type }) + '\n');
}
