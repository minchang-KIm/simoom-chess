import type { Plat } from './semver.ts';

declare const __VERSION__: string;
declare const __TARGET__: 'web' | 'artifact' | 'desktop' | 'mobile';

export const VERSION: string = __VERSION__;
export const TARGET = __TARGET__;
export const REPO = 'minchang-KIm/simoom-chess';
export const REPO_URL = `https://github.com/${REPO}`;
export const SITE = 'https://minchang-kim.github.io/simoom-chess/';

export interface UpdateEvent {
  state: 'checking' | 'available' | 'progress' | 'ready' | 'none' | 'error';
  version?: string;
  percent?: number;
}
export interface DesktopBridge {
  platform: string;
  arch: string;
  updatable: boolean;
  /** Linux only: how the app was installed, when that is known. */
  pkg?: 'appimage' | 'deb';
  onUpdate(cb: (e: UpdateEvent) => void): void;
  check(): void;
  install(): void;
}

export const desktop = (window as unknown as { simoomDesktop?: DesktopBridge }).simoomDesktop;
export const isAndroidApp =
  !!(window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor?.getPlatform &&
  (window as unknown as { Capacitor: { getPlatform: () => string } }).Capacitor.getPlatform() === 'android';
export const isArtifact = TARGET === 'artifact';
export const touch = matchMedia('(pointer:coarse)').matches;

export function plat(): Plat {
  if (desktop)
    return desktop.platform === 'win32'
      ? 'win'
      : desktop.platform === 'darwin'
        ? desktop.arch === 'arm64'
          ? 'mac-arm64'
          : 'mac-x64'
        : desktop.pkg === 'deb'
          ? 'linux-deb'
          : 'linux';
  return isAndroidApp ? 'android' : 'web';
}

let leaving = false;
/** Reload on purpose (an update, a reset). The "leave this page?" guard of an online game stays out of the way. */
export function reloadApp() {
  leaving = true;
  location.reload();
}
export const reloadingApp = () => leaving;
