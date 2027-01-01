import { $, html, mount, type Safe } from '../core/html.ts';
import { t } from '../core/i18n.ts';
import { cfg, setSetting, type Settings } from '../core/settings.ts';
import { icon } from './icons.ts';
import type { Game } from './game.ts';
import type { Stage } from '../scene/stage';

/** Shared references, filled in once at boot. */
export const ref = {} as { game: Game; stage: Stage; portraits: Record<string, string> };

// ---- click actions: <button data-act="name" data-x="..."> dispatches to actions.name(dataset, element, event)
type Action = (d: DOMStringMap, el: HTMLElement, e: Event) => void;
export const actions: Record<string, Action> = {};
export function initActions() {
  document.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-act]');
    if (!el || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
    ref.stage.snd.unlock();
    const f = actions[el.dataset.act!];
    if (f) {
      if (el.tagName === 'BUTTON' && !el.classList.contains('quiet')) ref.stage.snd.ui();
      f(el.dataset, el, e);
    }
  });
  // Settings controls: data-set="key" on a button (with data-val), checkbox, range, select or text field.
  const write = (el: HTMLElement) => {
    const key = el.dataset.set as keyof Settings | undefined;
    if (!key) return;
    const cur = cfg[key];
    let v: unknown =
      el instanceof HTMLInputElement
        ? el.type === 'checkbox'
          ? el.checked
          : el.type === 'range'
            ? +el.value
            : el.value.trim()
        : el instanceof HTMLSelectElement
          ? el.value
          : el.dataset.val;
    if (typeof cur === 'number' && typeof v === 'string') v = +v;
    if (typeof cur === 'boolean' && typeof v === 'string') v = v === '1';
    if (setSetting(key, v as never) && el.tagName === 'BUTTON')
      for (const b of el.parentElement!.querySelectorAll<HTMLElement>('[data-set]')) b.setAttribute('aria-pressed', String(b === el));
  };
  document.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('button[data-set]');
    if (el) write(el);
  });
  document.addEventListener('input', (e) => {
    const el = e.target as HTMLElement;
    if (el.dataset?.set && !(el instanceof HTMLInputElement && el.type === 'text')) write(el);
  });
  document.addEventListener('change', (e) => {
    const el = e.target as HTMLElement;
    if (el.dataset?.set) write(el);
  });
}

// ---- small building blocks
export const btn = (
  act: string,
  label: string,
  opt: { cls?: string; ic?: string; data?: Record<string, string | number>; disabled?: boolean; title?: string } = {},
): Safe =>
  html`<button
    class="btn ${opt.cls ?? ''}"
    data-act="${act}"
    ${opt.disabled ? 'disabled' : ''}
    ${opt.title ? html`title="${opt.title}" aria-label="${opt.title}"` : ''}
    ${Object.entries(opt.data ?? {}).map(([k, v]) => html`data-${k}="${v}" `)}
  >
    ${opt.ic ? icon(opt.ic) : ''}${label ? html`<span>${label}</span>` : ''}
  </button>`;
/** Segmented choice bound to a setting. */
export const segSet = <K extends keyof Settings>(key: K, opts: [Settings[K], string][]): Safe =>
  html`<div class="seg" role="group">
    ${opts.map(([v, label]) => html`<button data-set="${key}" data-val="${typeof v === 'boolean' ? (v ? '1' : '') : v}" aria-pressed="${String(cfg[key] === v)}">${label}</button>`)}
  </div>`;
/** Segmented choice that fires an action. */
export const segAct = (act: string, k: string, opts: [string, string][], cur: string): Safe =>
  html`<div class="seg" role="group">
    ${opts.map(([v, label]) => html`<button data-act="${act}" data-k="${k}" data-v="${v}" aria-pressed="${String(cur === v)}">${label}</button>`)}
  </div>`;
export const rangeSet = (key: keyof Settings, min: number, max: number, step: number): Safe =>
  html`<input
    class="range"
    type="range"
    data-set="${key}"
    min="${min}"
    max="${max}"
    step="${step}"
    value="${cfg[key] as number}"
    aria-label="${t(`settings.${key}`)}"
  />`;
export const field = (label: string, control: Safe, hint?: string): Safe =>
  html`<div class="field">
    <span class="lab">${label}</span>
    <div class="ctl">${control}${hint ? html`<small>${hint}</small>` : ''}</div>
  </div>`;

// ---- toasts
let toastTimer = 0;
export function toast(text: string, action?: { label: string; run: () => void }, ms = 3200) {
  const el = $('#toast');
  mount(el, html`<span>${text}</span>${action ? html`<button class="btn small" id="toast-act">${action.label}</button>` : ''}`);
  if (action)
    $('#toast-act').onclick = () => {
      el.classList.remove('on');
      action.run();
    };
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('on'), action ? Math.max(ms, 9000) : ms);
}

// ---- dialogs
let onClose: (() => void) | null = null;
let lastFocus: HTMLElement | null = null;
export function dialog(body: Safe, opt: { cls?: string; onClose?: () => void; label?: string } = {}) {
  const d = $('#dialog');
  if ($('#modal').hidden) lastFocus = document.activeElement as HTMLElement | null;
  d.className = `slab ${opt.cls ?? ''}`;
  d.setAttribute('aria-label', opt.label ?? '');
  mount(
    d,
    html`<button class="btn icon ghost x" data-act="close" title="${t('ui.close')}" aria-label="${t('ui.close')}">${icon('close')}</button
      >${body}`,
  );
  onClose = opt.onClose ?? null;
  $('#modal').hidden = false;
  d.scrollTop = 0;
  (
    d.querySelector<HTMLElement>('[autofocus]') ??
    d.querySelector<HTMLElement>('.primary') ??
    d.querySelector<HTMLElement>('button:not(.x)')
  )?.focus({ preventScroll: true });
}
export function closeDialog(silent = false) {
  if ($('#modal').hidden) return;
  $('#modal').hidden = true;
  mount($('#dialog'), '');
  const f = onClose;
  onClose = null;
  if (!silent) f?.();
  lastFocus?.focus?.({ preventScroll: true });
}
export const dialogOpen = () => !$('#modal').hidden;
export function confirmDialog(title: string, body: string, ok: string, run: () => void, danger = false) {
  dialog(
    html`<h2>${title}</h2>
      ${body ? html`<p>${body}</p>` : ''}
      <div class="row end">
        ${btn('close', t('ui.cancel'))}<button class="btn ${danger ? 'danger' : 'primary'}" id="ok" autofocus>${ok}</button>
      </div>`,
  );
  $('#ok').onclick = () => {
    closeDialog(true);
    run();
  };
}
actions.close = () => closeDialog();

/** Keep Tab inside the open dialog. */
export function trapFocus(e: KeyboardEvent) {
  if (e.key !== 'Tab' || !dialogOpen()) return;
  const items = [...$('#dialog').querySelectorAll<HTMLElement>('button, input, select, textarea, a[href]')].filter(
    (x) => !(x as HTMLButtonElement).disabled && x.offsetParent !== null,
  );
  if (!items.length) return;
  const first = items[0],
    last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

export async function copyText(text: string, okKey = 'ui.copied') {
  try {
    await navigator.clipboard.writeText(text);
    toast(t(okKey));
  } catch {
    // Clipboard access can be refused (embedded frames): show the text so it can be copied by hand.
    dialog(
      html`<h2>${t('ui.copyManual')}</h2>
        <textarea class="mono" rows="8" readonly autofocus>${text}</textarea>`,
    );
    ($('#dialog textarea') as HTMLTextAreaElement).select();
  }
}
export function downloadText(name: string, text: string) {
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }));
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch {
    void copyText(text);
  }
}
export const fmtClock = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  if (s < 20) return s.toFixed(1);
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};
