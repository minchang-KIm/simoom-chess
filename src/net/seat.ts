/**
 * One browser can have the game open in several tabs, and they all see the same saved online game.
 * A seat in a game belongs to one tab at a time: the tab playing it holds a Web Lock named after the seat, and any
 * other tab that finds the saved game leaves it alone. The lock goes away with the tab, so a reload or a reopened
 * tab takes its seat back. Where Web Locks are missing nothing is guarded.
 */
const NAME = 'simoom.seat.';
let held = '';
let ctl: AbortController | null = null;

const manager = (): LockManager | null => {
  try {
    return navigator.locks ?? null;
  } catch {
    return null;
  }
};

export const p2pSeat = (code: string, host: boolean) => `p2p:${code}:${host ? 'h' : 'g'}`;
export const serverSeat = (token: string) => `srv:${token.slice(0, 16)}`;

/** Mark a seat as played in this tab, until freeSeat() or until the tab goes away. */
export function holdSeat(id: string) {
  if (id === held) return;
  freeSeat();
  const locks = manager();
  if (!locks) return;
  held = id;
  const c = (ctl = new AbortController());
  // The request waits its turn: a lock this tab let go of a moment ago may not be released yet.
  void locks
    .request(
      NAME + id,
      { signal: c.signal },
      () =>
        new Promise<void>((done) => {
          if (c.signal.aborted) done();
          else c.signal.addEventListener('abort', () => done(), { once: true });
        }),
    )
    .catch(() => {});
}
export function freeSeat() {
  held = '';
  ctl?.abort();
  ctl = null;
}
/** True when another tab of this browser is playing that seat right now. */
export async function seatTaken(id: string): Promise<boolean> {
  const locks = manager();
  if (!locks || id === held) return false;
  try {
    const q = await locks.query();
    return !!q.held?.some((l) => l.name === NAME + id);
  } catch {
    return false;
  }
}
