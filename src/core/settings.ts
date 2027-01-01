import { store } from './store.ts';
import { touch } from './platform.ts';

export type Lang = 'ko' | 'en';
export interface Settings {
  lang: Lang;
  quality: 'high' | 'mid' | 'low';
  mood: 'dusk' | 'noon' | 'eclipse';
  brightness: number;
  pace: 1 | 2 | 99;
  cinematic: boolean;
  shake: boolean;
  glyphs: 'off' | 'top' | 'on';
  coords: boolean;
  master: number;
  sfx: number;
  ambient: number;
  muted: boolean;
  legal: boolean;
  autoQueen: boolean;
  premove: boolean;
  notation: 'san' | 'fig';
  evalbar: boolean;
  lines: 1 | 2 | 3;
  depth: 'fast' | 'normal' | 'deep';
  arrows: boolean;
  name: string;
  transport: 'auto' | 'p2p' | 'server';
  server: string;
  raid: number;
  tips: boolean;
}

function systemLang(): Lang {
  return /^ko\b/i.test(navigator.language || '') ? 'ko' : 'en';
}
export const DEFAULTS: Settings = {
  lang: systemLang(),
  quality: touch ? 'mid' : 'high',
  mood: 'dusk',
  brightness: 1,
  pace: 1,
  cinematic: true,
  shake: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  glyphs: 'top',
  coords: true,
  master: 0.7,
  sfx: 1,
  ambient: 0.6,
  muted: false,
  legal: true,
  autoQueen: false,
  premove: true,
  notation: 'fig',
  evalbar: false,
  lines: 2,
  depth: 'normal',
  arrows: true,
  name: '',
  transport: 'auto',
  server: '',
  raid: 0,
  tips: true,
};

const ENUMS: Partial<Record<keyof Settings, readonly unknown[]>> = {
  lang: ['ko', 'en'],
  quality: ['high', 'mid', 'low'],
  mood: ['dusk', 'noon', 'eclipse'],
  pace: [1, 2, 99],
  glyphs: ['off', 'top', 'on'],
  notation: ['san', 'fig'],
  lines: [1, 2, 3],
  depth: ['fast', 'normal', 'deep'],
  transport: ['auto', 'p2p', 'server'],
};
const RANGES: Partial<Record<keyof Settings, [number, number]>> = {
  brightness: [0.6, 1.5],
  master: [0, 1],
  sfx: [0, 1],
  ambient: [0, 1],
  raid: [0, 8],
};

/** Accept a stored or incoming value only when it has the right type and range. */
function valid<K extends keyof Settings>(k: K, v: unknown): v is Settings[K] {
  const d = DEFAULTS[k];
  if (typeof v !== typeof d) return false;
  if (ENUMS[k]) return ENUMS[k]!.includes(v);
  if (RANGES[k]) return Number.isFinite(v) && (v as number) >= RANGES[k]![0] && (v as number) <= RANGES[k]![1];
  if (k === 'server') return v === '' || /^wss?:\/\/[\w.\-:[\]]+(\/[\w.\-/]*)?$/.test(v as string);
  if (k === 'name') return (v as string).length <= 16;
  return true;
}

function load(): Settings {
  const out = { ...DEFAULTS };
  const saved = store.get<Record<string, unknown>>('settings');
  if (saved && typeof saved === 'object') {
    for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) if (valid(k, saved[k])) (out as Record<string, unknown>)[k] = saved[k];
  } else {
    // First run after upgrading from 1.0, which kept a flat "cfg" record.
    const old = store.get<Record<string, unknown>>('cfg');
    if (old && typeof old === 'object') {
      const map: [string, keyof Settings, (v: unknown) => unknown][] = [
        ['q', 'quality', (v) => v],
        ['mood', 'mood', (v) => v],
        ['vol', 'master', (v) => v],
        ['wind', 'ambient', (v) => (v ? 0.6 : 0)],
        ['pace', 'pace', (v) => v],
        ['cine', 'cinematic', (v) => v],
        ['evalbar', 'evalbar', (v) => v],
        ['name', 'name', (v) => v],
        ['server', 'server', (v) => v],
        ['raid', 'raid', (v) => v],
      ];
      for (const [from, to, f] of map) {
        const v = f(old[from]);
        if (valid(to, v)) (out as Record<string, unknown>)[to] = v;
      }
    }
  }
  return out;
}

export const cfg: Settings = load();
const subs = new Set<(key: keyof Settings) => void>();
export function onSetting(cb: (key: keyof Settings) => void) {
  subs.add(cb);
}
export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]): boolean {
  if (!valid(k, v)) return false;
  if (cfg[k] === v) return true;
  cfg[k] = v;
  store.set('settings', cfg);
  subs.forEach((f) => f(k));
  return true;
}
export function resetSettings() {
  const keep = { raid: cfg.raid, name: cfg.name };
  Object.assign(cfg, DEFAULTS, keep);
  store.set('settings', cfg);
  (Object.keys(DEFAULTS) as (keyof Settings)[]).forEach((k) => subs.forEach((f) => f(k)));
}
