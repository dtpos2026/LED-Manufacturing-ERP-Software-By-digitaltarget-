// Run from a workspace folder (admin/ or desktop/). `npm install` inside a workspace folder installs only part of the project,
// so before building we check every dependency resolves and, if not, install the whole project from the repository root.
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs'; import { spawnSync } from 'node:child_process'; import path from 'node:path';
const dir = path.resolve(process.argv[2] ?? '.'), root = path.resolve(dir, '..');
const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')), req = createRequire(path.join(dir, 'package.json'));
const missing = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((d) => { try { req.resolve(`${d}/package.json`); return false; } catch (e) { return e.code === 'MODULE_NOT_FOUND' ? !(() => { try { req.resolve(d); return true; } catch { return false; } })() : false; } });
if (missing.length) {
  console.log(`\nInstalling the full project first (${missing.length} packages were missing, e.g. ${missing.slice(0, 3).join(', ')}) ...\n`);
  const r = spawnSync('npm', ['install'], { cwd: root, stdio: 'inherit', shell: true }); if (r.status !== 0) process.exit(r.status ?? 1);
}
