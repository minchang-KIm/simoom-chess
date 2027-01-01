import type { JsonValue } from 'trystero';
import { store } from '../core/store.ts';

/** Every build of this protocol generation shares one application namespace on the public relays. */
const APP_ID = 'minchang-kim.github.io/simoom-chess';

export interface Mesh {
  self: { peer: string; user: string };
  onJoin(cb: (peer: string, user: string) => void): void;
  onLeave(cb: (peer: string) => void): void;
  onMsg(cb: (data: unknown, peer: string, user: string) => void): void;
  onError(cb: (code: string) => void): void;
  send(data: Record<string, unknown>, peer?: string): Promise<void>;
  ping(peer: string): Promise<number>;
  relays(): number;
  leave(): Promise<void>;
}

/** Test hook: point signalling at relays of our own. Read from storage, never from the URL. */
function devRelays(): string[] | null {
  const v = store.get<unknown>('dev.relays');
  return Array.isArray(v) && v.length && v.every((u) => typeof u === 'string' && /^wss?:\/\//.test(u)) ? (v as string[]) : null;
}

/**
 * Join a room of directly connected browsers. Peers find each other through public Nostr relays
 * (encrypted connection offers only); everything after that travels over WebRTC between the two browsers.
 */
export async function openMesh(roomId: string, password?: string): Promise<Mesh> {
  const T = await import('trystero');
  const dev = devRelays();
  const base = {
    appId: APP_ID,
    relayConfig: dev ? { urls: dev, warnOnRelayFailure: false } : { redundancy: 6, warnOnRelayFailure: false },
    ...(password ? { password } : {}),
  };
  const join: ((p: string, u: string) => void)[] = [],
    left: ((p: string) => void)[] = [],
    msg: ((d: unknown, p: string, u: string) => void)[] = [],
    err: ((c: string) => void)[] = [];
  let retried = false;
  let room = T.joinRoom(base, roomId);
  let act = room.makeAction<JsonValue>('m');
  const bind = () => {
    room.onPeerJoin(({ peerId, userId }) => join.forEach((f) => f(peerId, userId)));
    room.onPeerLeave(({ peerId }) => left.forEach((f) => f(peerId)));
    act.onMessage((data, ctx) => msg.forEach((f) => f(data, ctx.peerId, ctx.userId)));
    room.onError((e) => {
      if (e.code === 'identity-failed' && !retried) {
        // Storage for the persistent identity is unavailable (private window): fall back to a throwaway one.
        retried = true;
        void room.leave().then(() => {
          room = T.joinRoom({ ...base, identity: 'none' }, roomId);
          act = room.makeAction<JsonValue>('m');
          bind();
        });
        return;
      }
      err.forEach((f) => f(e.code));
    });
  };
  bind();
  let self = { peer: '', user: '' };
  try {
    const s = await room.getSelf();
    self = { peer: s.peerId, user: s.userId };
  } catch {
    /* reported through onError */
  }
  return {
    self,
    onJoin: (cb) => {
      join.push(cb);
      for (const [p, i] of Object.entries(room.getPeers())) cb(p, i.userId);
    },
    onLeave: (cb) => {
      left.push(cb);
    },
    onMsg: (cb) => {
      msg.push(cb);
    },
    onError: (cb) => {
      err.push(cb);
    },
    send: (data, peer) => act.send(data as JsonValue, peer ? { target: peer } : undefined).catch(() => {}),
    ping: (peer) => room.ping(peer).catch(() => 0),
    relays: () => {
      try {
        return Object.values(T.getRelaySockets()).filter((s) => s.readyState === 1).length;
      } catch {
        return 0;
      }
    },
    leave: () => room.leave().catch(() => {}),
  };
}
