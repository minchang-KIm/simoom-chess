import './app/style.css';
import { $, html, mount } from './core/html.ts';
import { t, setLang } from './core/i18n.ts';
import { cfg, onSetting, setSetting, type Settings } from './core/settings.ts';
import { store } from './core/store.ts';
import { TARGET, desktop, reloadApp, reloadingApp } from './core/platform.ts';
import { initUpdates, onUpdateChange, updateBanner, updateState } from './core/update.ts';
import { Stage, type Quality } from './scene/stage';
import { Game, type GameEvent } from './app/game.ts';
import { actions, closeDialog, confirmDialog, dialog, initActions, ref, toast } from './app/ui.ts';
import { pick, relabel, renderHome, resumeGame } from './app/home.ts';
import {
  layout,
  markView,
  renderCards,
  renderClocks,
  renderDock,
  renderEval,
  renderLab,
  renderPanel,
  renderPlay,
  renderReviewProgress,
  ui,
} from './app/play.ts';
import { askPromotion, endDialog, maybeTips, openSettings, settingsOpen, startBoard } from './app/dialogs.ts';
import {
  acceptInvite,
  confirmLeave,
  drawOffer,
  leaveOnline,
  linkError,
  linkStatus,
  onlineFresh,
  probeOnline,
  onlineStarted,
  resumeOnline,
} from './app/online.ts';
import { initInput } from './app/input.ts';

setLang(cfg.lang);
document.title = t('app.title');

function fatal(key: string) {
  const boot = $('#boot');
  boot.classList.add('failed');
  mount($('#boot-msg'), html`${t(key)}`);
  const b = document.createElement('button');
  b.className = 'btn primary';
  b.textContent = t('err.reload');
  b.onclick = reloadApp;
  boot.append(b);
}
/** Web fonts that are drawn into textures (piece markers) must be ready first; never wait long for them. */
const fontsReady = () =>
  Promise.race([
    Promise.all([document.fonts.load('700 64px "Simoom Chess"', '\u265A'), document.fonts.load('700 32px "Hahmlet Variable"', 'SIMOOM')]),
    new Promise((r) => setTimeout(r, 3500)),
  ]).catch(() => {});

async function boot() {
  $('#boot-msg').textContent = t('boot.models');
  let stage: Stage;
  try {
    stage = new Stage($('#stage'));
  } catch {
    return fatal('err.webgl');
  }
  const game = new Game(stage);
  ref.stage = stage;
  ref.game = game;
  try {
    await Promise.all([
      stage.load((k) => {
        $('#boot-bar').style.width = `${Math.round(k * 100)}%`;
      }),
      fontsReady(),
      probeOnline(true),
    ]);
  } catch {
    return fatal('err.load');
  }

  // ---- settings -> scene
  const apply: Partial<Record<keyof Settings, () => void>> = {
    quality: () => stage.setQuality(cfg.quality),
    mood: () => stage.world.setMood(cfg.mood),
    brightness: () => stage.setBrightness(cfg.brightness),
    pace: () => {
      stage.pace = cfg.pace;
    },
    cinematic: () => {
      stage.cinematic = cfg.cinematic;
    },
    shake: () => {
      stage.allowShake = cfg.shake;
    },
    glyphs: () => {
      stage.glyphs = cfg.glyphs;
    },
    coords: () => {
      stage.world.coords.visible = cfg.coords;
    },
    master: () => stage.snd.set({ master: cfg.master, sfx: cfg.sfx, ambient: cfg.ambient, muted: cfg.muted }),
  };
  const forced = new URLSearchParams(location.search).get('q');
  for (const f of Object.values(apply)) f();
  if (forced === 'high' || forced === 'mid' || forced === 'low') stage.setQuality(forced);
  ref.portraits = stage.portraits();

  // ---- screens
  const homeShown = () => !$('#home').hidden;
  function showHome() {
    if (game.mode) game.stop();
    closeDialog(true);
    ui.sheet = false;
    $('#play').classList.remove('sheet');
    $('#play').hidden = true;
    $('#codex').hidden = true;
    $('#home').hidden = false;
    renderHome();
    // Another tab may have taken up or let go of the saved online game since this tab last looked.
    void probeOnline().then((changed) => {
      if (changed && homeShown()) renderHome();
    });
    layout();
    void stage.setBoard(startBoard()).then(() => {
      if (homeShown()) stage.setView('orbit');
    });
  }
  const flip = () => stage.setView(stage.view === 'white' ? 'black' : 'white');

  // ---- game -> interface
  game.ui = {
    promote: askPromotion,
    toast: (key, vars) => toast(t(key, vars)),
    ended: endDialog,
    drawOffer,
    linkStatus,
    linkError,
  };
  let reviewState = game.review.state;
  const onGame: Record<GameEvent, () => void> = {
    start: () => {
      $('#home').hidden = true;
      $('#codex').hidden = true;
      $('#play').hidden = false;
      reviewState = game.review.state;
      ui.tab = game.mode === 'analysis' ? 'lab' : 'moves';
      onlineStarted();
      renderPlay();
      layout();
      if (game.mode !== 'online') maybeTips();
    },
    move: renderPlay,
    nav: renderPlay,
    clock: renderClocks,
    lab: () => {
      renderEval();
      renderLab();
    },
    review: () => {
      const s = game.review.state;
      if (s !== reviewState) {
        reviewState = s;
        if (s !== 'idle') ui.tab = 'review';
        renderPlay();
      } else if (s === 'running') renderReviewProgress();
      else renderPlay();
    },
    over: renderPlay,
    state: () => {
      renderCards();
      renderDock();
    },
    book: renderPanel,
  };
  game.on((e) => onGame[e]());
  stage.onView = (v) => {
    markView(v);
    renderCards();
    renderEval();
  };
  stage.onSlow = () => {
    const next = ({ high: 'mid', mid: 'low' } as Record<string, Quality | undefined>)[cfg.quality];
    if (next) {
      setSetting('quality', next);
      toast(t('perf.lowered'), undefined, 6000);
    }
  };
  stage.onLost = () => {
    dialog(
      html`<h2>${t('err.lost')}</h2>
        <div class="row end"><button class="btn primary" id="reload" autofocus>${t('err.reload')}</button></div>`,
    );
    $('#reload').onclick = reloadApp;
  };

  onSetting((k) => {
    (k === 'sfx' || k === 'ambient' || k === 'muted' ? apply.master : apply[k])?.();
    if (k === 'lang') {
      setLang(cfg.lang);
      document.title = t('app.title');
      relabel();
      if (homeShown()) renderHome();
      else if (game.mode) renderPlay();
      if (settingsOpen()) openSettings();
    } else if (k === 'muted') renderDock();
    else if (k === 'legal' || k === 'arrows' || k === 'premove') game.decorate();
    else if (k === 'notation') renderPanel();
    else if (k === 'evalbar' || k === 'lines') {
      game.refreshLab();
      renderEval();
    } else if (k === 'raid' && homeShown()) renderHome();
  });

  // ---- actions
  initActions();
  actions.menu = () => {
    if (game.mode === 'online' && !game.over) return confirmLeave(showHome);
    if (game.link) leaveOnline();
    showHome();
  };
  actions.undo = () => game.undo();
  actions.hint = () => void game.askHint();
  actions.resign = () => confirmDialog(t('hud.resign'), t('hud.resignAsk'), t('hud.resign'), () => game.resign(), true);
  actions.draw = () => game.offerDraw();
  actions.analyse = () => {
    if (game.live && !game.over && game.mode !== 'watch')
      confirmDialog(t('hud.analyse'), t('lab.stopAsk'), t('hud.analyse'), () => game.toAnalysis());
    else game.toAnalysis();
  };
  actions.review = (d) => {
    closeDialog(true);
    if (game.review.state === 'done' && game.mode === 'analysis' && !d.again) {
      ui.tab = 'review';
      renderPanel();
    } else void game.startReview();
  };
  actions.muteToggle = () => void setSetting('muted', !cfg.muted);
  initInput({ flip, menu: () => actions.menu({}, document.body, new Event('click')) });
  addEventListener('resize', layout);
  setInterval(() => game.tick(), 100);

  // ---- updates
  let told = false;
  onUpdateChange(() => {
    if (homeShown()) renderHome();
    if (settingsOpen()) openSettings();
    if (updateState().available && !told && !homeShown() && (!game.live || game.over)) {
      told = true;
      toast(updateBanner(), { label: t('update.now'), run: () => actions.update({}, document.body, new Event('click')) });
    }
  });
  initUpdates();

  // ---- first screen
  await stage.setBoard(startBoard());
  showHome();
  stage.start();
  const bootEl = $('#boot');
  bootEl.classList.add('done');
  setTimeout(() => {
    bootEl.hidden = true;
  }, 700);

  // An invitation link (#join=CODE) or a game interrupted moments ago takes over from the menu.
  const invite = () => {
    const m = /[#&]join=([A-Za-z0-9]{6,12})\b/.exec(location.hash);
    if (!m) return false;
    history.replaceState(null, '', location.pathname + location.search);
    if (game.mode === 'online' && !game.over) return true;
    if (game.mode) showHome();
    pick.tab = 'online';
    renderHome();
    acceptInvite(m[1]);
    return true;
  };
  addEventListener('hashchange', invite);
  if (!invite() && onlineFresh()) void resumeOnline();

  // Hosted previews reload the page when a new version is published: hand the game on the board across that reload.
  const hot = (
    window as unknown as { claude?: { hot?: { snapshot?(f: () => unknown): void; ready?(f: (d: unknown) => void): void; data?: unknown } } }
  ).claude?.hot;
  hot?.snapshot?.(() => ({ game: game.snapshot() }));
  const restore = (d: unknown) => {
    const saved = Game.readResume((d as { game?: unknown } | null)?.game);
    if (saved && !game.mode) resumeGame(saved);
  };
  if (hot?.ready) hot.ready(restore);
  else if (hot?.data) restore(hot.data);

  if (TARGET === 'web' && !desktop)
    addEventListener('beforeunload', (e) => {
      if (game.mode === 'online' && !game.over && !reloadingApp()) e.preventDefault();
    });
  // Test hook, enabled only by a local storage flag or in development.
  if (import.meta.env.DEV || store.get('dev.hook'))
    (window as unknown as { simoom: unknown }).simoom = { stage, game, cfg, setSetting, actions, showHome };
  document.documentElement.dataset.ready = '1';
}
void boot();
