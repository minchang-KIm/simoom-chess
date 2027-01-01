import { tabStore } from '../core/store.ts';
import type { Link, LinkEvents, LinkError, Side } from './link.ts';
import { freeSeat, holdSeat, serverSeat } from './seat.ts';

type Msg = Record<string, unknown> & { t: string };
const ERRORS: LinkError[] = ['no-room', 'bad-tc', 'full'];

/** Client for the bundled authoritative game server (server/index.mjs): JSON over one WebSocket, with automatic resume. */
export class ServerLink implements Link {
  readonly kind = 'server';
  private ws?: WebSocket;
  private token = '';
  private closed = true;
  private tries = 0;
  private beat = 0;
  private rtt = 0;
  private code = '';
  private url: string;
  private ev: LinkEvents;
  constructor(url: string, ev: LinkEvents) {
    this.url = url;
    this.ev = ev;
    const saved = tabStore.get<{ token: string; url: string }>('online.server');
    this.token = saved?.url === url && typeof saved.token === 'string' ? saved.token : '';
  }

  private get open() {
    return this.ws?.readyState === 1;
  }
  private connect(): Promise<void> {
    this.closed = false;
    if (this.open) return Promise.resolve();
    return new Promise((ok, no) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(this.url);
      } catch {
        no(new Error('offline'));
        return;
      }
      const timer = setTimeout(() => ws.close(), 7000);
      this.ws = ws;
      ws.onopen = () => {
        clearTimeout(timer);
        this.tries = 0;
        clearInterval(this.beat);
        this.beat = window.setInterval(() => this.send({ t: 'ping', at: performance.now() }), 8000);
        ok();
      };
      ws.onerror = () => no(new Error('offline'));
      ws.onclose = () => {
        clearTimeout(timer);
        clearInterval(this.beat);
        if (this.ws !== ws) return;
        no(new Error('offline'));
        if (this.closed || !this.token) return;
        this.ev.peer(false);
        if (this.tries++ < 30)
          setTimeout(
            () => {
              if (!this.closed)
                this.connect()
                  .then(() => this.send({ t: 'resume', token: this.token }))
                  .catch(() => {});
            },
            Math.min(1000 * this.tries, 5000),
          );
      };
      ws.onmessage = (e) => {
        let m: Msg;
        try {
          m = JSON.parse(String(e.data));
        } catch {
          return;
        }
        if (m && typeof m.t === 'string') this.handle(m);
      };
    });
  }
  private send(m: Msg) {
    if (this.open) this.ws!.send(JSON.stringify(m));
  }
  private async say(m: Msg) {
    try {
      await this.connect();
      this.send(m);
    } catch {
      this.ev.error('offline');
    }
  }

  private handle(m: Msg) {
    const ev = this.ev;
    switch (m.t) {
      case 'pong':
        this.rtt = performance.now() - (m.at as number);
        return;
      case 'wait':
        return ev.status({ kind: 'search', tc: String(m.tc), relays: 1 });
      case 'room':
        this.code = String(m.code);
        return ev.status({ kind: 'room', code: this.code, relays: 1 });
      case 'start': {
        this.token = String(m.token);
        this.code = String(m.code ?? this.code);
        tabStore.set('online.server', { token: this.token, url: this.url });
        holdSeat(serverSeat(this.token));
        const over = m.over as { res: Side | 'd'; why: string } | null;
        ev.peer(true);
        return ev.start({
          color: m.color as Side,
          tc: String(m.tc),
          moves: m.moves as string[],
          clock: m.clock as { w: number; b: number },
          names: { w: String(m.white), b: String(m.black) },
          over: over ?? null,
          resumed: !!m.resumed,
          code: this.code,
        });
      }
      case 'move':
        return ev.move({ uci: String(m.uci), n: m.n as number, clock: m.clock as { w: number; b: number } });
      case 'end':
        tabStore.del('online.server');
        return ev.end({ res: m.res as Side | 'd', why: String(m.why), clock: m.clock as { w: number; b: number } });
      case 'peer':
        return ev.peer(!!m.on);
      case 'draw':
        return ev.draw();
      case 'nodraw':
        return ev.nodraw();
      case 'rematch':
        return ev.rematch();
      case 'gone':
        this.token = '';
        tabStore.del('online.server');
        freeSeat();
        return ev.error('gone');
      case 'error':
        return ev.error(ERRORS.includes(m.code as LinkError) ? (m.code as LinkError) : 'offline');
    }
  }

  quick(tc: string, name: string) {
    void this.say({ t: 'queue', tc, name });
  }
  create(tc: string, name: string, color: Side | 'r') {
    void this.say({ t: 'create', tc, name, color });
  }
  join(code: string, name: string) {
    void this.say({ t: 'join', code, name });
  }
  async resume() {
    if (!this.token) return false;
    try {
      await this.connect();
      this.send({ t: 'resume', token: this.token });
      return true;
    } catch {
      return false;
    }
  }
  cancel() {
    this.send({ t: 'cancel' });
  }
  move(uci: string) {
    this.send({ t: 'move', uci });
  }
  resign() {
    this.send({ t: 'resign' });
  }
  draw() {
    this.send({ t: 'draw' });
  }
  nodraw() {
    this.send({ t: 'nodraw' });
  }
  rematch() {
    this.send({ t: 'rematch' });
  }
  leave() {
    this.send({ t: 'leave' });
    this.closed = true;
    this.token = '';
    tabStore.del('online.server');
    freeSeat();
    clearInterval(this.beat);
    this.ws?.close();
    this.ws = undefined;
  }
  lag() {
    return this.rtt;
  }
}
