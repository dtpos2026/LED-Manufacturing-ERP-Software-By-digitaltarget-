// Bundles the Electron main process + preload (and helper entry points used by tests/dev bridge) into dist-electron/.
// Bundling inlines zod and @dt/contracts, so the installer needs no node_modules at all. node:sqlite is a built-in.
import { build } from 'esbuild'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
await build({
  entryPoints: { main: 'electron/main.ts', preload: 'electron/preload.ts', registry: 'electron/ipc/registry.ts', database: 'electron/db/database.ts' },
  outdir: path.join(root, 'dist-electron'), bundle: true, platform: 'node', target: 'node24', format: 'cjs', sourcemap: true, logLevel: 'info',
  external: ['electron'], absWorkingDir: root,
});
