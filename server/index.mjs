import http from 'node:http'; import { createReadStream, existsSync, statSync } from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws'; import { Hub } from './rooms.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist'), port = +(process.env.PORT || 8787), hub = new Hub();
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };
const srv = http.createServer((q, s) => {
  if (q.url === '/health') return s.end('ok'); let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { s.writeHead(400); return s.end(); }
  let f = path.join(root, p); if (f !== root && !f.startsWith(root + path.sep)) { s.writeHead(403); return s.end(); } if (existsSync(f) && statSync(f).isDirectory()) f = path.join(f, 'index.html'); if (!existsSync(f)) { s.writeHead(404); return s.end('not found'); }
  s.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': f.includes(`${path.sep}assets${path.sep}`) ? 'public,max-age=31536000,immutable' : 'no-cache' }); createReadStream(f).pipe(s);
});
const wss = new WebSocketServer({ server: srv, path: '/ws', maxPayload: 2048 });
wss.on('connection', (ws) => {
  const p = { send: (m) => ws.readyState === 1 && ws.send(JSON.stringify(m)) }; let budget = 40; const refill = setInterval(() => { budget = Math.min(40, budget + 10); }, 1000); ws.alive = true;
  ws.on('pong', () => { ws.alive = true; }); ws.on('message', (d) => { if (--budget < 0) return ws.close(1008, 'rate'); let m; try { m = JSON.parse(d); } catch { return; } try { hub.handle(p, m); } catch (e) { console.error(e); } }); ws.on('error', () => {}); ws.on('close', () => { clearInterval(refill); hub.drop(p); });
});
setInterval(() => hub.sweep(), 250); setInterval(() => { for (const w of wss.clients) { if (!w.alive) { w.terminate(); continue; } w.alive = false; w.ping(); } }, 15000);
srv.listen(port, () => console.log(`simoom server on :${port}`));
