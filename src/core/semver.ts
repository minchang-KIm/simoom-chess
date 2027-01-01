/** Compare dotted versions ("1.2.0", "v1.10.1"). Returns >0 when a is newer than b. */
export function cmpVersion(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .replace(/^v/i, '')
      .split(/[-+]/)[0]
      .split('.')
      .map((x) => parseInt(x, 10) || 0);
  const pa = parse(a),
    pb = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  const pre = (v: string) => (/-/.test(v.split('+')[0]) ? 0 : 1);
  return pre(a) - pre(b);
}

export interface Asset {
  name: string;
  url: string;
  size: number;
}
export type Plat = 'win' | 'mac-arm64' | 'mac-x64' | 'linux' | 'linux-deb' | 'android' | 'web';
/** Pick the download that matches this machine from a release's files. */
export function pickAsset(assets: Asset[], plat: Plat): Asset | null {
  const re: Record<Plat, RegExp | null> = {
    win: /win.*\.exe$/i,
    'mac-arm64': /mac-arm64\.dmg$/i,
    'mac-x64': /mac-x64\.dmg$/i,
    linux: /\.AppImage$/i,
    'linux-deb': /\.deb$/i,
    android: /\.apk$/i,
    web: null,
  };
  const r = re[plat];
  return (r && assets.find((a) => r.test(a.name))) || null;
}
