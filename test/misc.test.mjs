import test from 'node:test';
import assert from 'node:assert/strict';
import { cmpVersion, pickAsset } from '../src/core/semver.ts';
import { html, esc, trusted } from '../src/core/html.ts';

test('version comparison', () => {
  assert.ok(cmpVersion('1.2.0', '1.1.9') > 0);
  assert.ok(cmpVersion('v1.10.0', '1.9.3') > 0);
  assert.equal(cmpVersion('1.1.0', 'v1.1.0'), 0);
  assert.ok(cmpVersion('1.1.0', '1.1.0-beta.1') > 0);
  assert.ok(cmpVersion('1.0', '1.0.1') < 0);
});
test('release asset selection per platform', () => {
  const a = [
    'SIMOOM-1.1.0-win-x64.exe',
    'SIMOOM-1.1.0-mac-arm64.dmg',
    'SIMOOM-1.1.0-mac-x64.dmg',
    'SIMOOM-1.1.0-mac-arm64.zip',
    'SIMOOM-1.1.0-linux-x86_64.AppImage',
    'SIMOOM-1.1.0-linux-amd64.deb',
    'SIMOOM-1.1.0-android.apk',
    'latest.yml',
    'SIMOOM-1.1.0-win-x64.exe.blockmap',
  ].map((name) => ({ name, url: 'u/' + name, size: 1 }));
  assert.equal(pickAsset(a, 'win').name, 'SIMOOM-1.1.0-win-x64.exe');
  assert.equal(pickAsset(a, 'mac-arm64').name, 'SIMOOM-1.1.0-mac-arm64.dmg');
  assert.equal(pickAsset(a, 'mac-x64').name, 'SIMOOM-1.1.0-mac-x64.dmg');
  assert.equal(pickAsset(a, 'linux').name, 'SIMOOM-1.1.0-linux-x86_64.AppImage');
  assert.equal(pickAsset(a, 'linux-deb').name, 'SIMOOM-1.1.0-linux-amd64.deb');
  assert.equal(pickAsset(a, 'android').name, 'SIMOOM-1.1.0-android.apk');
  assert.equal(pickAsset(a, 'web'), null);
});
test('html helper escapes every interpolation except nested templates', () => {
  const evil = '<img src=x onerror="alert(1)">';
  const out = String(html`<b title="${evil}">${evil}</b>${[html`<i>${'a&b'}</i>`, html`<u>${null}${false}${0}</u>`]}${trusted('<hr>')}`);
  assert.ok(!out.includes('<img'));
  assert.ok(out.includes('<i>a&#38;b</i><u>0</u><hr>'));
  assert.equal(esc('`"\''), '&#96;&#34;&#39;');
});
