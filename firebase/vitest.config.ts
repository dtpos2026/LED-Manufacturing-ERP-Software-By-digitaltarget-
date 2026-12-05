import { defineConfig } from 'vitest/config';
// Both suites share one Firestore emulator, so files must run one after another.
export default defineConfig({ test: { fileParallelism: false, testTimeout: 20000 } });
