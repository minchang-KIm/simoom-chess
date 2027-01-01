import { $, $$, html, mount, trusted, type Safe } from '../core/html.ts';
import { t, tOr } from '../core/i18n.ts';
import { cfg } from '../core/settings.ts';
import { isArtifact } from '../core/platform.ts';
import { boardOf, moveNo, type Cls, type Kind, type Node, type Side } from '../chess/tree.ts';
import { NAG_TEXT } from '../chess/pgn.ts';
import { CLS_ORDER, fmtEv, terminalEv, winPct } from '../chess/review.ts';
import { actions, btn, fmtClock, ref, segSet, copyText, downloadText, toast } from './ui.ts';
import { icon } from './icons.ts';
import { CLS_MARK } from './theme.ts';
import { portrait } from './home.ts';
import type { View } from '../scene/stage';

type Tab = 'moves' | 'lab' | 'review';
export const ui = { tab: 'moves' as Tab, sheet: false };
const VIEWS: View[] = ['white', 'black', 'top', 'side', 'low', 'piece', 'orbit'];
const VAL: Record<Kind, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
/** Figurine notation uses the solid glyphs for both sides: on a dark panel the outline set reads as the darker piece. */
const FIG: Record<string, string> = { K: '\u265A', Q: '\u265B', R: '\u265C', B: '\u265D', N: '\u265E' };
const GLYPH: Record<Kind, string> = { p: '\u265F', n: '\u265E', b: '\u265D', r: '\u265C', q: '\u265B', k: '\u265A' };

/** SAN with a piece symbol instead of the letter when figurine notation is on. */
export function sanText(san: string, side: Side): Safe {
  if (cfg.notation !== 'fig' || !/^[KQRBN]/.test(san)) return html`${san}`;
  return html`<i class="fig" data-side="${side}">${FIG[san[0]]}</i>${san.slice(1)}`;
}

// ---- player cards
function card(c: Side): Safe {
  const g = ref.game,
    path = g.tree.path(g.cur),
    board = [...boardOf(g.cur.fen).values()];
  const taken = path
    .filter((n) => n.mv!.color === c && n.mv!.captured)
    .map((n) => n.mv!.captured!)
    .sort((a, b) => VAL[b] - VAL[a]);
  const mat = (s: Side) => board.filter((x) => x[0] === s).reduce((a, x) => a + VAL[x[1]], 0);
  const lead = mat(c) - mat(c === 'w' ? 'b' : 'w');
  const bot = g.bots[c],
    av = portrait(bot ? bot.side + bot.piece : c + 'k');
  const active = !g.over && g.live && g.turn === c && g.atEnd;
  const away = g.mode === 'online' && c !== g.me && !g.peerUp && !g.over;
  const won = g.over && g.over.res === c;
  return html`<div class="who ${active ? 'on' : ''} side-${c}">
    <img class="av" src="${av}" alt="" width="48" height="48" />
    <div class="id">
      <b>${g.names[c]}</b
      ><small
        >${away ? html`<em class="warn">${t('online.away')}</em>` : won ? html`<em class="good">${t('result.winner')}</em>` : g.tags[c]}</small
      >
      <span class="taken" aria-label="${t('hud.captured')}"
        >${taken.map((k) => GLYPH[k]).join('')}${lead > 0 ? html`<em>+${lead}</em>` : ''}</span
      >
    </div>
    ${g.clock ? html`<time data-c="${c}" class="${g.clock[c] < 20000 ? 'low' : ''}">${fmtClock(g.clock[c])}</time>` : ''}
  </div>`;
}
export function renderCards() {
  const g = ref.game;
  if (!g.mode) return;
  const low: Side = ref.stage.view === 'black' ? 'b' : ref.stage.view === 'white' ? 'w' : (g.me ?? 'w');
  mount($('#card-top'), card(low === 'w' ? 'b' : 'w'));
  mount($('#card-bot'), card(low));
}
export function renderClocks() {
  const g = ref.game;
  if (!g.clock) return;
  for (const el of $$('time[data-c]')) {
    const c = el.dataset.c as Side;
    el.textContent = fmtClock(g.clock[c]);
    el.classList.toggle('low', g.clock[c] < 20000);
  }
}

// ---- move list
function mark(n: Node): Safe {
  if (n.cls && !['best', 'excellent', 'good', 'book'].includes(n.cls)) return html`<sup class="c-${n.cls}">${CLS_MARK[n.cls]}</sup>`;
  const nag = (n.nags ?? [])
    .map((x) => NAG_TEXT[x])
    .filter(Boolean)
    .join('');
  return nag ? html`<sup>${nag}</sup>` : html``;
}
const cell = (n: Node): Safe =>
  html`<button class="mv ${n === ref.game.cur ? 'cur' : ''} ${n.cls ? `k-${n.cls}` : ''}" data-act="jump" data-id="${n.id}">
    ${sanText(n.mv!.san, n.mv!.color)}${mark(n)}
  </button>`;
function inline(first: Node): Safe {
  const out: Safe[] = [];
  let force = true;
  for (let n: Node | undefined = first; n; n = n.children[0]) {
    if (n.mv!.color === 'w') out.push(html`<span class="no">${moveNo(n)}.</span>`);
    else if (force) out.push(html`<span class="no">${moveNo(n)}…</span>`);
    out.push(cell(n));
    const sibs: Node[] = n.parent!.children;
    force = false;
    if (sibs[0] === n && sibs.length > 1) {
      for (const v of sibs.slice(1)) out.push(html`<span class="sub">(${inline(v)})</span>`);
      force = true;
    }
  }
  return html`${out}`;
}
function moveList(): Safe {
  const g = ref.game,
    out: Safe[] = [];
  let row: { no: number; w?: Safe; b?: Safe } | null = null;
  const flush = () => {
    if (row)
      out.push(
        html`<div class="pair">
          <span class="no">${row.no}.</span>${row.w ?? html`<span class="mv gap">…</span>`}${row.b ?? html`<span></span>`}
        </div>`,
      );
    row = null;
  };
  for (const n of g.tree.mainline()) {
    if (n.mv!.color === 'w') {
      flush();
      row = { no: moveNo(n), w: cell(n) };
    } else {
      row ??= { no: moveNo(n) };
      row.b = cell(n);
    }
    const vars = n.parent!.children.slice(1);
    if (vars.length) {
      flush();
      out.push(
        html`<div class="vars">
          ${vars.map((v) => html`<div class="var">${inline(v)}<button class="btn icon ghost tiny" data-act="cutLine" data-id="${v.id}" title="${t('moves.deleteLine')}" aria-label="${t('moves.deleteLine')}">${icon('close')}</button></div>`)}
        </div>`,
      );
    }
    if (n.mv!.color === 'b') flush();
  }
  flush();
  if (!out.length) out.push(html`<p class="empty">${g.mode === 'analysis' ? t('moves.emptyAnalysis') : t('moves.empty')}</p>`);
  if (g.over)
    out.push(html`<p class="result">${g.over.res === 'd' ? '½-½' : g.over.res === 'w' ? '1-0' : '0-1'} ${tOr(`why.${g.over.why}`)}</p>`);
  return html`${out}`;
}

// ---- analysis tab
function labTab(): Safe {
  const g = ref.game;
  if (g.mode !== 'analysis')
    return html`<p class="empty">${g.mode === 'online' && !g.over ? t('lab.lockedOnline') : t('lab.locked')}</p>
      ${g.over ? btn('analyse', t('hud.analyse'), { cls: 'primary', ic: 'chart' }) : g.mode !== 'online' ? btn('analyse', t('lab.stopAndAnalyse'), { ic: 'chart' }) : ''}`;
  return html`<div class="labhead">
      <label class="switch"><input type="checkbox" id="labon" ${g.lab.on ? 'checked' : ''} /><i></i><span>${t('lab.engine')}</span></label>
      <span class="meta">${labMeta()}</span>
    </div>
    ${g.lab.on ? html`<div class="pvs">${pvRows()}</div>` : ''}
    <div class="field">
      <span class="lab">${t('settings.lines')}</span>
      <div class="ctl">
        ${segSet('lines', [
          [1, '1'],
          [2, '2'],
          [3, '3'],
        ])}
      </div>
    </div>
    <div class="field">
      <span class="lab">${t('settings.arrows')}</span>
      <div class="ctl">
        ${segSet('arrows', [
          [true, t('ui.on')],
          [false, t('ui.off')],
        ])}
      </div>
    </div>
    <div class="row">
      ${btn('copyFen', 'FEN', { ic: 'copy', cls: 'small' })}${btn('import', t('analysis.import'), { ic: 'upload', cls: 'small' })}
    </div>`;
}
const labMeta = () => {
  const l = ref.game.lab;
  return !l.on ? t('lab.off') : !l.depth ? t('lab.thinking') : l.busy ? t('lab.depthBusy', { d: l.depth }) : t('lab.depth', { d: l.depth });
};
function pvRows(): Safe {
  const g = ref.game,
    lines = g.lab.lines;
  if (!lines.length) return html`<p class="empty">${terminalEv(g.cur.fen) ? t('lab.gameOver') : t('lab.thinking')}</p>`;
  return html`${lines.map((l, i) => html`<button class="pv" data-act="pv" data-i="${i}"><b class="${winPct(l.ev) >= 50 ? 'plus' : 'minus'}">${fmtEv(l.ev)}</b><span>${pvText(g.cur, l.san)}</span></button>`)}`;
}
/** Refresh the engine lines without rebuilding the panel, so a click in progress is never lost. */
export function renderLab() {
  const g = ref.game;
  if (ui.tab !== 'lab' || g.mode !== 'analysis') return;
  const box = $('#panel .pvs'),
    meta = $('#panel .labhead .meta');
  if (!meta || !!box !== g.lab.on) return renderPanel();
  meta.textContent = labMeta();
  if (!box) return;
  const rows = $$('.pv', box),
    lines = g.lab.lines;
  if (!lines.length || rows.length !== lines.length) {
    mount(box, pvRows());
    return;
  }
  lines.forEach((l, i) => {
    const b = rows[i].firstElementChild as HTMLElement;
    b.textContent = fmtEv(l.ev);
    b.className = winPct(l.ev) >= 50 ? 'plus' : 'minus';
    mount(rows[i].lastElementChild, pvText(g.cur, l.san));
  });
}
export function renderReviewProgress() {
  const r = ref.game.review,
    bar = $('#revbar'),
    txt = $('#revtxt');
  if (ui.tab !== 'review' || r.state !== 'running' || !bar || !txt) return renderPanel();
  bar.style.width = `${(r.done / Math.max(r.total, 1)) * 100}%`;
  txt.textContent = t('review.running', { done: r.done, total: r.total });
}
function pvText(from: Node, san: string[]): Safe {
  const out: Safe[] = [];
  let ply = from.ply;
  san.forEach((s, i) => {
    ply++;
    const white = ply % 2 === 1;
    if (white) out.push(html`<span class="no">${Math.floor((ply + 1) / 2)}.</span>`);
    else if (i === 0) out.push(html`<span class="no">${Math.floor((ply + 1) / 2)}…</span>`);
    out.push(html`${sanText(s, white ? 'w' : 'b')} `);
  });
  return html`${out}`;
}

// ---- review tab
function graph(): Safe {
  const g = ref.game,
    nodes = [g.tree.root, ...g.tree.mainline()],
    W = 300,
    H = 84,
    n = Math.max(nodes.length - 1, 1);
  const x = (i: number) => (i / n) * W,
    y = (node: Node) => H - ((node.ev ? winPct(node.ev) : 50) / 100) * H;
  const pts = nodes.map((node, i) => `${x(i).toFixed(1)},${y(node).toFixed(1)}`).join(' ');
  const i = nodes.indexOf(g.cur);
  const dots = nodes
    .map((node, k) =>
      node.cls && ['mistake', 'blunder', 'brilliant', 'great'].includes(node.cls)
        ? `<circle class="c-${node.cls}" cx="${x(k).toFixed(1)}" cy="${y(node).toFixed(1)}" r="2.6"/>`
        : '',
    )
    .join('');
  return trusted(
    `<svg class="graph" id="graph" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${t('review.graph')}"><rect width="${W}" height="${H}" class="gbg"/><polygon class="gw" points="0,${H} ${pts} ${W},${H}"/><line class="gmid" x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}"/>${i >= 0 ? `<line class="gcur" x1="${x(i).toFixed(1)}" y1="0" x2="${x(i).toFixed(1)}" y2="${H}"/>` : ''}${dots}</svg>`,
  );
}
function verdict(n: Node): Safe {
  const p = n.parent;
  if (!n.mv || !n.cls || !p?.ev || !n.ev) return html``;
  const best = p.ev.best,
    bestSan = best && best !== n.mv.uci ? ref.game.san(p.fen, best) : null;
  return html`<div class="verdict k-${n.cls}">
    <b><i class="dot c-${n.cls}">${CLS_MARK[n.cls]}</i>${t('review.moveIs', { move: n.mv.san, cls: t(`cls.${n.cls}`) })}</b>
    <span>${fmtEv(p.ev)} → ${fmtEv(n.ev)}${bestSan ? html`, ${t('review.bestWas', { move: bestSan })}` : ''}</span>
  </div>`;
}
function reviewTab(): Safe {
  const g = ref.game,
    r = g.review;
  if (g.live && !g.over) return html`<p class="empty">${t('review.locked')}</p>`;
  if (r.state === 'running')
    return html`<p id="revtxt">${t('review.running', { done: r.done, total: r.total })}</p>
      <div class="bar"><i id="revbar"></i></div>
      <div class="row">${btn('reviewCancel', t('ui.cancel'))}</div>`;
  const depth = html`<div class="field">
    <span class="lab">${t('settings.depth')}</span>
    <div class="ctl">
      ${segSet('depth', [
        ['fast', t('depth.fast')],
        ['normal', t('depth.normal')],
        ['deep', t('depth.deep')],
      ])}
    </div>
  </div>`;
  if (r.state !== 'done' || !r.sum)
    return html`<p class="note">${t('review.intro')}</p>
      ${depth}
      <div class="row">
        ${btn('review', t('review.start'), { cls: 'primary big', ic: 'star', disabled: !g.tree.root.children.length })}
      </div>`;
  const s = r.sum;
  return html`<div class="acc">
      <div><small>${g.names.w}</small><b>${s.acc.w.toFixed(1)}</b></div>
      <div><small>${t('review.accuracy')}</small></div>
      <div><small>${g.names.b}</small><b>${s.acc.b.toFixed(1)}</b></div>
    </div>
    ${graph()}${verdict(g.cur)}
    <div class="row">
      ${btn('prevErr', t('review.prevErr'), { cls: 'small', ic: 'prev' })}${btn('nextErr', t('review.nextErr'), { cls: 'small', ic: 'next' })}
    </div>
    <table class="counts">
      <tbody>
        ${CLS_ORDER.map(
          (c: Cls) =>
            html`<tr>
              <td>${s.counts.w[c] || ''}</td>
              <th><i class="dot c-${c}">${CLS_MARK[c]}</i>${t(`cls.${c}`)}</th>
              <td>${s.counts.b[c] || ''}</td>
            </tr>`,
        )}
      </tbody>
    </table>
    ${depth}
    <div class="row">${btn('review', t('review.again'), { cls: 'small', ic: 'refresh', data: { again: 1 } })}</div>`;
}

// ---- panel
export function renderPanel() {
  const g = ref.game;
  if (!g.mode) return;
  const tabs: [Tab, string, string][] = [
    ['moves', t('tab.moves'), 'list'],
    ['lab', t('tab.lab'), 'chart'],
    ['review', t('tab.review'), 'star'],
  ];
  const bodyEl = $('#panel-body'),
    keep = ui.tab === 'moves' ? bodyEl?.scrollTop : 0;
  mount(
    $('#panel'),
    html` <div class="tabs" role="tablist">
        ${tabs.map(([k, label, ic]) => html`<button role="tab" data-act="ptab" data-v="${k}" aria-selected="${String(ui.tab === k)}">${icon(ic)}<span>${label}</span></button>`)}<button
          class="btn icon ghost sheet-x"
          data-act="sheet"
          title="${t('ui.close')}"
          aria-label="${t('ui.close')}"
        >
          ${icon('close')}
        </button>
      </div>
      ${g.opening && ui.tab !== 'review' ? html`<div class="opening" title="${g.opening}">${g.opening}</div>` : ''}
      <div id="panel-body" class="t-${ui.tab}">${ui.tab === 'moves' ? moveList() : ui.tab === 'lab' ? labTab() : reviewTab()}</div>
      ${
        ui.tab === 'moves'
          ? html`<div class="navs">
              ${btn('nav', '', { ic: 'first', cls: 'icon ghost quiet', data: { v: 'first' }, title: t('nav.first') })}${btn('nav', '', { ic: 'prev', cls: 'icon ghost quiet', data: { v: 'prev' }, title: t('nav.prev') })}${btn('nav', '', { ic: 'next', cls: 'icon ghost quiet', data: { v: 'next' }, title: t('nav.next') })}${btn('nav', '', { ic: 'last', cls: 'icon ghost quiet', data: { v: 'last' }, title: t('nav.last') })}
              <span class="grow"></span
              >${btn('copyPgn', 'PGN', { ic: 'copy', cls: 'small ghost', title: t('moves.copyPgn') })}${isArtifact ? '' : btn('savePgn', '', { ic: 'download', cls: 'icon ghost', title: t('moves.savePgn') })}
            </div>`
          : ''
      }`,
  );
  const nb = $('#panel-body');
  if (ui.tab === 'moves') {
    const cur = nb.querySelector<HTMLElement>('.cur');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
    else nb.scrollTop = g.cur === g.tree.root ? 0 : (keep ?? 0);
  }
  if (ui.tab === 'review' && g.review.state === 'running')
    $('#revbar').style.width = `${(g.review.done / Math.max(g.review.total, 1)) * 100}%`;
  const lab = $('#labon') as HTMLInputElement | null;
  if (lab) lab.onchange = () => g.setLab(lab.checked);
  const gr = $('#graph');
  if (gr)
    gr.onclick = (e) => {
      const r = gr.getBoundingClientRect(),
        nodes = [g.tree.root, ...g.tree.mainline()];
      g.goto(nodes[Math.round(((e.clientX - r.left) / r.width) * (nodes.length - 1))], false);
    };
  renderStrip();
}
/** One-line move strip for narrow screens. */
function renderStrip() {
  const g = ref.game,
    ml = g.tree.mainline();
  mount(
    $('#strip'),
    html`${ml.map((n) => html`${n.mv!.color === 'w' ? html`<span class="no">${moveNo(n)}.</span>` : ''}<button class="mv ${n === g.cur ? 'cur' : ''}" data-act="jump" data-id="${n.id}">${sanText(n.mv!.san, n.mv!.color)}</button>`)}`,
  );
  $('#strip').querySelector<HTMLElement>('.cur')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

// ---- evaluation bar
export function renderEval() {
  const g = ref.game,
    bar = $('#evalbar');
  const show = !!g.mode && g.mode !== 'online' && (cfg.evalbar || (g.mode === 'analysis' && (g.lab.on || g.review.state === 'done')));
  bar.hidden = !show;
  if (!show) return;
  const ev = g.cur.ev,
    w = ev ? winPct(ev) : 50,
    flip = ref.stage.view === 'black';
  bar.classList.toggle('flip', flip);
  ($('#evalbar i') as HTMLElement).style.height = `${w}%`;
  const b = $('#evalbar b');
  b.textContent = ev ? fmtEv(ev).replace(/^[+-]/, '') : '';
  b.className = w >= 50 ? 'w' : 'b';
  bar.title = ev ? fmtEv(ev) : '';
}

// ---- dock
export function renderDock() {
  const g = ref.game;
  if (!g.mode) return;
  const acts: Safe[] = [];
  const onlineLive = g.mode === 'online' && !g.over;
  if (g.mode === 'analysis') {
    acts.push(
      btn('review', g.review.state === 'done' ? t('tab.review') : t('review.start'), {
        ic: 'star',
        cls: g.review.state === 'idle' ? 'primary' : '',
      }),
    );
    if (g.origin) acts.push(btn('again', g.origin === 'online' ? t('hud.rematch') : t('hud.again'), { ic: 'refresh' }));
  } else if (g.over) {
    acts.push(
      btn('review', t('review.start'), { ic: 'star', cls: 'primary' }),
      btn('again', g.mode === 'online' ? t('hud.rematch') : t('hud.again'), { ic: 'refresh' }),
    );
    if (g.mode !== 'online' && g.mode !== 'watch') acts.push(btn('undo', t('hud.undo'), { ic: 'undo' }));
  } else if (onlineLive)
    acts.push(
      btn('draw', g.offered ? t('hud.acceptDraw') : t('hud.draw'), { ic: 'half', cls: g.offered ? 'primary' : '' }),
      btn('resign', t('hud.resign'), { ic: 'flag' }),
    );
  else if (g.mode === 'watch') acts.push(btn('analyse', t('hud.analyse'), { ic: 'chart' }));
  else
    acts.push(
      btn('undo', t('hud.undo'), { ic: 'undo', disabled: !g.plies }),
      btn('hint', t('hud.hint'), { ic: 'bulb', disabled: !g.canMove() }),
      btn('resign', t('hud.resign'), { ic: 'flag' }),
    );
  if (g.live && !g.atEnd) acts.unshift(btn('nav', t('hud.toLive'), { ic: 'last', cls: 'primary', data: { v: 'last' } }));
  mount(
    $('#dock'),
    html` <div class="group views" role="group" aria-label="${t('hud.views')}">
        ${VIEWS.map((v, i) => html`<button data-act="view" data-v="${v}" aria-pressed="${String(ref.stage.view === v)}" title="${t(`view.${v}`)} (${i + 1})">${t(`view.${v}`)}</button>`)}
      </div>
      <div class="group acts" role="group" aria-label="${t('hud.actions')}">
        ${acts} ${btn('sheet', t('tab.moves'), { ic: 'list', cls: 'only-narrow' })}
        ${btn('muteToggle', '', { ic: cfg.muted ? 'mute' : 'sound', cls: 'icon', title: t(cfg.muted ? 'hud.unmute' : 'hud.mute') })}${btn('settings', '', { ic: 'sun', cls: 'icon', title: t('settings.title') })}${btn('menu', '', { ic: 'home', cls: 'icon', title: t('hud.menu') })}
      </div>`,
  );
}
export function markView(v: View) {
  for (const b of $$('#dock [data-act=view]')) b.setAttribute('aria-pressed', String(b.dataset.v === v));
}

export function renderPlay() {
  renderCards();
  renderPanel();
  renderDock();
  renderEval();
}

// ---- actions that only touch the HUD
actions.ptab = (d) => {
  ui.tab = d.v as Tab;
  renderPanel();
};
actions.sheet = () => {
  ui.sheet = !ui.sheet;
  $('#play').classList.toggle('sheet', ui.sheet);
  layout();
};
actions.jump = (d) => {
  const n = ref.game.tree.get(+d.id!);
  if (n) ref.game.goto(n, false);
};
actions.nav = (d) => ref.game.step(d.v as 'first' | 'prev' | 'next' | 'last');
actions.cutLine = (d) => {
  const n = ref.game.tree.get(+d.id!);
  if (n) ref.game.deleteLine(n);
};
actions.pv = (d) => {
  const g = ref.game,
    l = g.lab.lines[+d.i!];
  if (l?.uci[0]) g.play(l.uci[0]);
};
actions.copyPgn = () => void copyText(ref.game.pgn(), 'moves.copied');
actions.copyFen = () => void copyText(ref.game.cur.fen);
actions.savePgn = () => {
  const g = ref.game;
  downloadText(
    `simoom-${(g.names.w || 'white').replace(/[^\w가-힣-]+/g, '_')}-vs-${(g.names.b || 'black').replace(/[^\w가-힣-]+/g, '_')}.pgn`,
    g.pgn(),
  );
  toast(t('moves.saved'));
};
actions.prevErr = () => ref.game.nextError(-1);
actions.nextErr = () => ref.game.nextError(1);
actions.reviewCancel = () => ref.game.cancelReview();
actions.view = (d) => {
  const g = ref.game,
    side = g.me ?? 'w';
  const king = [...boardOf(g.cur.fen)].find(([, p]) => p[0] === side && p[1] === 'k')?.[0];
  ref.stage.setView(d.v as View, g.sel ?? king);
};

/** Tell the 3D stage how much of the screen the interface covers, so the board stays centred in the rest. */
export function layout() {
  const st = ref.stage,
    wide = innerWidth > 900;
  if (!$('#home').hidden)
    return wide
      ? st.inset($('#home').getBoundingClientRect().right, 0)
      : st.inset(0, 0, 0, innerHeight - $('#home').getBoundingClientRect().top);
  if (!$('#codex').hidden) return st.inset(0, wide ? 420 : 0, 0, wide ? 0 : innerHeight * 0.42);
  if ($('#play').hidden) return st.inset(0, 0);
  if (wide) return st.inset(0, ($('#side').getBoundingClientRect().width || 340) + 24);
  const top = $('#card-top').getBoundingClientRect().bottom + ($('#strip').getBoundingClientRect().height || 0);
  // The sheet slides in with a transform, so its resting place comes from its height, not from where it is right now.
  const bottom = ui.sheet ? $('#panel').offsetHeight : innerHeight - $('#card-bot').getBoundingClientRect().top;
  st.inset(0, 0, Math.max(0, top), Math.max(0, bottom));
}
