// Print the release notes for one version: its CHANGELOG section plus a download table built from the files present.
//   node scripts/release-notes.mjs 1.2.0 out > notes.md
import { readFileSync, readdirSync } from 'node:fs';

const [version, dir] = process.argv.slice(2);
if (!version) {
  console.error('usage: release-notes.mjs <version> [dir with release files]');
  process.exit(1);
}

const log = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
const start = log.indexOf(`## ${version}`);
const next = start < 0 ? -1 : log.indexOf('\n## ', start + 4);
const section = start < 0 ? '' : log.slice(log.indexOf('\n', start) + 1, next < 0 ? undefined : next).trim();

const files = dir ? readdirSync(dir) : [];
const find = (re) => files.find((f) => re.test(f));
const rows = [
  ['Windows 10/11 (64-bit)', find(/win.*\.exe$/i), '설치 후 자동 업데이트 / updates itself'],
  ['macOS, Apple silicon', find(/mac-arm64\.dmg$/i), '첫 실행 시 우클릭 → 열기 / right-click → Open the first time'],
  ['macOS, Intel', find(/mac-x64\.dmg$/i), '첫 실행 시 우클릭 → 열기 / right-click → Open the first time'],
  ['Linux (AppImage)', find(/\.AppImage$/i), '자동 업데이트 / updates itself; `chmod +x` 후 실행'],
  ['Linux (Debian, Ubuntu)', find(/\.deb$/i), '`sudo apt install ./SIMOOM-…-linux-amd64.deb`'],
  [
    'Android',
    find(/\.apk$/i),
    find(/debug\.apk$/i)
      ? '디버그 서명 빌드: 이전 설치본을 지운 뒤 설치 / debug-signed: uninstall older copies first'
      : 'APK 직접 설치 / sideload',
  ],
  ['Web bundle (self-hosting)', find(/web\.zip$/i), '정적 호스팅이나 `server/`와 함께 사용 / for static hosting or the bundled server'],
].filter((r) => r[1]);

const base = `https://github.com/minchang-KIm/simoom-chess/releases/download/v${version}`;
let out = `${section || `SIMOOM ${version}`}\n\n`;
out += `**설치 없이 바로 하기 / Play without installing:** https://minchang-kim.github.io/simoom-chess/\n\n`;
if (rows.length) {
  out += '| 플랫폼 / Platform | 파일 / File | 비고 / Notes |\n| --- | --- | --- |\n';
  for (const [name, file, note] of rows) out += `| ${name} | [${file}](${base}/${encodeURIComponent(file)}) | ${note} |\n`;
  out += '\n';
}
out += '패키지는 코드 서명이 되어 있지 않습니다. Windows는 "추가 정보 → 실행", macOS는 우클릭 → 열기로 처음 한 번 허용해야 합니다. ';
out +=
  '`SHA256SUMS.txt`로 내려받은 파일을 확인할 수 있고, `gh attestation verify <file> -R minchang-KIm/simoom-chess`로 이 저장소의 워크플로가 만든 파일인지 검증할 수 있습니다.\n\n';
out += 'The packages are not code-signed. Allow them once: "More info → Run anyway" on Windows, right-click → Open on macOS. ';
out +=
  "Check downloads against `SHA256SUMS.txt`, or verify that a file was built by this repository's workflow with `gh attestation verify <file> -R minchang-KIm/simoom-chess`.\n";
process.stdout.write(out);
