export interface NetEvents { [t: string]: (m: any) => void }
/** JSON-over-WebSocket client with automatic resume of an interrupted game. */
export class Net {
  private ws?: WebSocket; private token = ''; private closed = true; private tries = 0; private hb = 0; lag = 0;
  constructor(private url: () => string, private on: NetEvents) {}
  get open() { return this.ws?.readyState === 1; }
  connect(): Promise<void> { this.closed = false; if (this.open) return Promise.resolve(); return new Promise((ok, no) => { let ws: WebSocket; try { ws = new WebSocket(this.url()); } catch (e) { no(e); return; } const to = setTimeout(() => ws.close(), 6000); this.ws = ws; ws.onopen = () => { clearTimeout(to); this.tries = 0; clearInterval(this.hb); this.hb = window.setInterval(() => this.send({ t: 'ping', at: performance.now() }), 8000); if (this.token) this.send({ t: 'resume', token: this.token }); ok(); }; ws.onerror = () => no(new Error('offline')); ws.onclose = () => { clearTimeout(to); clearInterval(this.hb); if (this.ws !== ws) return; no(new Error('offline')); if (!this.closed && this.token) { this.on.link?.({ up: false }); if (this.tries++ < 20) setTimeout(() => { if (!this.closed) this.connect().catch(() => {}); }, Math.min(1000 * this.tries, 5000)); } }; ws.onmessage = (e) => { let m: any; try { m = JSON.parse(e.data); } catch { return; } if (m.t === 'pong') { this.lag = performance.now() - m.at; return; } if (m.t === 'start') this.token = m.token; this.on[m.t]?.(m); }; }); }
  send(m: object) { if (this.open) this.ws!.send(JSON.stringify(m)); }
  /** forget the finished game but keep the socket */
  done() { this.token = ''; }
  close() { this.closed = true; this.token = ''; clearInterval(this.hb); this.ws?.close(); this.ws = undefined; }
}
