/** Opening names from the Lichess chess-openings dataset (CC0), keyed by piece placement, side to move and castling rights. */
let table: Record<string, string> | null = null;
let loading: Promise<void> | null = null;

const key = (fen: string) => fen.split(' ').slice(0, 3).join(' ');

export function loadOpenings(): Promise<void> {
  return (loading ??= fetch(`${import.meta.env.BASE_URL}data/openings.json`)
    .then((r) => (r.ok ? r.json() : {}))
    .then((j) => {
      table = j && typeof j === 'object' ? (j as Record<string, string>) : {};
    })
    .catch(() => {
      table = {};
    }));
}
export const openingsReady = () => table !== null;
/** "ECO Name" for a known book position, or null. */
export function opening(fen: string): string | null {
  const v = table?.[key(fen)];
  return typeof v === 'string' ? v : null;
}
export const isBook = (fen: string) => opening(fen) !== null;
