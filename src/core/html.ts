/** Tiny escaping template helper: every interpolation is escaped unless it is itself an `html` result. */
export class Safe {
  readonly s: string;
  constructor(s: string) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}

export const esc = (v: unknown): string => String(v ?? '').replace(/[&<>"'`]/g, (c) => `&#${c.charCodeAt(0)};`);

function render(v: unknown): string {
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  if (v === null || v === undefined || v === false || v === true) return '';
  return esc(v);
}

export function html(strings: TemplateStringsArray, ...vals: unknown[]): Safe {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += render(vals[i]) + strings[i + 1];
  return new Safe(out);
}

/** Mark a trusted, already-built string (icons, nested templates). Never pass user or network text. */
export const trusted = (s: string) => new Safe(s);

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
export const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll(sel)] as T[];
export function mount(el: Element | null, h: Safe | string) {
  if (el) el.innerHTML = String(h);
}
