import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** What the bundle is built for: the website, a sandboxed preview, the desktop shell or the mobile shell. */
type Target = 'web' | 'artifact' | 'desktop' | 'mobile';
const TARGET = (
  ['web', 'artifact', 'desktop', 'mobile'].includes(process.env.SIMOOM_TARGET ?? '') ? process.env.SIMOOM_TARGET : 'web'
) as Target;
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * Content Security Policy shipped inside the page, so it also applies on static hosting that cannot send headers.
 * Scripts and styles only from the app itself; WebAssembly for the chess engine; sockets for relays and game servers.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://api.github.com wss: ws://localhost:* ws://127.0.0.1:* data: blob:",
  "media-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "manifest-src 'self'",
].join('; ');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const sha = (parts: (string | Buffer)[]) => {
  const h = createHash('sha256');
  for (const p of parts) h.update(p);
  return h.digest('hex').slice(0, 16);
};

function page(): Plugin {
  return {
    name: 'simoom-page',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        if (TARGET === 'artifact') return html.replace(/\s*<link rel="manifest"[^>]*>/, '');
        const charset = /<meta charset="utf-8"\s*\/?>/i;
        if (!charset.test(html)) throw new Error('index.html: <meta charset="utf-8"> not found, cannot place the Content-Security-Policy');
        return html.replace(charset, (m) => `${m}\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
      },
    },
  };
}

/** Writes version.json and, for the website, the service worker that keeps the game playable offline and hands over updates. */
function offline(): Plugin {
  let outDir = 'dist';
  return {
    name: 'simoom-offline',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const files = walk(outDir)
        .map((f) => relative(outDir, f).split(sep).join('/'))
        .filter((f) => f !== 'sw.js' && f !== 'version.json')
        .sort();
      const heavy = files.filter((f) => /^(models|engine|data)\//.test(f));
      const assets = sha(heavy.map((f) => readFileSync(join(outDir, f))));
      // The shell is everything the first screen needs; big scene files and font slices are cached as they are used.
      const shell = [
        './',
        ...files.filter(
          (f) =>
            /^assets\/.*\.(js|css)$/.test(f) ||
            /^assets\/simoom-chess.*\.woff2$/.test(f) ||
            /^(manifest\.webmanifest|icon[^/]*\.(svg|png))$/.test(f),
        ),
      ];
      const build = sha([
        pkg.version,
        assets,
        ...files.filter((f) => !heavy.includes(f)).map((f) => f + ':' + sha([readFileSync(join(outDir, f))])),
      ]);
      writeFileSync(join(outDir, 'version.json'), JSON.stringify({ version: pkg.version, build, target: TARGET }) + '\n');
      // A build without its policy must never ship: check the page that was actually written.
      const policy = readFileSync(join(outDir, 'index.html'), 'utf8').includes('http-equiv="Content-Security-Policy"');
      if (policy !== (TARGET !== 'artifact'))
        throw new Error(`index.html ${policy ? 'has' : 'is missing'} the Content-Security-Policy for target "${TARGET}"`);
      if (TARGET !== 'web') return;
      const sw = readFileSync(new URL('./scripts/sw.template.js', import.meta.url), 'utf8')
        .replace('__BUILD__', build)
        .replace('__ASSETS__', assets)
        .replace('__FILES__', JSON.stringify(shell))
        .replace('__WARM__', JSON.stringify(heavy));
      writeFileSync(join(outDir, 'sw.js'), sw);
    },
  };
}

export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(pkg.version), __TARGET__: JSON.stringify(TARGET) },
  plugins: [page(), offline()],
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500, modulePreload: { polyfill: false }, sourcemap: false },
  server: { port: 5173, proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } } },
});
