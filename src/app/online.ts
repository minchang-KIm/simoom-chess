import { $, html } from '../core/html.ts';
import { t } from '../core/i18n.ts';
import { cfg } from '../core/settings.ts';
import { tabStore } from '../core/store.ts';
import { SITE, TARGET, isArtifact } from '../core/platform.ts';
import { normCode } from '../net/peergame.ts';
import type { Link, LinkError, LinkStatus } from '../net/link.ts';
import { p2pSeat, seatTaken, serverSeat } from '../net/seat.ts';
import { actions, btn, closeDialog, confirmDialog, copyText, dialog, ref, toast } from './ui.ts';
import { icon } from './icons.ts';
import { pick, renderHome } from './home.ts';

// ---- which connection to use
let guest = '';
/** The name shown to the opponent: the chosen one, or a throwaway guest label. */
export function onlineName(): string {
  guest ||= `${t('online.guest')} ${100 + Math.floor(Math.random() * 900)}`;
  return cfg.name.trim() || guest;
}
let sameOrigin: string | null | undefined;
/**
 * The bundled game server marks its responses with a header; static hosting (GitHub Pages and the like) does not.
 * The probe asks for a file every build has, so a static host logs no failed request.
 */
async function ownServer(): Promise<string | null> {
  if (sameOrigin !== undefined) return sameOrigin;
  sameOrigin = null;
  if (TARGET !== 'web' || !/^https?:$/.test(location.protocol) || /\.github\.io$/i.test(location.hostname)) return null;
  try {
    const r = await fetch(new URL('version.json', document.baseURI), { cache: 'no-store', signal: AbortSignal.timeout(2500) });
    if (r.ok && r.headers.get('x-simoom-server') === 'ws')
      sameOrigin = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  } catch {
    /* offline or static hosting */
  }
  return sameOrigin;
}
async function makeLink(): Promise<Link> {
  const ev = ref.game.events();
  const url = cfg.transport === 'p2p' ? null : cfg.server || (await ownServer());
  if (url) return new (await import('../net/server.ts')).ServerLink(url, ev);
  return new (await import('../net/p2p.ts')).P2PLink(ev);
}
function blocked(): boolean {
  if (!isArtifact) return false;
  dialog(
    html`<h2>${t('mode.online')}</h2>
      <p>${t('online.artifact')}</p>
      <div class="row end">
        <a class="btn primary" href="${SITE}" target="_blank" rel="noopener noreferrer" autofocus>${t('online.openSite')}</a>
      </div>`,
  );
  return true;
}

// ---- waiting room
let waiting = false;
function drop() {
  const g = ref.game;
  if (g.mode !== 'online') {
    g.link?.cancel();
    g.link = null;
  }
  waiting = false;
}
const relayLine = (n: number) => html`<p class="meta">${n > 0 ? t('online.relays', { n }) : t('online.relays0')}</p>`;
export function linkStatus(s: LinkStatus) {
  const g = ref.game;
  if (g.mode === 'online' && !g.over) return; // a game is on the board; matchmaking notices are stale
  waiting = true;
  const spin = html`<div class="wait" aria-hidden="true"><i></i><i></i><i></i></div>`;
  const opt = { cls: 'online', onClose: drop };
  if (s.kind === 'connect')
    dialog(
      html`<h2>${t('online.connecting')}</h2>
        ${spin}
        <p>${t('online.connectingHint')}</p>
        <div class="row end">${btn('close', t('ui.cancel'))}</div>`,
      opt,
    );
  else if (s.kind === 'search') {
    // Only the relay count changes while searching: update it in place so focus and animation are left alone.
    const line = $('#dialog [data-relays]');
    if (line && line.dataset.relays === s.tc) {
      line.textContent = s.relays > 0 ? t('online.relays', { n: s.relays }) : t('online.relays0');
      return;
    }
    dialog(
      html`<h2>${t('online.searching')}</h2>
        ${spin}
        <p>${t('online.searchingHint', { tc: s.tc })}</p>
        <p class="meta" data-relays="${s.tc}">${s.relays > 0 ? t('online.relays', { n: s.relays }) : t('online.relays0')}</p>
        <div class="row end">${btn('close', t('ui.cancel'))}</div>`,
      opt,
    );
  } else if (s.kind === 'room') {
    if ($('#dialog [data-code]')?.dataset.code === s.code) return;
    dialog(
      html`<h2>${t('online.roomTitle')}</h2>
        <output class="code" data-code="${s.code}">${s.code}</output>
        <p>${t('online.roomHint')}</p>
        <div class="row end">
          ${btn('close', t('online.closeRoom'))}${btn('copyCode', t('online.copyCode'), { ic: 'copy', data: { v: s.code } })}${btn('copyInvite', t('online.copyLink'), { ic: 'link', cls: 'primary', data: { v: s.code } })}
        </div>`,
      opt,
    );
  } else {
    if ($('#dialog [data-join]')?.dataset.join === s.code) return;
    dialog(
      html`<h2 data-join="${s.code}">${t('online.joining', { code: s.code })}</h2>
        ${spin}
        <p>${t('online.joinHint')}</p>
        ${relayLine(s.relays)}
        <div class="row end">${btn('close', t('ui.cancel'))}</div>`,
      opt,
    );
  }
}
/** The board took over: the waiting room is no longer needed. */
export function onlineStarted() {
  if (!waiting) return;
  waiting = false;
  closeDialog(true);
}
export function linkError(code: LinkError) {
  const g = ref.game;
  if (code === 'nat' && waiting) {
    toast(t('err.link.nat'), undefined, 6000);
    return;
  }
  if (g.mode === 'online' && !g.over) {
    toast(t(`err.link.${code}`), undefined, 6000);
    return;
  }
  waiting = false;
  g.link = null;
  closeDialog(true);
  dialog(
    html`<h2>${t('mode.online')}</h2>
      <p>${t(`err.link.${code}`)}</p>
      <div class="row end">
        ${code === 'version' ? btn('checkUpdate', t('update.check'), { ic: 'refresh' }) : ''}${btn('close', t('ui.close'), { cls: 'primary' })}
      </div>`,
  );
  if (!$('#home').hidden) renderHome();
}
export function drawOffer() {
  const g = ref.game;
  dialog(
    html`<h2>${t('online.drawTitle')}</h2>
      <p>${t('online.drawBody')}</p>
      <div class="row end">${btn('drawNo', t('online.decline'))}${btn('drawYes', t('online.accept'), { cls: 'primary' })}</div>`,
    {
      onClose: () => {
        if (g.offered) g.declineDraw();
      },
    },
  );
}
actions.drawYes = () => {
  closeDialog(true);
  ref.game.offerDraw();
};
actions.drawNo = () => closeDialog();

// ---- starting and leaving
async function begin(run: (l: Link) => void) {
  if (blocked()) return;
  const g = ref.game;
  g.link?.cancel();
  linkStatus({ kind: 'connect' });
  let link: Link;
  try {
    link = await makeLink();
  } catch {
    linkError(navigator.onLine === false ? 'offline' : 'blocked');
    return;
  }
  if (!waiting) return; // cancelled while the connection code was loading
  g.link = link;
  run(link);
}
actions.quick = () => void begin((l) => l.quick(pick.onlineTc, onlineName()));
actions.createRoom = () => void begin((l) => l.create(pick.onlineTc, onlineName(), 'r'));
export function joinRoom(raw: string) {
  const code = normCode(raw);
  if (code.length < 6) {
    toast(t('err.link.no-room'));
    return;
  }
  void begin((l) => l.join(code, onlineName()));
}
actions.joinRoom = () => joinRoom(($('#code') as HTMLInputElement | null)?.value ?? '');
export const inviteUrl = (code: string) =>
  `${TARGET === 'web' && /^https?:$/.test(location.protocol) ? location.origin + location.pathname : SITE}#join=${code}`;
actions.copyCode = (d) => void copyText(d.v ?? '');
actions.copyInvite = (d) => void copyText(inviteUrl(d.v ?? ''));

interface P2PSaved {
  code?: string;
  at?: number;
  game?: { over?: unknown; host?: unknown };
}
const p2pSaved = () => {
  const r = tabStore.get<P2PSaved>('online.p2p');
  return r && typeof r.code === 'string' && typeof r.at === 'number' && r.game && !r.game.over && Date.now() - r.at < 2 * 3600e3 ? r : null;
};
const serverSaved = () => {
  const r = tabStore.get<{ token?: string; url?: string }>('online.server');
  return r && typeof r.token === 'string' && r.token && typeof r.url === 'string' && /^wss?:\/\//.test(r.url)
    ? (r as { token: string; url: string })
    : null;
};
/** The saved game is on the board of another tab of this browser: this tab must not pick it up as well. */
let elsewhere = false;
/**
 * Find out whether another tab is playing the saved game. Resolves true when the answer changed.
 * With `patient`, a seat this tab itself saved gets a second look: after a reload the old page may still be letting go.
 */
export async function probeOnline(patient = false): Promise<boolean> {
  const seat = () => {
    const p = p2pSaved(),
      s = serverSaved();
    return p ? p2pSeat(normCode(p.code!), !!p.game!.host) : s ? serverSeat(s.token) : '';
  };
  const was = elsewhere;
  let id = seat();
  elsewhere = !!id && !isArtifact && (await seatTaken(id));
  if (elsewhere && patient && (tabStore.own('online.p2p') || tabStore.own('online.server'))) {
    await new Promise((r) => setTimeout(r, 1500));
    id = seat();
    elsewhere = !!id && (await seatTaken(id));
  }
  return was !== elsewhere;
}
export const onlineResumable = () => !isArtifact && !elsewhere && !!(p2pSaved() || serverSaved());
/** True when the interrupted game is recent enough that picking it up without asking is clearly wanted (a reload). */
export const onlineFresh = () => {
  const r = p2pSaved();
  return !isArtifact && !elsewhere && !!r && Date.now() - r.at! < 90e3;
};
export async function resumeOnline() {
  const g = ref.game,
    ev = g.events(),
    s = serverSaved();
  await probeOnline();
  if (elsewhere) {
    toast(t('err.link.elsewhere'), undefined, 6000);
    if (!$('#home').hidden) renderHome();
    return;
  }
  try {
    const link: Link = p2pSaved()
      ? new (await import('../net/p2p.ts')).P2PLink(ev)
      : s
        ? new (await import('../net/server.ts')).ServerLink(s.url, ev)
        : (null as never);
    if (!link) throw new Error('none');
    g.link = link;
    if (await link.resume()) return;
  } catch {
    /* fall through */
  }
  g.link = null;
  dropOnline();
  toast(t('err.link.gone'));
}
export function dropOnline() {
  tabStore.del('online.p2p');
  tabStore.del('online.server');
  if (!$('#home').hidden) renderHome();
}
actions.resumeOnline = () => void resumeOnline();
actions.dropOnline = () => dropOnline();

/** Leave the online game that is on the board (resigning it when it is still being played). */
export function leaveOnline() {
  const g = ref.game;
  g.link?.leave();
  g.link = null;
}
export function confirmLeave(then: () => void) {
  confirmDialog(
    t('hud.menu'),
    t('online.leaveAsk'),
    t('online.leave'),
    () => {
      leaveOnline();
      then();
    },
    true,
  );
}

/** An invitation link was opened: ask for a name once, then join. */
export function acceptInvite(raw: string) {
  const code = normCode(raw);
  if (code.length < 6) return;
  if (blocked()) return;
  dialog(
    html`<h2>${t('online.invited')}</h2>
      <p>${t('online.invitedBody', { code })}</p>
      <div class="field">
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
      <div class="row end">
        ${btn('close', t('ui.cancel'))}<button class="btn primary" id="invite-go" autofocus>
          ${icon('play')}<span>${t('online.join')}</span>
        </button>
      </div>`,
  );
  $('#invite-go').onclick = () => {
    closeDialog(true);
    joinRoom(code);
  };
}
