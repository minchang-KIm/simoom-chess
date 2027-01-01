// Build the client for one target: node scripts/build.mjs [web|artifact|desktop|mobile] [outDir]
import { build } from 'vite';

const target = process.argv[2] ?? 'web';
if (!['web', 'artifact', 'desktop', 'mobile'].includes(target)) {
  console.error(`unknown target "${target}"`);
  process.exit(1);
}
process.env.SIMOOM_TARGET = target;
await build({ build: { outDir: process.argv[3] ?? 'dist', emptyOutDir: true } });
