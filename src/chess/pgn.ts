import { Tree, START, type Node, type Ev } from './tree.ts';

const ROSTER = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
const NAG_OF: Record<string, number> = { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 };
export const NAG_TEXT: Record<number, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!' };

const clkText = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const evText = (e: Ev) => (e.mate !== null ? `#${e.mate}` : (e.cp / 100).toFixed(2));

/** Serialise a tree to PGN with variations, comments, NAGs, clock and eval annotations. */
export function toPgn(tree: Tree, opt: { evals?: boolean; clocks?: boolean } = {}): string {
  const h: Record<string, string> = {
    Event: '?',
    Site: '?',
    Date: '????.??.??',
    Round: '?',
    White: '?',
    Black: '?',
    Result: '*',
    ...tree.headers,
  };
  if (tree.root.fen !== START) {
    h.SetUp = '1';
    h.FEN = tree.root.fen;
  }
  const keys = [...ROSTER, ...Object.keys(h).filter((k) => !ROSTER.includes(k))];
  const head = keys.map((k) => `[${k} "${String(h[k]).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`).join('\n');

  const out: string[] = [];
  const note = (n: Node) => {
    const bits: string[] = [];
    if (opt.evals !== false && n.ev) bits.push(`[%eval ${evText(n.ev)}]`);
    if (opt.clocks !== false && n.clk !== undefined) bits.push(`[%clk ${clkText(n.clk)}]`);
    if (n.comment) bits.push(n.comment.replace(/[{}]/g, ''));
    return bits.length ? `{${bits.join(' ')}}` : '';
  };
  const line = (first: Node) => {
    let force = true;
    for (let n: Node | undefined = first; n; n = n.children[0]) {
      const mv = n.mv!,
        num = Math.floor((n.ply + 1) / 2);
      if (mv.color === 'w') out.push(`${num}.`);
      else if (force) out.push(`${num}...`);
      out.push(mv.san);
      for (const g of n.nags ?? []) out.push(`$${g}`);
      const c = note(n);
      force = !!c;
      if (c) out.push(c);
      const sibs: Node[] = n.parent!.children;
      if (sibs[0] === n && sibs.length > 1) {
        for (const v of sibs.slice(1)) {
          out.push('(');
          line(v);
          out.push(')');
        }
        force = true;
      }
    }
  };
  if (tree.root.comment) out.push(`{${tree.root.comment.replace(/[{}]/g, '')}}`);
  if (tree.root.children[0]) line(tree.root.children[0]);
  out.push(h.Result);

  const rows: string[] = [];
  let cur = '';
  for (const tok of out) {
    const glue = cur === '' || tok === ')' || cur.endsWith('(') ? '' : ' ';
    if ((cur + glue + tok).length > 80 && cur) {
      rows.push(cur);
      cur = tok;
    } else cur += glue + tok;
  }
  if (cur) rows.push(cur);
  return `${head}\n\n${rows.join('\n')}\n`;
}

export class PgnError extends Error {
  code: 'empty' | 'fen' | 'illegal';
  san?: string;
  moveNo?: number;
  constructor(code: 'empty' | 'fen' | 'illegal', san?: string, moveNo?: number) {
    super(`pgn:${code}`);
    this.code = code;
    this.san = san;
    this.moveNo = moveNo;
  }
}

/** Parse the first game of a PGN text. Accepts a bare FEN or a bare move list as well. */
export function parsePgn(text: string): Tree {
  let src = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!src) throw new PgnError('empty');
  if (/^[1-8pnbrqkPNBRQK/]+ [wb] [-KQkqA-Ha-h]+ [-a-h1-8]+( \d+ \d+)?$/.test(src)) {
    try {
      return new Tree(src.split(' ').length === 4 ? `${src} 0 1` : src);
    } catch {
      throw new PgnError('fen');
    }
  }
  const headers: Record<string, string> = {};
  const hre = /^\s*\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]\s*/;
  for (let m = hre.exec(src); m; m = hre.exec(src)) {
    headers[m[1]] = m[2].replace(/\\(.)/g, '$1');
    src = src.slice(m[0].length);
  }
  const next = src.search(/\n\s*\[\s*Event\s+"/);
  if (next >= 0) src = src.slice(0, next);

  let tree: Tree;
  try {
    tree = new Tree(headers.FEN && headers.SetUp !== '0' ? headers.FEN : START);
  } catch {
    throw new PgnError('fen');
  }
  delete headers.FEN;
  delete headers.SetUp;
  tree.headers = headers;

  type Frame = { cur: Node; last: Node | null };
  const stack: Frame[] = [];
  let cur = tree.root,
    last: Node | null = null,
    skip = 0,
    i = 0;
  const annotate = (raw: string) => {
    const target = last ?? cur;
    let body = raw.replace(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/g, (_s, h, m, s) => {
      target.clk = Math.round((+h * 3600 + +m * 60 + +s) * 1000);
      return '';
    });
    body = body.replace(/\[%eval\s+(#?)(-?\d+(?:\.\d+)?)(?:,\d+)?\]/g, (_s, mate, v) => {
      target.ev = mate ? { cp: +v > 0 ? 100000 : -100000, mate: +v, depth: 0 } : { cp: Math.round(+v * 100), mate: null, depth: 0 };
      return '';
    });
    body = body
      .replace(/\[%[^\]]*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (body) target.comment = target.comment ? `${target.comment} ${body}` : body;
  };
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '{') {
      const j = src.indexOf('}', i);
      const end = j < 0 ? src.length : j;
      if (!skip) annotate(src.slice(i + 1, end));
      i = end + 1;
      continue;
    }
    if (ch === ';') {
      const j = src.indexOf('\n', i);
      i = j < 0 ? src.length : j + 1;
      continue;
    }
    if (ch === '(') {
      if (skip || !last) skip++;
      else {
        stack.push({ cur, last });
        cur = last.parent!;
        last = null;
      }
      i++;
      continue;
    }
    if (ch === ')') {
      if (skip) skip--;
      else {
        const f = stack.pop();
        if (f) {
          cur = f.cur;
          last = f.last;
        }
      }
      i++;
      continue;
    }
    const m = /^[^\s(){};]+/.exec(src.slice(i))!;
    let tok = m[0];
    i += tok.length;
    if (skip) continue;
    if (tok[0] === '$') {
      const g = +tok.slice(1);
      if (last && g) (last.nags ??= []).push(g);
      continue;
    }
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok)) {
      if (!stack.length) {
        if (!headers.Result || headers.Result === '*') headers.Result = tok;
        break;
      }
      continue;
    }
    tok = tok.replace(/^\d+\.+/, '');
    if (!tok || /^\.+$/.test(tok)) continue;
    const suffix = /[!?]+$/.exec(tok)?.[0];
    if (suffix) tok = tok.slice(0, -suffix.length);
    tok = tok
      .replace(/0-0-0/g, 'O-O-O')
      .replace(/0-0/g, 'O-O')
      .replace(/e\.p\.$/, '');
    if (!tok) continue;
    const n = tree.add(cur, tok);
    if (!n) {
      if (stack.length) {
        skip = 1;
        const f = stack.pop()!;
        cur = f.cur;
        last = f.last;
        continue;
      }
      throw new PgnError('illegal', tok, Math.floor(cur.ply / 2) + 1);
    }
    if (suffix && NAG_OF[suffix]) (n.nags ??= []).push(NAG_OF[suffix]);
    cur = last = n;
  }
  return tree;
}
