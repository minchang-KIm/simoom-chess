import http from 'node:http';
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Hub } from './rooms.mjs';

/**
 * Static host for the built game plus the authoritative game server on /ws.
 * Environment: PORT, HOST, ALLOWED_ORIGINS (comma list, or *), TRUST_PROXY=1, MAX_CONN, MAX_CONN_PER_IP.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const port = +(process.env.PORT || 8787);
const maxConn = +(process.env.MAX_CONN || 2000),
  maxPerIp = +(process.env.MAX_CONN_PER_IP || 8);
const trustProxy = process.env.TRUST_PROXY === '1';
const extraOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const APP_ORIGINS = ['app://simoom', 'https://localhost', 'capacitor://localhost', 'https://minchang-kim.github.io'];
const hub = new Hub();

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const SECURITY = {
  // Lets the game notice that this host also referees online games (see ownServer in src/app/online.ts).
  'x-simoom-server': 'ws',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'content-security-policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://api.github.com wss: ws://localhost:* ws://127.0.0.1:* data: blob:; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'",
};

const srv = http.createServer(async (req, res) => {
  // Behind a TLS-terminating proxy, tell browsers to keep using HTTPS.
  const hsts = trustProxy && req.headers['x-forwarded-proto'] === 'https' ? { 'strict-transport-security': 'max-age=15552000' } : {};
  const send = (code, body = '', headers = {}) => {
    res.writeHead(code, { ...SECURITY, ...hsts, ...headers });
    res.end(body);
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, '', { allow: 'GET, HEAD' });
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    return send(400);
  }
  if (pathname === '/health') return send(200, 'ok', { 'content-type': 'text/plain', 'cache-control': 'no-store' });
  if (pathname.includes('\0')) return send(400);
  let file = path.join(root, pathname);
  if (file !== root && !file.startsWith(root + path.sep)) return send(403);
  try {
    let st = await fs.stat(file);
    if (st.isDirectory()) {
      file = path.join(file, 'index.html');
      st = await fs.stat(file);
    }
    if (!st.isFile()) return send(404, 'not found');
    const real = await fs.realpath(file);
    if (!real.startsWith(root + path.sep)) return send(403);
    const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const hashed = file.includes(`${path.sep}assets${path.sep}`);
    const head = {
      'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'content-length': st.size,
      etag,
      'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (req.headers['if-none-match'] === etag) return send(304, '', head);
    res.writeHead(200, { ...SECURITY, ...hsts, ...head });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res);
  } catch {
    send(404, 'not found');
  }
});
srv.headersTimeout = 15000;
srv.requestTimeout = 30000;

const ipOf = (req) =>
  (trustProxy &&
    String(req.headers['x-forwarded-for'] || '')
      .split(',')[0]
      .trim()) ||
  req.socket.remoteAddress ||
  '?';
/** Browsers send Origin; only our own pages and the packaged apps may open a game socket. Non-browser clients can forge it, so this guards users, not the server. */
function originAllowed(req) {
  const o = req.headers.origin;
  if (!o || extraOrigins.includes('*')) return true;
  if (extraOrigins.includes(o) || APP_ORIGINS.includes(o)) return true;
  try {
    const u = new URL(o);
    return u.host === req.headers.host || ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  } catch {
    return false;
  }
}
const perIp = new Map();
const wss = new WebSocketServer({
  server: srv,
  path: '/ws',
  maxPayload: 2048,
  perMessageDeflate: false,
  verifyClient: ({ req }, done) => {
    if (!originAllowed(req)) return done(false, 403, 'origin');
    if (wss.clients.size >= maxConn || (perIp.get(ipOf(req)) ?? 0) >= maxPerIp) return done(false, 429, 'busy');
    done(true);
  },
});
wss.on('connection', (ws, req) => {
  const ip = ipOf(req);
  perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
  const p = {
    send: (m) => {
      if (ws.readyState === 1 && ws.bufferedAmount < 1 << 20) ws.send(JSON.stringify(m));
    },
  };
  let budget = 40;
  const refill = setInterval(() => {
    budget = Math.min(40, budget + 10);
  }, 1000);
  ws.alive = true;
  ws.on('pong', () => {
    ws.alive = true;
  });
  ws.on('message', (data, binary) => {
    if (binary || --budget < 0) return ws.close(1008, 'policy');
    let m;
    try {
      m = JSON.parse(data.toString());
    } catch {
      return;
    }
    try {
      hub.handle(p, m);
    } catch (e) {
      console.error('handler error', e);
    }
  });
  ws.on('error', () => {});
  ws.on('close', () => {
    clearInterval(refill);
    const n = (perIp.get(ip) ?? 1) - 1;
    if (n > 0) perIp.set(ip, n);
    else perIp.delete(ip);
    hub.drop(p);
  });
});
const sweep = setInterval(() => hub.sweep(), 250);
const beat = setInterval(() => {
  for (const w of wss.clients) {
    if (!w.alive) {
      w.terminate();
      continue;
    }
    w.alive = false;
    w.ping();
  }
}, 15000);

srv.listen(port, process.env.HOST || '0.0.0.0', () => console.log(`simoom server listening on :${port}`));
for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, () => {
    clearInterval(sweep);
    clearInterval(beat);
    for (const w of wss.clients) w.close(1001, 'shutdown');
    srv.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
