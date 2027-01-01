import type { Clock, Outcome, Side, StartInfo } from './peergame.ts';

export type LinkStatus =
  | { kind: 'connect' }
  | { kind: 'search'; tc: string; relays: number }
  | { kind: 'room'; code: string; relays: number }
  | { kind: 'join'; code: string; relays: number };
/** Error codes the interface knows how to explain. */
export type LinkError = 'offline' | 'blocked' | 'relay' | 'nat' | 'full' | 'no-room' | 'bad-tc' | 'gone' | 'version' | 'elsewhere';

export interface LinkEvents {
  status(s: LinkStatus): void;
  start(i: StartInfo & { code: string }): void;
  move(m: { uci: string; n: number; clock: Clock }): void;
  clock(c: Clock): void;
  end(e: Outcome & { clock: Clock }): void;
  peer(on: boolean): void;
  draw(): void;
  nodraw(): void;
  rematch(): void;
  error(code: LinkError): void;
}

/** One online game connection. Implemented by the dedicated server client and by the peer-to-peer client. */
export interface Link {
  readonly kind: 'p2p' | 'server';
  quick(tc: string, name: string): void;
  create(tc: string, name: string, color: Side | 'r'): void;
  join(code: string, name: string): void;
  /** Try to pick up an interrupted game. Resolves false when there is nothing to resume. */
  resume(): Promise<boolean>;
  cancel(): void;
  move(uci: string): void;
  resign(): void;
  draw(): void;
  nodraw(): void;
  rematch(): void;
  leave(): void;
  lag(): number;
}
export type { Clock, Outcome, Side, StartInfo };
