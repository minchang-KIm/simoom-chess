// Assemble the desktop package contents in desktop/app: the built game, the bundled main process and a minimal package.json.
//   node scripts/build.mjs desktop && node scripts/stage-desktop.mjs
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);
const at = (p) => new URL(p, root);
const pkg = JSON.parse(await readFile(at('package.json'), 'utf8'));
const out = at('desktop/app/');

try {
  await access(at('dist/index.html'));
} catch {
  console.error('dist/ is missing: run "node scripts/build.mjs desktop" first');
  process.exit(1);
}
const built = JSON.parse(await readFile(at('dist/version.json'), 'utf8'));
if (built.target !== 'desktop') {
  console.error(`dist/ was built for "${built.target}", not for the desktop shell`);
  process.exit(1);
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(at('dist/'), new URL('web/', out), { recursive: true });
await cp(at('desktop/preload.cjs'), new URL('preload.cjs', out));
await cp(at('desktop/build/icon.png'), new URL('icon.png', out));
// electron-updater and its dependencies are bundled into one file, so the package needs no node_modules.
await build({
  // fileURLToPath, not URL.pathname: on Windows the latter yields "/D:/...", which is not a usable path.
  entryPoints: [fileURLToPath(at('desktop/main.ts'))],
  outfile: fileURLToPath(new URL('main.cjs', out)),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  minify: false,
  legalComments: 'inline',
  logLevel: 'warning',
});
await writeFile(
  new URL('package.json', out),
  JSON.stringify(
    {
      name: pkg.name,
      productName: 'SIMOOM',
      version: pkg.version,
      description: pkg.description,
      license: pkg.license,
      main: 'main.cjs',
      homepage: 'https://github.com/minchang-KIm/simoom-chess',
      desktopName: 'simoom-chess.desktop',
      author: { name: 'minchang-KIm', email: '38002846+minchang-KIm@users.noreply.github.com' },
    },
    null,
    2,
  ) + '\n',
);
console.log(`staged desktop/app for ${pkg.name} ${pkg.version}`);
