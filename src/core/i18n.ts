import { ko } from './strings.ko.ts';
import { en } from './strings.en.ts';
import type { Lang } from './settings.ts';

export type Key = keyof typeof ko;
const dict: Record<Lang, Record<string, string>> = { ko, en };
let lang: Lang = 'ko';

export function setLang(l: Lang) {
  lang = l;
  document.documentElement.lang = l;
}
export const getLang = () => lang;
/** Look up a string and fill `{name}` placeholders. Unknown keys fall back to Korean, then to the key itself. */
export function t(key: Key | (string & {}), vars?: Record<string, string | number>): string {
  let s = dict[lang][key] ?? ko[key as Key] ?? key;
  if (vars) for (const k of Object.keys(vars)) s = s.split(`{${k}}`).join(String(vars[k]));
  return s;
}
export const has = (key: string) => key in ko;
/** Like `t`, for keys built from outside data (result codes, stored records): unknown ones give the fallback instead of the raw key. */
export const tOr = (key: string, fallback = '') => (has(key) ? t(key) : fallback);
/** Every string of the current language, for preloading the font files that cover them. */
export const uiText = () => Object.values(dict[lang]).join('');
