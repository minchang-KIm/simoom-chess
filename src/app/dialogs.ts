import { $, html, mount, type Safe } from '../core/html.ts';
import { t, tOr, getLang } from '../core/i18n.ts';
import { cfg, resetSettings, setSetting } from '../core/settings.ts';
import { store } from '../core/store.ts';
import { archive } from '../core/archive.ts';
import { VERSION, REPO_URL, SITE, desktop, isArtifact, reloadApp } from '../core/platform.ts';
import { checkUpdate, applyUpdate, updateState, updateTitle } from '../core/update.ts';
import { parsePgn, PgnError } from '../chess/pgn.ts';
import { BOTS } from '../chess/bots.ts';
import type { Kind, Side } from '../chess/tree.ts';
import { actions, btn, closeDialog, confirmDialog, dialog, field, rangeSet, ref, segSet, toast } from './ui.ts';
import { icon } from './icons.ts';
import { botName, portrait, renderHome, replay, startRaid } from './home.ts';
import { layout } from './play.ts';

// ---- settings
type Sec = 'general' | 'display' | 'sound' | 'play' | 'analysis' | 'online' | 'about';
let sec: Sec = 'general';
const onoff = (): [boolean, string][] => [
  [true, t('ui.on')],
  [false, t('ui.off')],
];
function section(): Safe {
  switch (sec) {
    case 'general':
      return html`${field(
          t('settings.lang'),
          segSet('lang', [
            ['ko', '한국어'],
            ['en', 'English'],
          ]),
        )}
        ${field(t('settings.name'), html`<input type="text" data-set="name" maxlength="16" autocomplete="off" spellcheck="false" value="${cfg.name}" placeholder="${t('online.namePh')}" />`, t('settings.nameHint'))}
        ${field(t('settings.tips'), segSet('tips', onoff()))}
        <div class="row">${btn('shortcuts', t('settings.shortcuts'), { ic: 'info' })}${btn('resetSettings', t('settings.reset'))}</div>`;
    case 'display':
      return html`${field(
          t('settings.quality'),
          segSet('quality', [
            ['high', t('q.high')],
            ['mid', t('q.mid')],
            ['low', t('q.low')],
          ]),
          t('settings.qualityHint'),
        )}
        ${field(t('settings.brightness'), rangeSet('brightness', 0.6, 1.5, 0.05))}
        ${field(
          t('settings.mood'),
          segSet('mood', [
            ['dusk', t('mood.dusk')],
            ['noon', t('mood.noon')],
            ['eclipse', t('mood.eclipse')],
          ]),
        )}
        ${field(
          t('settings.pace'),
          segSet('pace', [
            [1, t('pace.1')],
            [2, t('pace.2')],
            [99, t('pace.99')],
          ]),
          t('settings.paceHint'),
        )}
        ${field(t('settings.cinematic'), segSet('cinematic', onoff()))} ${field(t('settings.shake'), segSet('shake', onoff()))}
        ${field(
          t('settings.glyphs'),
          segSet('glyphs', [
            ['off', t('ui.off')],
            ['top', t('glyphs.top')],
            ['on', t('glyphs.on')],
          ]),
          t('settings.glyphsHint'),
        )}
        ${field(t('settings.coords'), segSet('coords', onoff()))}
        <div class="row">${btn('fullscreen', t('settings.fullscreen'), { ic: 'expand' })}</div>`;
    case 'sound':
      return html`${field(
          t('settings.muted'),
          segSet('muted', [
            [false, t('ui.on')],
            [true, t('ui.off')],
          ]),
        )}
        ${field(t('settings.master'), rangeSet('master', 0, 1, 0.05))}${field(t('settings.sfx'), rangeSet('sfx', 0, 1, 0.05))}${field(t('settings.ambient'), rangeSet('ambient', 0, 1, 0.05))}
        <div class="row">${btn('soundTest', t('settings.soundTest'), { ic: 'sound' })}</div>`;
    case 'play':
      return html`${field(t('settings.legal'), segSet('legal', onoff()))}${field(t('settings.autoQueen'), segSet('autoQueen', onoff()))}
      ${field(t('settings.premove'), segSet('premove', onoff()), t('settings.premoveHint'))}
      ${field(
        t('settings.notation'),
        segSet('notation', [
          ['fig', '♞f3'],
          ['san', 'Nf3'],
        ]),
      )}`;
    case 'analysis':
      return html`${field(t('settings.evalbar'), segSet('evalbar', onoff()), t('settings.evalbarHint'))}
      ${field(
        t('settings.lines'),
        segSet('lines', [
          [1, '1'],
          [2, '2'],
          [3, '3'],
        ]),
      )}
      ${field(
        t('settings.depth'),
        segSet('depth', [
          ['fast', t('depth.fast')],
          ['normal', t('depth.normal')],
          ['deep', t('depth.deep')],
        ]),
        t('settings.depthHint'),
      )}
      ${field(t('settings.arrows'), segSet('arrows', onoff()))}`;
    case 'online':
      return html`${field(
          t('settings.transport'),
          segSet('transport', [
            ['auto', t('transport.auto')],
            ['p2p', t('transport.p2p')],
            ['server', t('transport.server')],
          ]),
          t('settings.transportHint'),
        )}
        ${field(t('settings.server'), html`<input type="text" data-set="server" spellcheck="false" autocomplete="off" placeholder="wss://example.com/ws" value="${cfg.server}" />`, t('settings.serverHint'))}
        <p class="note">${t('online.privacy')}</p>`;
    case 'about': {
      const up = updateState();
      return html`<div class="about">
          <b>SIMOOM ${VERSION}</b
          ><span
            >${up.available ? updateTitle() : up.percent > 0 ? t('update.progress', { p: Math.round(up.percent) }) : up.checking ? t('update.checking') : up.failed ? t('update.failed') : up.checked ? t('update.latest') : ''}</span
          >
        </div>
        <div class="row">
          ${up.available ? btn('update', t(`update.${up.kind}`), { cls: 'primary', ic: 'download' }) : btn('checkUpdate', t('update.check'), { ic: 'refresh' })}<a
            class="btn"
            href="${REPO_URL}/releases"
            target="_blank"
            rel="noopener noreferrer"
            >${t('about.releases')}</a
          ><a class="btn" href="${REPO_URL}" target="_blank" rel="noopener noreferrer">GitHub</a>
        </div>
        <p class="note">${t('about.licenses')}</p>
        <div class="row">${btn('wipe', t('settings.wipe'), { cls: 'danger', ic: 'trash' })}</div>`;
    }
  }
}
export function openSettings(to?: Sec) {
  if (to) sec = to;
  const secs: Sec[] = ['general', 'display', 'sound', 'play', 'analysis', 'online', 'about'];
  dialog(
    html`<h2>${t('settings.title')}</h2>
      <nav class="tabs wrap" role="tablist">
        ${secs.map((k) => html`<button role="tab" data-act="sec" data-v="${k}" aria-selected="${String(k === sec)}">${t(`sec.${k}`)}</button>`)}
      </nav>
      <div id="sec" class="form">${section()}</div>`,
    { cls: 'wide settings', label: t('settings.title') },
  );
}
export const settingsOpen = () => !!$('#sec');
actions.settings = () => openSettings();
actions.sec = (d) => {
  sec = d.v as Sec;
  openSettings();
};
actions.resetSettings = () =>
  confirmDialog(t('settings.reset'), t('settings.resetAsk'), t('settings.reset'), () => {
    resetSettings();
    openSettings();
  });
actions.wipe = () =>
  confirmDialog(
    t('settings.wipe'),
    t('settings.wipeAsk'),
    t('settings.wipe'),
    () => {
      store.clear();
      reloadApp();
    },
    true,
  );
actions.soundTest = () => {
  const s = ref.stage.snd;
  s.unlock();
  s.clang();
  setTimeout(() => s.thud(), 350);
};
actions.fullscreen = () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => toast(t('err.fullscreen')));
};
actions.checkUpdate = () => {
  void checkUpdate(true).then(() => {
    if (settingsOpen()) openSettings('about');
  });
  if (settingsOpen()) openSettings('about');
};
actions.update = () => {
  const up = updateState();
  if (up.kind === 'download' && up.url)
    dialog(
      html`<h2>${updateTitle()}</h2>
        <p>${t('update.downloadHint')}</p>
        <div class="row end">
          <a class="btn" href="${up.page}" target="_blank" rel="noopener noreferrer">${t('update.notes')}</a
          ><a class="btn primary" href="${up.url}" target="_blank" rel="noopener noreferrer" autofocus>${t('update.download')}</a>
        </div>`,
    );
  else applyUpdate();
};
actions.shortcuts = () =>
  dialog(
    html`<h2>${t('settings.shortcuts')}</h2>
      <dl class="keys">
        ${(['move', 'rotate', 'pan', 'zoom', 'arrow', 'nav', 'ends', 'views', 'flip', 'mute', 'esc'] as const).map(
          (k) =>
            html`<dt>${t(`keys.${k}.k`)}</dt>
              <dd>${t(`keys.${k}.d`)}</dd>`,
        )}
      </dl>
      <div class="row end">${btn('settings', t('ui.back'))}</div>`,
    { cls: 'wide' },
  );

// ---- first-run tips
export function maybeTips() {
  if (!cfg.tips || store.get('tips.seen')) return;
  store.set('tips.seen', 1);
  dialog(
    html`<h2>${t('tips.title')}</h2>
      <ul class="tips">
        ${(['move', 'camera', 'arrows', 'review'] as const).map((k) => html`<li>${t(`tips.${k}`)}</li>`)}
      </ul>
      <div class="row end">${btn('close', t('tips.ok'), { cls: 'primary' })}</div>`,
  );
}

// ---- promotion
export function askPromotion(side: Side): Promise<Kind | null> {
  return new Promise((done) => {
    let chosen: Kind | null = null;
    dialog(
      html`<h2>${t('promo.title')}</h2>
        <div class="promo">
          ${(['q', 'r', 'b', 'n'] as Kind[]).map((k) => html`<button data-k="${k}"><img src="${portrait(side + k)}" alt="" width="96" height="96" /><span>${t(`role.${k}`)}</span></button>`)}
        </div>`,
      { onClose: () => done(chosen), label: t('promo.title') },
    );
    for (const b of $('#dialog').querySelectorAll<HTMLElement>('[data-k]'))
      b.onclick = () => {
        chosen = b.dataset.k as Kind;
        closeDialog();
      };
  });
}

// ---- end of game
export function endDialog() {
  const g = ref.game;
  if (!g.over || !g.live) return;
  const w = g.over.res,
    mine = g.me && w === g.me;
  const title =
    w === 'd' ? t('result.draw') : g.me ? (mine ? t('result.win') : t('result.loss')) : t('result.sideWins', { side: t(`faction.${w}`) });
  const opp = g.me ? g.bots[g.me === 'w' ? 'b' : 'w'] : undefined;
  const i = g.mode === 'raid' && opp ? g.raidIndex(opp) : -1,
    more = i >= 0 && mine && i < 7;
  const extra = more
    ? t('raid.nextUp', { name: `${t(`bot.${BOTS[i + 1].id}.title`)} ${botName(BOTS[i + 1])}` })
    : i === 7 && mine
      ? t('raid.cleared')
      : '';
  dialog(
    html`<h2>${title}</h2>
      <p>${tOr(`why.${g.over.why}`)} ${t('result.moves', { n: Math.ceil(g.plies / 2) })} ${extra}</p>
      <div class="row end">
        ${btn('close', t('result.view'))}${btn('menu', t('hud.menu'))}
        ${more ? btn('nextRaid', t('raid.nextBtn'), { data: { i: i + 1 } }) : btn('again', g.mode === 'online' ? t('hud.rematch') : t('hud.again'))}
        ${btn('review', t('review.start'), { cls: 'primary', ic: 'star' })}
      </div>`,
    { label: title },
  );
}
actions.nextRaid = (d) => {
  closeDialog(true);
  startRaid(+d.i!);
};

// ---- archive
function resText(r: string) {
  return r === 'w' ? '1-0' : r === 'b' ? '0-1' : r === 'd' ? '½-½' : '*';
}
export function openArchive() {
  const list = archive.list();
  const fmt = new Intl.DateTimeFormat(getLang(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  dialog(
    html`<h2>${t('archive.title')}</h2>
      ${
        list.length
          ? html`<ul class="games">
              ${list.map(
                (g) =>
                  html`<li>
                    <button class="game" data-act="openGame" data-id="${g.id}">
                      <b>${g.white} <i>${resText(g.res)}</i> ${g.black}</b
                      ><small
                        >${fmt.format(g.at)}, ${tOr(`mode.${g.mode}`, g.mode)},
                        ${t('result.moves', { n: Math.ceil(g.plies / 2) })}${g.opening ? html`, ${g.opening}` : ''}</small
                      >${g.acc ? html`<em>${g.acc.w.toFixed(0)} / ${g.acc.b.toFixed(0)}</em>` : ''}</button
                    ><button
                      class="btn icon ghost"
                      data-act="delGame"
                      data-id="${g.id}"
                      title="${t('ui.delete')}"
                      aria-label="${t('ui.delete')}"
                    >
                      ${icon('trash')}
                    </button>
                  </li>`,
              )}
            </ul>`
          : html`<p class="empty">${t('archive.empty')}</p>`
      }
      <div class="row end">${btn('import', t('analysis.import'), { ic: 'upload' })}</div>`,
    { cls: 'wide', label: t('archive.title') },
  );
}
actions.archive = () => openArchive();
actions.delGame = (d) => {
  archive.remove(d.id!);
  openArchive();
};
actions.openGame = (d) => {
  const s = archive.get(d.id!);
  if (!s) return openArchive();
  try {
    const tree = parsePgn(s.pgn);
    closeDialog(true);
    const g = ref.game;
    void g
      .start({
        mode: 'analysis',
        me: s.me,
        names: { w: s.white, b: s.black },
        tree,
        at: 'start',
        id: s.id,
        origin: null,
        over: s.res === '*' ? null : { res: s.res, why: s.why || 'unknown' },
      })
      .then(() => g.restoreReview(s.rev));
  } catch {
    toast(t('err.pgn'));
  }
};

// ---- import
export function openImport() {
  dialog(
    html`<h2>${t('analysis.import')}</h2>
      <p>${t('import.hint')}</p>
      <textarea id="pgn-in" class="mono" rows="9" spellcheck="false" autofocus placeholder="1. e4 e5 2. Nf3 Nc6 ..."></textarea>
      <p class="err" id="pgn-err" role="alert"></p>
      <div class="row end">
        <label class="btn"
          >${icon('upload')}<span>${t('import.file')}</span><input type="file" id="pgn-file" accept=".pgn,.txt,text/plain" hidden /></label
        ><button class="btn primary" id="pgn-go">${t('import.open')}</button>
      </div>`,
    { cls: 'wide', label: t('analysis.import') },
  );
  const area = $('#pgn-in') as HTMLTextAreaElement;
  ($('#pgn-file') as HTMLInputElement).onchange = async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    if (f.size > 2_000_000) {
      mount($('#pgn-err'), html`${t('err.fileBig')}`);
      return;
    }
    area.value = await f.text();
  };
  $('#pgn-go').onclick = () => {
    try {
      const tree = parsePgn(area.value.slice(0, 2_000_000));
      const h = tree.headers,
        res = h.Result === '1-0' ? 'w' : h.Result === '0-1' ? 'b' : h.Result === '1/2-1/2' ? 'd' : null;
      closeDialog(true);
      void ref.game.start({
        mode: 'analysis',
        me: null,
        names: { w: (h.White || t('side.w')).slice(0, 40), b: (h.Black || t('side.b')).slice(0, 40) },
        tags: { w: (h.WhiteElo || '').slice(0, 8), b: (h.BlackElo || '').slice(0, 8) },
        tree,
        at: 'start',
        origin: null,
        over: res ? { res, why: 'unknown' } : null,
      });
    } catch (e) {
      const msg =
        e instanceof PgnError
          ? e.code === 'illegal'
            ? t('err.pgnMove', { n: e.moveNo ?? 0, san: e.san ?? '' })
            : e.code === 'fen'
              ? t('err.fen')
              : t('err.pgnEmpty')
          : t('err.pgn');
      mount($('#pgn-err'), html`${msg}`);
    }
  };
}
actions.import = () => openImport();

// ---- codex
export function openCodex(key = 'wk') {
  const g = ref.game;
  $('#home').hidden = true;
  $('#play').hidden = true;
  const c = $('#codex');
  c.hidden = false;
  const side = key[0] as Side,
    kind = key[1] as Kind;
  mount(
    c,
    html`<div class="slab">
      <div class="row">${btn('menu', t('ui.back'), { ic: 'prev' })}</div>
      <h2>${t('codex.title')}</h2>
      <div class="roster">
        ${(['k', 'q', 'r', 'b', 'n', 'p'] as Kind[]).flatMap((k) => (['w', 'b'] as Side[]).map((s) => html`<button class="seal" data-act="codex" data-v="${s + k}" aria-pressed="${String(s + k === key)}"><img src="${portrait(s + k)}" alt="" width="44" height="44" /><b>${t(`lore.${s}${k}.n`)}</b><small>${t(`role.${k}`)}</small></button>`))}
      </div>
      <h3>${t(`lore.${key}.n`)}</h3>
      <p>${t('codex.of', { faction: t(`faction.${side}`), role: t(`role.${kind}`) })} ${t(`lore.${key}.t`)}</p>
      <dl class="keys">
        <dt>${t('codex.move')}</dt>
        <dd>${t(`lore.${key}.m`)}</dd>
        <dt>${t('codex.attack')}</dt>
        <dd>${t(`lore.${key}.a`)}</dd>
        <dt>${t('codex.defend')}</dt>
        <dd>${t(`lore.${key}.d`)}</dd>
      </dl>
    </div>`,
  );
  const file = { k: 'e', q: 'd', r: 'a', b: 'c', n: 'b', p: 'e' }[kind];
  const sq = file + (side === 'w' ? (kind === 'p' ? 2 : 1) : kind === 'p' ? 7 : 8);
  if (g.mode) g.stop();
  layout();
  void ref.stage.setBoard(new Map([...startBoard()])).then(() => ref.stage.spotlight(sq));
}
function startBoard(): Map<string, [Side, Kind]> {
  const m = new Map<string, [Side, Kind]>(),
    back: Kind[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let f = 0; f < 8; f++) {
    const c = 'abcdefgh'[f];
    m.set(c + 1, ['w', back[f]]);
    m.set(c + 2, ['w', 'p']);
    m.set(c + 7, ['b', 'p']);
    m.set(c + 8, ['b', back[f]]);
  }
  return m;
}
export { startBoard };
actions.codex = (d) => openCodex(d.v);

actions.again = () => {
  const g = ref.game;
  closeDialog(true);
  if ((g.mode === 'online' || g.origin === 'online') && g.link) {
    g.link.rematch();
    toast(t('online.rematchSent'));
    return;
  }
  replay(g.origin ?? (g.mode === 'analysis' ? null : g.mode));
};
export { renderHome, SITE, desktop, isArtifact, setSetting };
