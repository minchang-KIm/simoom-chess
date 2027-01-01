import { store } from './store.ts';
import { cmpVersion, pickAsset, type Asset } from './semver.ts';
import { VERSION, TARGET, REPO, REPO_URL, desktop, isAndroidApp, plat, reloadApp } from './platform.ts';
import { t, uiText } from './i18n.ts';

/**
 * How a new version reaches this copy of the game:
 *  - web: the service worker downloads the new build in the background, then one reload switches to it;
 *  - Windows / Linux AppImage: the desktop shell downloads the signed-by-hash installer and restarts into it;
 *  - macOS, .deb and Android: a notice with the matching download from the GitHub release.
 */
export type UpdateKind = 'reload' | 'restart' | 'download';
export interface UpdateState {
  available: boolean;
  version: string;
  kind: UpdateKind;
  url: string;
  page: string;
  checking: boolean;
  checked: boolean;
  percent: number;
  failed: boolean;
}

const LATEST = `${REPO_URL}/releases/latest`;
const state: UpdateState = {
  available: false,
  version: '',
  kind: 'reload',
  url: '',
  page: LATEST,
  checking: false,
  checked: false,
  percent: 0,
  failed: false,
};
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const updateState = (): Readonly<UpdateState> => state;
export const onUpdateChange = (cb: () => void) => {
  subs.add(cb);
};
const newer = () => !!state.version && cmpVersion(state.version, VERSION) > 0;
export const updateBanner = () => (newer() ? t('update.banner', { v: state.version }) : t('update.bannerPlain'));
export const updateTitle = () => (newer() ? t('update.available', { v: state.version }) : t('update.availablePlain'));

// ---- web: service worker
let reg: ServiceWorkerRegistration | null = null;
let reloading = false;
let lastPoll = 0;

async function announce() {
  try {
    const r = await fetch('./version.json', { cache: 'no-store' });
    const j = (await r.json()) as { version?: unknown };
    if (typeof j.version === 'string' && /^\d+\.\d+\.\d+([-+][\w.]+)?$/.test(j.version)) state.version = j.version;
  } catch {
    /* the notice works without a number */
  }
  state.available = true;
  state.kind = 'reload';
  state.checking = false;
  state.checked = true;
  emit();
}
function swap() {
  if (!reg?.waiting) return false;
  reloading = true;
  reg.waiting.postMessage('skip');
  return true;
}
async function initWeb() {
  const sw = navigator.serviceWorker;
  try {
    reg = await sw.register('./sw.js', { updateViaCache: 'none' });
  } catch {
    return;
  }
  // Files loaded before the worker was in control (the whole first visit) are handed to it for offline use.
  const warm = async () => {
    // Ask for the font files behind every string of the interface first, so screens not visited yet also work offline.
    const text = uiText();
    await Promise.allSettled([
      document.fonts.load('15px "Pretendard Variable"', text),
      document.fonts.load('23px "Hahmlet Variable"', text),
    ]);
    sw.controller?.postMessage({
      type: 'warm',
      fonts: performance
        .getEntriesByType('resource')
        .map((e) => e.name)
        .filter((n) => n.endsWith('.woff2')),
    });
  };
  setTimeout(() => void warm(), 6000);
  let hadController = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (reloading) return reloadApp();
    // Another tab switched this browser to a newer build. This tab keeps running the one it loaded (the worker still
    // serves its files) and says that one reload brings it up to date.
    if (hadController) void announce();
    hadController = true;
    setTimeout(() => void warm(), 3000);
  });
  // A newer build finished downloading during an earlier visit: switch to it now, before anything is in progress.
  let swapped = 0;
  try {
    swapped = +(sessionStorage.getItem('simoom.swapped') ?? 0);
  } catch {
    /* storage unavailable */
  }
  if (reg.waiting && sw.controller) {
    if (Date.now() - swapped > 60000) {
      try {
        sessionStorage.setItem('simoom.swapped', String(Date.now()));
      } catch {
        /* ignore */
      }
      swap();
    } else void announce();
  }
  reg.addEventListener('updatefound', () => {
    const w = reg!.installing;
    w?.addEventListener('statechange', () => {
      if (w.state === 'installed' && sw.controller) void announce();
    });
  });
  const poll = () => {
    lastPoll = Date.now();
    void reg?.update().catch(() => {});
  };
  setInterval(poll, 30 * 60e3);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - lastPoll > 10 * 60e3) poll();
  });
}

// ---- GitHub release lookup (desktop builds that cannot update themselves, Android)
interface Found {
  at: number;
  version: string;
  url: string;
  page: string;
}
const ours = (u: unknown): u is string => typeof u === 'string' && u.toLowerCase().startsWith(`${REPO_URL}/releases/`.toLowerCase());
const okFound = (c: Found | null): c is Found =>
  !!c &&
  typeof c.at === 'number' &&
  typeof c.version === 'string' &&
  /^\d+\.\d+\.\d+([-+][\w.]+)?$/.test(c.version) &&
  (c.url === '' || ours(c.url)) &&
  ours(c.page);
async function viaGitHub(force: boolean) {
  const cached = store.get<Found>('update.check');
  let found = okFound(cached) && Date.now() - cached.at < (force ? 60e3 : 6 * 3600e3) ? cached : null;
  if (!found) {
    state.checking = true;
    emit();
    try {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { tag_name?: unknown; html_url?: unknown; assets?: unknown };
      const assets: Asset[] = (Array.isArray(j.assets) ? j.assets : [])
        .filter((a: { name?: unknown; browser_download_url?: unknown }) => a && typeof a.name === 'string' && ours(a.browser_download_url))
        .map((a: { name: string; browser_download_url: string; size?: number }) => ({
          name: a.name,
          url: a.browser_download_url,
          size: +(a.size ?? 0),
        }));
      const f: Found = {
        at: Date.now(),
        version: String(j.tag_name ?? '').replace(/^v/i, ''),
        url: pickAsset(assets, plat())?.url ?? '',
        page: ours(j.html_url) ? j.html_url : LATEST,
      };
      if (!okFound(f)) throw new Error('shape');
      store.set('update.check', f);
      found = f;
      state.failed = false;
    } catch {
      state.failed = true;
    }
    state.checking = false;
  }
  state.checked = true;
  if (found && cmpVersion(found.version, VERSION) > 0)
    Object.assign(state, { available: true, kind: 'download', version: found.version, url: found.url || found.page, page: found.page });
  emit();
}

// ---- desktop shell
let selfUpdating = false;
function initDesktop() {
  const d = desktop!;
  if (!d.updatable) {
    setTimeout(() => void viaGitHub(false), 5000);
    return;
  }
  selfUpdating = true;
  d.onUpdate((e) => {
    if (e.state === 'checking') state.checking = true;
    else if (e.state === 'available') {
      state.version = e.version ?? state.version;
      state.percent = 1;
    } else if (e.state === 'progress') state.percent = Math.max(1, Math.min(100, e.percent ?? 0));
    else if (e.state === 'ready')
      Object.assign(state, {
        available: true,
        kind: 'restart',
        version: e.version ?? state.version,
        checking: false,
        checked: true,
        percent: 100,
      });
    else if (e.state === 'none') Object.assign(state, { checking: false, checked: true });
    else {
      selfUpdating = false;
      state.checking = false;
      state.percent = 0;
      void viaGitHub(false);
    } // fall back to a download link
    emit();
  });
}

/** Look for a new version now. */
export async function checkUpdate(manual = false) {
  if (TARGET === 'artifact') return;
  if (selfUpdating) {
    state.checking = true;
    emit();
    desktop!.check();
    return;
  }
  if (desktop || isAndroidApp) return viaGitHub(manual);
  if (!reg) {
    state.checked = true;
    emit();
    return;
  }
  state.checking = true;
  emit();
  lastPoll = Date.now();
  try {
    await reg.update();
    const w = reg.installing;
    if (w)
      await new Promise<void>((done) => {
        const to = setTimeout(done, 20000);
        w.addEventListener('statechange', () => {
          if (w.state !== 'installing') {
            clearTimeout(to);
            done();
          }
        });
      });
    if (reg.waiting && navigator.serviceWorker.controller) return announce();
    state.failed = false;
  } catch {
    state.failed = true;
  }
  state.checking = false;
  state.checked = true;
  emit();
}
/** Switch to the new version (reload or restart). Download-type updates are opened as a link by the interface. */
export function applyUpdate() {
  if (state.kind === 'restart') desktop?.install();
  else if (state.kind === 'reload') {
    if (swap()) setTimeout(reloadApp, 4000);
    else reloadApp();
  }
}
/**
 * A part of the app that loads on demand could not be fetched: the site moved on to a build whose files have other
 * names. One reload brings the page to that build; the timestamp keeps a real outage from turning into a reload loop.
 */
function onStaleChunk(e: Event) {
  if (TARGET !== 'web' || navigator.onLine === false) return;
  let last = 0;
  try {
    last = +(sessionStorage.getItem('simoom.stale') ?? 0);
    if (Date.now() - last > 120e3) sessionStorage.setItem('simoom.stale', String(Date.now()));
  } catch {
    return;
  }
  if (Date.now() - last <= 120e3) return;
  e.preventDefault();
  reloadApp();
}
export function initUpdates() {
  addEventListener('vite:preloadError', onStaleChunk);
  if (TARGET === 'artifact') return;
  if (desktop) initDesktop();
  else if (isAndroidApp) setTimeout(() => void viaGitHub(false), 5000);
  else if (import.meta.env.PROD && TARGET === 'web' && 'serviceWorker' in navigator && isSecureContext) void initWeb();
}
