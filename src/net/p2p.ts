import { tabStore } from '../core/store.ts';
import { openMesh, type Mesh } from './mesh.ts';
import { Matcher, PeerGame, PROTO, TCS, genCode, normCode, type Saved } from './peergame.ts';
import type { Link, LinkEvents, Side } from './link.ts';
import { freeSeat, holdSeat, p2pSeat, seatTaken } from './seat.ts';

interface Resume {
  code: string;
  oppUser: string;
  game: Saved;
  at: number;
}
const PAIR_TIMEOUT = 25000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Room codes double as the room password, so they come from the system random source. */
const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/** Online play with no game server: matchmaking in a public lobby room, then a private two-seat room per game. */
export class P2PLink implements Link {
  readonly kind = 'p2p';
  private ev: LinkEvents;
  private mesh?: Mesh;
  private game?: PeerGame;
  private matcher?: Matcher;
  private opp: { peer: string; user: string } | null = null;
  private refused = new Set<string>();
  private code = '';
  private name = '';
  private tc = '5+3';
  private mode: 'idle' | 'quick' | 'room' | 'join' = 'idle';
  private run = 0;
  private timer = 0;
  private deadline = 0;
  private rtt = 0;
  private pingAt = 0;
  private savedAt = 0;
  constructor(ev: LinkEvents) {
    this.ev = ev;
  }

  private async close() {
    this.run++;
    clearInterval(this.timer);
    const m = this.mesh;
    this.mesh = undefined;
    this.matcher = undefined;
    this.opp = null;
    this.refused.clear();
    freeSeat();
    if (m) await m.leave();
  }
  private fail(code: Parameters<LinkEvents['error']>[0]) {
    void this.close();
    this.game = undefined;
    this.mode = 'idle';
    this.ev.error(code);
  }
  private async open(room: string, password?: string): Promise<{ mesh: Mesh; run: number } | null> {
    const run = this.run;
    let mesh: Mesh;
    try {
      mesh = await openMesh(room, password);
    } catch {
      if (run === this.run) this.fail(navigator.onLine === false ? 'offline' : 'blocked');
      return null;
    }
    if (run !== this.run) {
      void mesh.leave();
      return null;
    }
    this.mesh = mesh;
    mesh.onError((c) => {
      if (run !== this.run) return;
      if (c === 'relay-failed') this.fail(navigator.onLine === false ? 'offline' : 'relay');
      else if (c === 'peer-connect-failed' && !this.opp) this.ev.error('nat');
    });
    return { mesh, run };
  }
  private status() {
    const relays = this.mesh?.relays() ?? 0;
    if (this.mode === 'quick') this.ev.status({ kind: 'search', tc: this.tc, relays });
    else if (this.mode === 'room') this.ev.status({ kind: 'room', code: this.code, relays });
    else if (this.mode === 'join') this.ev.status({ kind: 'join', code: this.code, relays });
  }

  // ---- matchmaking
  quick(tc: string, name: string) {
    void this.lobby(tc in TCS ? tc : '5+3', name);
  }
  private async lobby(tc: string, name: string) {
    await this.close();
    this.tc = tc;
    this.name = name;
    this.mode = 'quick';
    this.game = undefined;
    this.ev.status({ kind: 'connect' });
    const o = await this.open(`q${PROTO}:${tc}`);
    if (!o) return;
    const { mesh, run } = o;
    const matcher = (this.matcher = new Matcher(
      mesh.self.peer,
      (p, m) => void mesh.send(m, p),
      (m) => void this.paired(m.code, m.host, run),
      Date.now,
      () => genCode(rnd, 12),
    ));
    mesh.onJoin((p) => matcher.join(p));
    mesh.onLeave((p) => matcher.leave(p));
    mesh.onMsg((d, p) => matcher.receive(p, d));
    this.timer = window.setInterval(() => {
      matcher.tick();
      this.status();
    }, 1000);
    this.status();
  }
  private async paired(code: string, host: boolean, run: number) {
    if (run !== this.run) return;
    await sleep(350); // let the answer leave before the lobby connection closes
    if (run !== this.run) return;
    await this.enter(code, host, 'r', true);
  }

  // ---- rooms
  create(tc: string, name: string, color: Side | 'r') {
    this.tc = tc in TCS ? tc : '5+3';
    this.name = name;
    void this.enter(genCode(rnd), true, color, false);
  }
  join(code: string, name: string) {
    this.name = name;
    const c = normCode(code);
    if (c.length < 6) return this.ev.error('no-room');
    void seatTaken(p2pSeat(c, false)).then((taken) => (taken ? this.ev.error('elsewhere') : this.enter(c, false, 'r', false)));
  }
  async resume() {
    const r = tabStore.get<Resume>('online.p2p');
    if (!r || typeof r.code !== 'string' || !r.game || r.game.over || Date.now() - r.at > 2 * 3600e3) {
      tabStore.del('online.p2p');
      return false;
    }
    this.name = r.game.name;
    this.tc = r.game.tc;
    await this.enter(normCode(r.code), r.game.host, r.game.color, false, r);
    return true;
  }
  private save() {
    const g = this.game;
    if (!g?.started || !this.opp) return;
    this.savedAt = Date.now();
    if (g.over) tabStore.del('online.p2p');
    else tabStore.set('online.p2p', { code: this.code, oppUser: this.opp.user, game: g.snapshot(), at: this.savedAt } satisfies Resume);
  }
  private async enter(code: string, host: boolean, color: Side | 'r', fromLobby: boolean, resume?: Resume) {
    await this.close();
    this.code = code;
    this.mode = fromLobby ? 'quick' : host ? 'room' : 'join';
    if (!fromLobby && !resume) this.ev.status({ kind: 'connect' });
    const o = await this.open(`g${PROTO}:${code}`, code);
    if (!o) return;
    const { mesh, run } = o;
    const ev = this.ev;
    holdSeat(p2pSeat(code, host));
    const game = (this.game = new PeerGame({
      host,
      name: this.name,
      tc: this.tc,
      color,
      send: (m) => {
        if (this.opp) void mesh.send(m, this.opp.peer);
      },
      on: {
        start: (i) => {
          this.mode = 'idle';
          this.deadline = 0;
          this.save();
          ev.start({ ...i, code });
        },
        move: (m) => {
          this.save();
          ev.move(m);
        },
        clock: (c) => {
          this.save();
          ev.clock(c);
        },
        end: (e) => {
          tabStore.del('online.p2p');
          ev.end(e);
        },
        draw: () => ev.draw(),
        nodraw: () => ev.nodraw(),
        rematch: () => ev.rematch(),
        peer: (on) => ev.peer(on),
      },
    }));
    let knownUser = '';
    if (resume) {
      game.restore(resume.game);
      knownUser = resume.oppUser;
      ev.start({
        color: game.me,
        tc: game.tc,
        moves: [...game.moves],
        clock: game.clockNow(),
        names: game.me === 'w' ? { w: game.name, b: game.opp } : { w: game.opp, b: game.name },
        over: null,
        resumed: true,
        code,
      });
      ev.peer(false);
    }
    this.deadline = fromLobby ? Date.now() + PAIR_TIMEOUT : 0;

    mesh.onJoin((peer, user) => {
      if (run !== this.run) return;
      // The seat belongs to the first arrival; after a drop only the same verified user may take it back.
      if (!this.opp && (!knownUser || user === knownUser)) {
        this.opp = { peer, user };
        knownUser = user;
        game.connected();
        this.save();
        return;
      }
      // The same verified player on a new connection (reload, network change): hand the seat over at once,
      // without waiting for the old connection to time out.
      if (this.opp && user === this.opp.user) {
        if (peer === this.opp.peer && game.peerOn) return;
        this.opp = { peer, user };
        game.connected();
        this.save();
        return;
      }
      if (this.opp?.peer !== peer && !this.refused.has(peer)) {
        this.refused.add(peer);
        void mesh.send({ t: 'full' }, peer);
      }
    });
    mesh.onLeave((peer) => {
      if (run === this.run && this.opp?.peer === peer) {
        game.disconnected();
        if (!game.started) this.opp = null;
      }
    });
    mesh.onMsg((data, peer) => {
      if (run !== this.run || this.opp?.peer !== peer) return;
      if ((data as { t?: unknown } | null)?.t === 'full') {
        if (!game.started) this.fail('full');
        return;
      }
      game.receive(data);
      if (game.started) this.save();
    });
    this.timer = window.setInterval(() => {
      if (run !== this.run) return;
      game.tick();
      if (!game.started) {
        this.status();
        if (this.deadline && Date.now() > this.deadline) void this.lobby(this.tc, this.name); // the other side never arrived: search again
      } else if (this.opp && game.peerOn && Date.now() - this.pingAt > 6000) {
        this.pingAt = Date.now();
        void mesh.ping(this.opp.peer).then((ms) => {
          this.rtt = ms;
        });
      }
      // Keep the saved game's timestamp current: after a reload, a recent one is resumed without asking.
      if (game.started && !game.over && Date.now() - this.savedAt > 5000) this.save();
    }, 250);
    this.status();
  }

  cancel() {
    this.mode = 'idle';
    this.game = undefined;
    freeSeat();
    void this.close();
  }
  move(uci: string) {
    if (this.game?.move(uci)) this.save();
  }
  resign() {
    this.game?.resign();
  }
  draw() {
    this.game?.draw();
  }
  nodraw() {
    this.game?.declineDraw();
  }
  rematch() {
    this.game?.rematch();
  }
  leave() {
    const g = this.game;
    if (g?.started && !g.over) g.resign();
    g?.leave();
    tabStore.del('online.p2p');
    freeSeat();
    this.mode = 'idle';
    this.game = undefined;
    void sleep(200).then(() => this.close());
  }
  lag() {
    return this.rtt;
  }
}
