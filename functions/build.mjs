// Bundles the functions (inlines @dt/contracts + zod) into lib/index.js so Firebase can deploy without the monorepo.
import { build } from 'esbuild';
await build({ entryPoints: ['src/index.ts'], outfile: 'lib/index.js', bundle: true, platform: 'node', target: 'node22', format: 'cjs', sourcemap: true, external: ['firebase-admin', 'firebase-admin/*', 'firebase-functions', 'firebase-functions/*'], logLevel: 'info' });
