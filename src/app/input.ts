import { $ } from '../core/html.ts';
import { cfg, setSetting } from '../core/settings.ts';
import { closeDialog, dialogOpen, ref, trapFocus } from './ui.ts';
import { NOTE_COLORS } from './theme.ts';
import type { View } from '../scene/stage';

const VIEWS: View[] = ['white', 'black', 'top', 'side', 'low', 'piece', 'orbit'];
const noteColor = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }) =>
  e.shiftKey ? NOTE_COLORS.shift : e.ctrlKey || e.metaKey ? NOTE_COLORS.ctrl : e.altKey ? NOTE_COLORS.alt : NOTE_COLORS.plain;

/**
 * Pointer and keyboard control of the board.
 * Left button or touch: select, then click a target; or drag a piece. Dragging empty ground turns the camera.
 * Right button: click marks a square, drag draws an arrow (as on chess.com and Lichess).
 */
export function initInput(hooks: { flip(): void; menu(): void }) {
  const stage = ref.stage,
    cv = stage.r.domElement;
  const g = () => ref.game;
  const square = (x: number, y: number) => stage.pick(x, y) ?? stage.pickFloor(x, y);
  let down: { x: number; y: number; sq: string | null; drag: boolean; id: number } | null = null;
  let right: { from: string | null; id: number } | null = null;
  let hover: string | null = null;
  const playing = () => !$('#play').hidden && !dialogOpen();

  function click(x: number, y: number) {
    const game = g(),
      q = square(x, y);
    if (!game.mode || !q) {
      if (game.sel) {
        game.sel = null;
        game.decorate();
      }
      return;
    }
    const piece = game.pieceAt(q),
      mine = !!piece && piece[0] === game.turn;
    if (game.canMove()) {
      if (game.sel && game.legal(game.sel).some((m) => m.to === q)) {
        void game.tryMove(game.sel, q);
        return;
      }
      game.sel = mine && q !== game.sel ? q : null;
      if (game.sel) stage.snd.tick();
      game.decorate();
      return;
    }
    // Not our turn in a live game: queue a move for when it is.
    const waitingTurn =
      game.live && !game.over && game.atEnd && game.me !== null && game.turn !== game.me && cfg.premove && game.mode !== 'watch';
    if (!waitingTurn) return;
    const own = !!piece && piece[0] === game.me;
    if (game.sel && q !== game.sel) {
      game.pre = [game.sel, q];
      game.sel = null;
    } else if (game.pre && !own) game.pre = null;
    else game.sel = own && q !== game.sel ? q : null;
    game.decorate();
  }

  cv.addEventListener(
    'pointerdown',
    (e) => {
      stage.snd.unlock();
      if (!playing()) return;
      if (e.button === 2) {
        right = { from: square(e.clientX, e.clientY), id: e.pointerId };
        stage.ctl.enabled = false;
        e.preventDefault();
        return;
      }
      if (e.button !== 0 || !e.isPrimary) {
        down = null;
        return;
      }
      const game = g(),
        q = game.mode ? stage.pick(e.clientX, e.clientY) : null,
        p = q ? game.pieceAt(q) : null;
      const grab =
        !!q &&
        !!p &&
        ((game.canMove() && p[0] === game.turn) || (game.live && !game.over && game.me !== null && p[0] === game.me && cfg.premove));
      down = { x: e.clientX, y: e.clientY, sq: grab ? q : null, drag: false, id: e.pointerId };
      if (grab) stage.ctl.enabled = false; // the gesture belongs to the piece, not the camera
      if (game.notes.arrows.length || game.notes.squares.size) game.note('clear');
    },
    true,
  );

  addEventListener('pointermove', (e) => {
    if (down && e.pointerId === down.id) {
      if (!down.drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 9) {
        down.drag = true;
        if (down.sq) {
          const game = g();
          game.sel = down.sq;
          game.decorate();
          cv.classList.add('grabbing');
        }
      }
      return;
    }
    if (e.pointerType !== 'mouse' || e.target !== cv || !playing()) {
      if (hover) {
        hover = null;
        stage.focus(g().sel, null);
        cv.classList.remove('can');
      }
      return;
    }
    const game = g(),
      q = game.mode ? stage.pick(e.clientX, e.clientY) : null,
      p = q ? game.pieceAt(q) : null;
    const can =
      !!q &&
      ((!!p && game.canMove() && p[0] === game.turn) || (!!game.sel && game.canMove() && game.legal(game.sel).some((m) => m.to === q)));
    const h = can ? q : null;
    if (h !== hover) {
      hover = h;
      stage.focus(game.sel, h);
      cv.classList.toggle('can', !!h);
    }
  });

  addEventListener('pointerup', (e) => {
    if (right && e.pointerId === right.id) {
      const r = right;
      right = null;
      stage.ctl.enabled = true;
      const to = e.target === cv ? square(e.clientX, e.clientY) : null,
        game = g();
      if (!game.mode || !r.from || !to) return;
      if (to === r.from) game.note('square', to, '', noteColor(e));
      else game.note('arrow', r.from, to, noteColor(e));
      return;
    }
    const d = down;
    if (!d || e.pointerId !== d.id) return;
    down = null;
    stage.ctl.enabled = true;
    cv.classList.remove('grabbing');
    if (!playing()) return;
    if (!d.drag) {
      if (e.target === cv) click(e.clientX, e.clientY);
      return;
    }
    if (!d.sq) return; // the drag turned the camera
    const game = g(),
      to = e.target === cv ? square(e.clientX, e.clientY) : null;
    if (to && to !== d.sq) {
      if (game.canMove() && game.legal(d.sq).some((m) => m.to === to)) {
        void game.tryMove(d.sq, to);
        return;
      }
      if (!game.canMove() && game.live && !game.over && cfg.premove && game.me !== null && game.turn !== game.me) {
        game.pre = [d.sq, to];
        game.sel = null;
        game.decorate();
        return;
      }
    }
    game.sel = null;
    game.decorate();
  });
  addEventListener('pointercancel', () => {
    down = null;
    right = null;
    stage.ctl.enabled = true;
    cv.classList.remove('grabbing');
  });
  addEventListener('blur', () => {
    down = null;
    right = null;
    stage.ctl.enabled = true;
  });

  addEventListener('keydown', (e) => {
    trapFocus(e);
    const el = e.target as HTMLElement;
    if (e.key === 'Escape') {
      if (dialogOpen()) {
        closeDialog();
        e.preventDefault();
        return;
      }
      if (!$('#play').hidden && $('#play').classList.contains('sheet')) {
        $('#play').classList.remove('sheet');
        return;
      }
      const game = g();
      if (game.sel || game.pre) {
        game.sel = null;
        game.pre = null;
        game.decorate();
      }
      return;
    }
    if (el.matches?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey || dialogOpen() || $('#play').hidden) return;
    const game = g();
    const v = VIEWS['1234567'.indexOf(e.key)];
    if (v) {
      stage.setView(v, game.sel ?? undefined);
      return;
    }
    switch (e.key) {
      case 'ArrowLeft':
        game.step('prev');
        break;
      case 'ArrowRight':
        game.step('next');
        break;
      case 'ArrowUp':
        game.step('first');
        break;
      case 'ArrowDown':
        game.step('last');
        break;
      case 'f':
      case 'F':
      case 'ㄹ':
        hooks.flip();
        break;
      case 'm':
      case 'M':
      case 'ㅡ':
        setSetting('muted', !cfg.muted);
        break;
      default:
        return;
    }
    e.preventDefault();
  });
}
