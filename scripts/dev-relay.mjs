// A tiny Nostr relay for testing peer-to-peer play on one machine, with no outside network.
//   node scripts/dev-relay.mjs [port]
// then, in each browser's console:  localStorage.setItem('simoom.dev.relays', '["ws://localhost:7447"]')
// It only forwards events to matching live subscriptions; nothing is stored or verified. Do not expose it to the internet.
import { WebSocketServer } from 'ws';

const port = Number(process.argv[2] ?? process.env.PORT ?? 7447);
const wss = new WebSocketServer({ port, host: '127.0.0.1', maxPayload: 256 * 1024 });
const subs = new Map(); // socket -> Map(subscription id -> filters)

const matches = (f, e) =>
  (!f.ids || f.ids.includes(e.id)) &&
  (!f.authors || f.authors.includes(e.pubkey)) &&
  (!f.kinds || f.kinds.includes(e.kind)) &&
  (f.since === undefined || e.created_at >= f.since) &&
  (f.until === undefined || e.created_at <= f.until) &&
  Object.entries(f).every(
    ([k, want]) => !k.startsWith('#') || (Array.isArray(want) && e.tags?.some((t) => t[0] === k.slice(1) && want.includes(t[1]))),
  );

wss.on('connection', (ws) => {
  subs.set(ws, new Map());
  ws.on('close', () => subs.delete(ws));
  ws.on('error', () => {});
  ws.on('message', (raw) => {
    let m;
    try {
      m = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!Array.isArray(m)) return;
    if (m[0] === 'REQ' && typeof m[1] === 'string') {
      subs.get(ws)?.set(
        m[1],
        m.slice(2).filter((f) => f && typeof f === 'object'),
      );
      ws.send(JSON.stringify(['EOSE', m[1]]));
    } else if (m[0] === 'CLOSE') subs.get(ws)?.delete(m[1]);
    else if (m[0] === 'EVENT' && m[1] && typeof m[1] === 'object') {
      const e = m[1];
      ws.send(JSON.stringify(['OK', e.id, true, '']));
      for (const [peer, list] of subs)
        for (const [id, filters] of list)
          if (peer.readyState === 1 && filters.some((f) => matches(f, e))) peer.send(JSON.stringify(['EVENT', id, e]));
    }
  });
});
console.log(`dev relay on ws://127.0.0.1:${port}`);
