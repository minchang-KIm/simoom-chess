/**
 * SIMOOM desktop shell (Electron main process).
 *
 * The game itself is the same web bundle as the site, served from inside the package through a private
 * app:// scheme: nothing is loaded from the network, the page has no Node.js access, and the only
 * bridge to this process is the three update calls exposed by preload.cjs.
 */
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  net,
  protocol,
  session,
  shell,
  type IpcMainEvent,
  type MenuItemConstructorOptions,
} from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { autoUpdater } from 'electron-updater';

const ROOT = path.join(__dirname, 'web');
const ORIGIN = 'app://simoom';
/** Pages the shell may hand to the system browser. Everything else is refused. */
const EXTERNAL = [
  { host: 'github.com', path: '/minchang-kim/simoom-chess' },
  { host: 'minchang-kim.github.io', path: '/simoom-chess' },
];
/** Windows (NSIS) and Linux AppImage builds can replace themselves; other packages get a download notice in the app. */
const UPDATABLE = app.isPackaged && (process.platform === 'win32' || (process.platform === 'linux' && !!process.env.APPIMAGE));

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);
app.enableSandbox();

/** How a Linux copy was installed, so the update notice can offer the matching file. */
const PKG =
  process.platform !== 'linux'
    ? ''
    : process.env.APPIMAGE
      ? 'appimage'
      : app.isPackaged && process.resourcesPath.startsWith('/opt/')
        ? 'deb'
        : '';

let win: BrowserWindow | null = null;
let lastUpdate: unknown = null;

function external(raw: string): boolean {
  try {
    const u = new URL(raw);
    const p = u.pathname.toLowerCase();
    return (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      EXTERNAL.some((e) => u.hostname === e.host && (p === e.path || p.startsWith(e.path + '/')))
    );
  } catch {
    return false;
  }
}

async function serve(req: Request): Promise<Response> {
  try {
    const u = new URL(req.url);
    if (u.host !== 'simoom' || (req.method !== 'GET' && req.method !== 'HEAD')) return new Response(null, { status: 403 });
    let rel = decodeURIComponent(u.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT + path.sep)) return new Response(null, { status: 403 });
    const res = await net.fetch(pathToFileURL(file).toString());
    const headers = new Headers(res.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Referrer-Policy', 'no-referrer');
    return new Response(res.body, { status: res.status, headers });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 380,
    minHeight: 560,
    backgroundColor: '#0c0e13',
    show: false,
    autoHideMenuBar: true,
    title: 'SIMOOM',
    ...(process.platform === 'linux' ? { icon: path.join(__dirname, 'icon.png') } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: [`--simoom-updatable=${UPDATABLE ? 1 : 0}`, `--simoom-pkg=${PKG}`],
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  win.once('ready-to-show', () => win?.show());
  win.on('closed', () => {
    win = null;
  });
  win.webContents.on('did-finish-load', () => {
    if (lastUpdate) win?.webContents.send('update', lastUpdate);
  });
  void win.loadURL(`${ORIGIN}/index.html`);
}

// No page of this app may open windows, embed other content or leave the packaged files.
app.on('web-contents-created', (_e, wc) => {
  wc.setWindowOpenHandler(({ url }) => {
    if (external(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (!url.startsWith(`${ORIGIN}/`)) {
      e.preventDefault();
      if (external(url)) void shell.openExternal(url);
    }
  });
  wc.on('will-attach-webview', (e) => e.preventDefault());
});

function setupUpdates() {
  const send = (e: { state: string; version?: string; percent?: number }) => {
    lastUpdate = e;
    win?.webContents.send('update', e);
  };
  const mine = (e: IpcMainEvent) => !!e.senderFrame && e.senderFrame.url.startsWith(`${ORIGIN}/`);
  if (!UPDATABLE) {
    ipcMain.on('update-check', () => {});
    ipcMain.on('update-install', () => {});
    return;
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.logger = null;
  autoUpdater.on('checking-for-update', () => send({ state: 'checking' }));
  autoUpdater.on('update-available', (i) => send({ state: 'available', version: i.version }));
  autoUpdater.on('update-not-available', () => send({ state: 'none' }));
  autoUpdater.on('download-progress', (p) => send({ state: 'progress', percent: p.percent }));
  autoUpdater.on('update-downloaded', (i) => send({ state: 'ready', version: i.version }));
  autoUpdater.on('error', () => send({ state: 'error' }));
  const check = () => {
    void autoUpdater.checkForUpdates().catch(() => send({ state: 'error' }));
  };
  let lastAsk = 0;
  ipcMain.on('update-check', (e) => {
    if (mine(e) && Date.now() - lastAsk > 15000) {
      lastAsk = Date.now();
      check();
    }
  });
  ipcMain.on('update-install', (e) => {
    if (mine(e) && (lastUpdate as { state?: string } | null)?.state === 'ready') autoUpdater.quitAndInstall(true, true);
  });
  setTimeout(check, 8000);
  setInterval(check, 6 * 3600e3);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('activate', () => {
    if (!win) createWindow();
  });
  void app.whenReady().then(() => {
    protocol.handle('app', serve);
    const allow = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']);
    session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(allow.has(permission)));
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => allow.has(permission));
    const mac: MenuItemConstructorOptions[] = [{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }];
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate(mac) : null);
    setupUpdates();
    createWindow();
  });
}
