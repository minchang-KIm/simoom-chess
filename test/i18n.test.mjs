import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ko } from '../src/core/strings.ko.ts';
import { en } from '../src/core/strings.en.ts';
import { BOTS } from '../src/chess/bots.ts';
import { CLS_ORDER } from '../src/chess/review.ts';

const files = (dir) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []));
const source = files('src')
  .filter((f) => !/strings\.\w+\.ts$/.test(f))
  .map((f) => fs.readFileSync(f, 'utf8'))
  .join('\n');
const vars = (s) =>
  [...s.matchAll(/\{(\w+)\}/g)]
    .map((m) => m[1])
    .sort()
    .join(',');

test('Korean and English tables define the same keys', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ko).sort());
});

test('translations keep the same placeholders', () => {
  for (const k of Object.keys(ko)) assert.equal(vars(en[k]), vars(ko[k]), `placeholders differ for ${k}`);
});

test('every literal key used in the code exists', () => {
  const used = new Set([...source.matchAll(/(?<![\w.$])t(?:Or)?\(\s*'([^']+)'/g)].map((m) => m[1]));
  for (const m of source.matchAll(/toast\('([a-z][\w.-]+)'/g)) used.add(m[1]); // game -> interface notices are passed as keys
  assert.ok(used.size > 150, `found only ${used.size} keys; the scan is broken`);
  const missing = [...used].filter((k) => !(k in ko));
  assert.deepEqual(missing, []);
});

test('key families built at run time are complete', () => {
  const need = [];
  for (const b of BOTS) {
    need.push(`bot.${b.id}.name`, `bot.${b.id}.title`, `bot.${b.id}.line`, `style.${b.style}`);
    if (b.label.startsWith('lvl.')) need.push(b.label);
  }
  for (const c of CLS_ORDER) need.push(`cls.${c}`);
  for (const w of [
    'checkmate',
    'stalemate',
    'material',
    'repetition',
    'fifty',
    'resign',
    'agreement',
    'time',
    'time-material',
    'abandon',
    'left',
    'unknown',
  ])
    need.push(`why.${w}`);
  for (const e of ['offline', 'blocked', 'relay', 'nat', 'full', 'no-room', 'bad-tc', 'gone', 'version']) need.push(`err.link.${e}`);
  for (const v of ['white', 'black', 'top', 'side', 'low', 'piece', 'orbit']) need.push(`view.${v}`);
  for (const m of ['bot', 'raid', 'online', 'local', 'analysis', 'watch']) need.push(`mode.${m}`);
  for (const s of ['general', 'display', 'sound', 'play', 'analysis', 'online', 'about']) need.push(`sec.${s}`);
  for (const k of ['move', 'rotate', 'pan', 'zoom', 'arrow', 'nav', 'ends', 'views', 'flip', 'mute', 'esc'])
    need.push(`keys.${k}.k`, `keys.${k}.d`);
  for (const k of ['move', 'camera', 'arrows', 'review']) need.push(`tips.${k}`);
  for (const k of ['reload', 'restart', 'download']) need.push(`update.${k}`);
  for (const k of ['brightness', 'master', 'sfx', 'ambient']) need.push(`settings.${k}`);
  for (const side of 'wb')
    for (const kind of 'kqrbnp') {
      need.push(`role.${kind}`, `faction.${side}`, `side.${side}`);
      for (const f of 'ntmad') need.push(`lore.${side}${kind}.${f}`);
    }
  assert.deepEqual(
    need.filter((k) => !(k in ko)),
    [],
  );
});

test('no entry is left empty by accident', () => {
  for (const [k, v] of Object.entries(ko))
    if (k !== 'why.unknown') {
      assert.ok(v.trim(), `ko ${k}`);
      assert.ok(en[k].trim(), `en ${k}`);
    }
});

test('every key is used somewhere', () => {
  const dynamic =
    /^(bot|style|lvl|cls|why|err\.link|view|mode|sec|keys|tips|update|lore|role|faction|side|q|mood|pace|glyphs|depth|transport|settings)\./;
  const unused = Object.keys(ko).filter((k) => !dynamic.test(k) && !source.includes(`'${k}'`));
  assert.deepEqual(unused, []);
});
