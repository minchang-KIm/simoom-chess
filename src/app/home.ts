import { $, html, mount, type Safe } from '../core/html.ts';
import { t } from '../core/i18n.ts';
import { cfg, setSetting } from '../core/settings.ts';
import { store } from '../core/store.ts';
import { VERSION } from '../core/platform.ts';
import { BOTS, type Bot } from '../chess/bots.ts';
import { Tree, type Side } from '../chess/tree.ts';
import { TCS } from '../net/peergame.ts';
import { actions, btn, ref, segAct, toast } from './ui.ts';
import { icon } from './icons.ts';
import type { Mode, Resume } from './game.ts';
import { updateBanner, updateState } from '../core/update.ts';
import { onlineResumable } from './online.ts';

export type HomeTab = 'bot' | 'raid' | 'online' | 'local' | 'analysis' | 'watch';
const TABS: HomeTab[] = ['bot', 'raid', 'online', 'local', 'analysis', 'watch'];
const LOCAL_TC = ['none', '3+2', '5+3', '10+5', '15+10', '30+0'];
const ONLINE_TC = ['1+0', '3+0', '3+2', '5+3', '10+5', '15+10'];

export const pick = {
  tab: 'bot' as HomeTab,
  bot: 2,
  white: 3,
  black: 6,
  color: 'w' as Side | 'r',
  tc: 'none',
  onlineTc: '5+3',
  fen: '',
  ...(store.get<Record<string, unknown>>('pick') ?? {}),
} as { tab: HomeTab; bot: number; white: number; black: number; color: Side | 'r'; tc: string; onlineTc: string; fen: string };
if (!TABS.includes(pick.tab)) pick.tab = 'bot';
for (const k of ['bot', 'white', 'black'] as const) if (!(pick[k] >= 0 && pick[k] < BOTS.length)) pick[k] = 2;
if (!LOCAL_TC.includes(pick.tc)) pick.tc = 'none';
if (!ONLINE_TC.includes(pick.onlineTc)) pick.onlineTc = '5+3';
const savePick = () => store.set('pick', { ...pick, fen: '' });

export const botName = (b: Bot) => t(`bot.${b.id}.name`);
export const botLevel = (b: Bot) => (b.label.startsWith('lvl.') ? t(b.label) : b.label);
export const botTag = (b: Bot) => `${botLevel(b)} ${t(`style.${b.style}`)}`;
export const portrait = (key: string) => ref.portraits[key] ?? '';
const nick = () => cfg.name.trim() || t('you');
const tcLabel = (k: string) => (k === 'none' ? t('tc.none') : k);

function roster(key: 'bot' | 'white' | 'black', cur: number): Safe {
  return html`<div class="roster">
    ${BOTS.map((b, i) => html`<button class="seal" data-act="pick" data-k="${key}" data-v="${i}" aria-pressed="${String(i === cur)}"><img src="${portrait(b.side + b.piece)}" alt="" width="44" height="44" /><b>${botName(b)}</b><small>${botLevel(b)}</small></button>`)}
  </div>`;
}
const tcRow = (list: string[], key: string, cur: string) =>
  html`<div class="field">
    <span class="lab">${t('home.time')}</span>
    <div class="ctl">
      ${segAct(
        'pick',
        key,
        list.map((k) => [k, tcLabel(k)] as [string, string]),
        cur,
      )}
    </div>
  </div>`;

function body(): Safe {
  const b = BOTS[pick.bot];
  switch (pick.tab) {
    case 'bot':
      return html`${roster('bot', pick.bot)}
        <div class="brief">
          <b>${t(`bot.${b.id}.title`)} ${botName(b)}</b><span>${botLevel(b)}, ${t(`style.${b.style}`)}</span><q>${t(`bot.${b.id}.line`)}</q>
        </div>
        <div class="field">
          <span class="lab">${t('home.side')}</span>
          <div class="ctl">
            ${segAct(
              'pick',
              'color',
              [
                ['w', t('side.w')],
                ['b', t('side.b')],
                ['r', t('side.r')],
              ],
              pick.color,
            )}
          </div>
        </div>
        ${tcRow(LOCAL_TC, 'tc', pick.tc)}
        <div class="row">${btn('go', t('home.start'), { cls: 'primary big' })}</div>`;
    case 'raid': {
      const i = Math.min(cfg.raid, 7),
        o = BOTS[i];
      return html`<ol class="ladder">
          ${BOTS.map((x, k) => html`<li class="${k < cfg.raid ? 'done' : k === i ? 'now' : ''}"><img src="${portrait(x.side + x.piece)}" alt="" width="36" height="36" /><span>${botName(x)}</span></li>`)}
        </ol>
        <div class="brief">
          <b>${cfg.raid >= 8 ? t('raid.cleared') : t('raid.next', { n: i + 1, name: botName(o) })}</b
          ><span>${t(`bot.${o.id}.title`)}, ${botLevel(o)}, ${t(`style.${o.style}`)}</span><q>${t(`bot.${o.id}.line`)}</q>
        </div>
        <div class="row">${btn('go', t('raid.start'), { cls: 'primary big' })}${cfg.raid ? btn('raidReset', t('raid.reset')) : ''}</div>`;
    }
    case 'online':
      return html`<div class="field">
          <span class="lab">${t('online.name')}</span>
          <div class="ctl">
            <input
              type="text"
              id="nick"
              maxlength="16"
              autocomplete="off"
              spellcheck="false"
              placeholder="${t('online.namePh')}"
              value="${cfg.name}"
            />
          </div>
        </div>
        ${tcRow(ONLINE_TC, 'onlineTc', pick.onlineTc)}
        <div class="row">${btn('quick', t('online.quick'), { cls: 'primary big' })}${btn('createRoom', t('online.create'))}</div>
        <div class="field">
          <span class="lab">${t('online.code')}</span>
          <div class="ctl join">
            <input
              type="text"
              id="code"
              maxlength="12"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              placeholder="${t('online.codePh')}"
            />${btn('joinRoom', t('online.join'))}
          </div>
        </div>
        <p class="note">${t('online.how')}</p>`;
    case 'local':
      return html`<p class="note">${t('local.desc')}</p>
        ${tcRow(LOCAL_TC, 'tc', pick.tc)}
        <div class="field">
          <span class="lab">FEN</span>
          <div class="ctl">
            <input type="text" id="fen" spellcheck="false" autocomplete="off" placeholder="${t('local.fenPh')}" value="${pick.fen}" />
          </div>
        </div>
        <div class="row">${btn('go', t('home.start'), { cls: 'primary big' })}</div>`;
    case 'analysis':
      return html`<p class="note">${t('analysis.desc')}</p>
        <div class="row">
          ${btn('go', t('analysis.blank'), { cls: 'primary big' })}${btn('import', t('analysis.import'), { ic: 'upload' })}${btn('archive', t('archive.title'), { ic: 'box' })}
        </div>`;
    case 'watch':
      return html`<h3>${t('side.w')}</h3>
        ${roster('white', pick.white)}
        <h3>${t('side.b')}</h3>
        ${roster('black', pick.black)}
        <div class="row">${btn('go', t('watch.start'), { cls: 'primary big' })}</div>`;
  }
}

export function renderHome() {
  const g = ref.game,
    saved = g.resumable(),
    on = onlineResumable(),
    up = updateState();
  mount(
    $('#home'),
    html` <header>
        <h1>SIMOOM</h1>
        <p>${t('home.tagline')}</p>
      </header>
      ${up.available ? html`<button class="banner" data-act="update">${icon('download')}<span>${updateBanner()}</span></button>` : ''}
      ${on ? html`<div class="banner"><span>${t('online.resume')}</span>${btn('resumeOnline', t('home.resume'), { cls: 'small primary' })}${btn('dropOnline', t('ui.discard'), { cls: 'small' })}</div>` : ''}
      ${saved ? html`<div class="banner"><span>${t('home.saved', { n: Math.ceil(saved.moves.length / 2) })}</span>${btn('resume', t('home.resume'), { cls: 'small primary' })}${btn('dropSaved', t('ui.discard'), { cls: 'small' })}</div>` : ''}
      <nav class="tabs" role="tablist">
        ${TABS.map((k) => html`<button role="tab" data-act="tab" data-v="${k}" aria-selected="${String(k === pick.tab)}">${t(`mode.${k}`)}</button>`)}
      </nav>
      <div id="setup" role="tabpanel">${body()}</div>
      <footer>
        ${btn('archive', t('archive.title'), { cls: 'ghost', ic: 'box' })}${btn('codex', t('codex.title'), { cls: 'ghost', ic: 'book' })}${btn('settings', t('settings.title'), { cls: 'ghost', ic: 'sun' })}<span
          class="ver"
          >v${VERSION}</span
        >
      </footer>`,
  );
}
const refreshSetup = () => mount($('#setup'), body());

actions.tab = (d) => {
  pick.tab = d.v as HomeTab;
  savePick();
  renderHome();
};
actions.pick = (d) => {
  const k = d.k as keyof typeof pick;
  (pick as Record<string, unknown>)[k] = typeof pick[k] === 'number' ? +d.v! : d.v;
  savePick();
  refreshSetup();
};
actions.raidReset = () => {
  setSetting('raid', 0);
  refreshSetup();
};
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === 'nick') setSetting('name', el.value.slice(0, 16));
  else if (el.id === 'fen') pick.fen = el.value.trim();
});

const human = (c: Side) => ({ name: nick(), tag: t(`faction.${c}`) });
export function launch() {
  const g = ref.game,
    tc = pick.tc === 'none' ? null : pick.tc,
    b = BOTS[pick.bot];
  if (pick.tab === 'bot') {
    const c: Side = pick.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : pick.color,
      o: Side = c === 'w' ? 'b' : 'w';
    void g.start({
      mode: 'bot',
      me: c,
      bots: { [o]: b },
      names: { [c]: nick(), [o]: botName(b) } as Record<Side, string>,
      tags: { [c]: human(c).tag, [o]: botTag(b) } as Record<Side, string>,
      tc,
    });
  } else if (pick.tab === 'raid') startRaid(Math.min(cfg.raid, 7));
  else if (pick.tab === 'watch') {
    const w = BOTS[pick.white],
      k = BOTS[pick.black];
    void g.start({
      mode: 'watch',
      me: null,
      bots: { w, b: k },
      names: { w: botName(w), b: botName(k) },
      tags: { w: botTag(w), b: botTag(k) },
    });
  } else if (pick.tab === 'local') {
    try {
      new Tree(pick.fen || undefined);
    } catch {
      toast(t('err.fen'));
      return;
    }
    void g.start({
      mode: 'local',
      me: null,
      names: { w: t('faction.w'), b: t('faction.b') },
      tags: { w: t('side.w'), b: t('side.b') },
      tc,
      fen: pick.fen,
    });
  } else if (pick.tab === 'analysis') void g.start({ mode: 'analysis', me: null, names: { w: t('side.w'), b: t('side.b') } });
}
/** After a language change, rename the sides of the game on the board (bots, default player labels). */
export function relabel() {
  const g = ref.game;
  if (!g.mode || g.mode === 'online') return;
  for (const c of ['w', 'b'] as Side[]) {
    const bot = g.bots[c];
    if (bot) {
      g.names[c] = botName(bot);
      g.tags[c] = botTag(bot);
    } else if (g.mode === 'local' || (g.mode === 'analysis' && g.origin === 'local')) {
      g.names[c] = t(`faction.${c}`);
      g.tags[c] = t(`side.${c}`);
    } else if (g.me === c && (g.mode === 'bot' || g.mode === 'raid' || g.origin === 'bot' || g.origin === 'raid')) {
      g.names[c] = nick();
      g.tags[c] = t(`faction.${c}`);
    }
  }
}
export function startRaid(i: number) {
  const b = BOTS[i];
  void ref.game.start({
    mode: 'raid',
    me: 'w',
    bots: { b },
    names: { w: nick(), b: botName(b) },
    tags: { w: t('faction.w'), b: botTag(b) },
    tc: null,
  });
}
export function replay(origin: Mode | null) {
  const g = ref.game;
  if (origin === 'raid') return startRaid(Math.max(0, g.raidIndex(g.bots.b ?? g.bots.w ?? BOTS[Math.min(cfg.raid, 7)])));
  if (origin === 'bot' || origin === 'watch' || origin === 'local') {
    pick.tab = origin;
    return launch();
  }
  pick.tab = 'analysis';
  launch();
}
actions.go = () => launch();
/** Put a saved game back on the board. */
export function resumeGame(s: Resume) {
  const find = (id?: string) => BOTS.find((b) => b.id === id);
  void ref.game.start({
    mode: s.mode,
    me: s.me,
    bots: { ...(find(s.w) ? { w: find(s.w) } : {}), ...(find(s.b) ? { b: find(s.b) } : {}) },
    names: s.names,
    tags: s.tags,
    tc: s.tc,
    fen: s.start,
    moves: s.moves,
    clock: s.clock ?? undefined,
    id: s.id,
  });
}
actions.resume = () => {
  const s = ref.game.resumable();
  if (s) resumeGame(s);
  else {
    store.del('game');
    renderHome();
  }
};
actions.dropSaved = () => {
  store.del('game');
  renderHome();
};
export { TCS };
