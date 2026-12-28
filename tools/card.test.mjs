// Дорога на карту: личное, ключи и чужие папки не едут и названы. Всё вымышлено; карта — папка рядом, вместо ssh подставной скрипт.
//   node --test tools/card.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const root = new URL('..', import.meta.url).pathname, has = (c) => spawnSync('sh', ['-c', `command -v ${c}`]).status === 0, skip = !has('git') && 'здесь нет git', far = skip || (!has('rsync') && 'здесь нет rsync');
const walk = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])) : []);
const PRIVATE = ['data/personal.json', 'data/personal.example.json', 'assets/personal/x.jpg', 'letter.txt', 'client/src/My Letter.txt', 'assets/ui/Photos/a.webp', 'docs/лист-personal.md'];
const OTHER = ['.env', 'server/.env.local', 'tools/a.key', 'notes/todo.md', 'data/new.json', 'client/src/copy.json', 'client/src/link.ts'];
const GOOD = ['.gitignore', 'package.json', 'data/items.json', 'data/i18n/uk/ui.json', 'client/src/main.ts', 'client/src/new.ts', 'server/main.go', 'assets/ui/a b.webp', 'assets/models/src/kit/bl.py', 'assets/models/src/props/a.py', 'tools/shot.mjs', 'tools/places/office.py', 'tools/card.sh'];

function tree(t) {
  const box = mkdtempSync(join(tmpdir(), 'card-')), d = join(box, 'copy'), home = join(box, 'home'), bin = join(box, 'bin'), log = join(box, 'ssh.log'); t.after(() => rmSync(box, { recursive: true, force: true }));
  const put = (f, s = 'вигадка\n') => { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), s); };
  const git = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: d, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  for (const f of GOOD) put(f); cpSync(join(root, 'tools/card.sh'), join(d, 'tools/card.sh')); put('.gitignore', '/data/personal.json\n/assets/personal/\nout/\n');
  git('init', '-q'); rmSync(join(d, 'client/src/new.ts')); put('data/personal.example.json'); git('add', '-A'); git('commit', '-qm', 'x');
  put('client/src/new.ts'); for (const f of [...PRIVATE, ...OTHER]) if (f !== 'client/src/link.ts') put(f); put('client/src/copy.json', '{"_letter": "вигадка"}'); symlinkSync(join(d, 'data/personal.json'), join(d, 'client/src/link.ts'));
  mkdirSync(join(home, '.config/builder/gpu'), { recursive: true }); writeFileSync(join(home, '.config/builder/gpu/card-t.conf'), ''); mkdirSync(d + '.shots'); writeFileSync(d + '.shots/gpu.id', 'card-t\n');
  // Подставной ssh: ключи в сторону, имя карты долой, /root и домашняя папка карты — папка рядом. Ничего, кроме приёма rsync и mkdir, не выполняет.
  mkdirSync(bin); writeFileSync(join(bin, 'ssh'), `#!/bin/bash\nwhile [ "\${1:0:1}" = - ]; do case $1 in -o|-F|-l|-p) shift 2;; *) shift;; esac; done; shift; c="$*"; c="\${c//\\/root\\//${box}/card/}"; printf '%s\\n' "$c" >> '${log}'\ncase $c in rsync*|mkdir*rsync*) mkdir -p '${box}/card'; cd '${box}/card'; HOME=$PWD exec bash -c "$c";; *) cat > /dev/null < /dev/null; exit 0;; esac\n`); chmodSync(join(bin, 'ssh'), 0o755);
  // df -g есть только на маке, а проверки поезда идут и на карте.
  writeFileSync(join(bin, 'df'), '#!/bin/sh\necho "x 99 1 99 1% /"\n'); chmodSync(join(bin, 'df'), 0o755);
  const go = (cmd, args, cwd = d) => { const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 30000, env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}` } }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  return { box, d, go, put, git, card: join(box, 'card') };
}
const bad = (at) => (f) => /personal|letter|photos|\.env|\.key$|copy\.json|link\.ts|todo\.md/i.test(f.slice(at.length));
const named = (err, files) => { for (const f of files) assert.ok(err.split('\n').some((l) => l.startsWith(`НЕ ВЕЗУ: ${f} — `)), `не назван ${f}:\n${err}`); };

test('список: едет только нужное, каждый отказ назван', { skip }, (t) => {
  const w = tree(t), r = w.go('tools/card.sh', ['list']); assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.out.trim().split('\n').sort(), [...GOOD].sort()); named(r.err, [...PRIVATE, ...OTHER]);
  const c = w.go('tools/card.sh', ['list', '-c', ':!assets/models/src']); assert.deepEqual(c.out.trim().split('\n').sort(), GOOD.filter((f) => f !== 'client/src/new.ts' && !f.startsWith('assets/models/src/')).sort()); named(c.err, PRIVATE);
  const two = w.go('tools/card.sh', ['list', 'data/personal.json', 'assets/personal', 'tools/places']); assert.equal(two.out, 'tools/places/office.py\n'); named(two.err, PRIVATE);
});

test('даже закоммиченное личное не едет', { skip }, (t) => {
  const w = tree(t); w.git('add', '-f', ...PRIVATE); w.git('commit', '-qm', 'y'); const r = w.go('tools/card.sh', ['list', '-c']); assert.equal(r.code, 0); named(r.err, PRIVATE); for (const f of PRIVATE) assert.ok(!r.out.includes(f));
});

test('отправка: на той стороне только список', { skip: far }, (t) => {
  const w = tree(t), r = w.go('tools/card.sh', ['put', 'card-t', '/root/w/a', '--', '-a', `--rsync-path=mkdir -p /root/w/a && rsync`]); assert.equal(r.code, 0, r.err);
  assert.deepEqual(walk(join(w.card, 'w/a')).map((f) => f.slice(join(w.card, 'w/a/').length)).sort(), [...GOOD].sort()); named(r.err, PRIVATE);
  assert.equal(w.go('tools/card.sh', ['put', 'card-no', '/root/w/a']).code, 9, 'нет карты — код 9');
  w.put('../card/w/a/out/r.txt'); assert.equal(w.go('tools/card.sh', ['get', 'card-t', '/root/w/a/out/', 'out/']).code, 0); assert.ok(existsSync(join(w.d, 'out/r.txt')));
});

// Каждый скрипт, который возит файлы, с подложенным личным. Тех, кого в этой копии нет (на карту исходники моделей не едут), пропускаем.
const ALL = { 'assets/models/src/kit/gpu': ['t', 'true'], 'assets/models/src/props/gpu': ['true'], 'assets/models/src/mavka/rebuild': [], 'tools/places/gpu.sh': ['office', 'day'], 'tools/qa/gpu.sh': ['t', '--run', 'true'], 'tools/ci.sh': ['client'] };
for (const [f, args] of Object.entries(ALL)) test(`${f}: личное не увёз и назвал`, { skip: far || (!existsSync(join(root, f)) && 'его здесь нет') }, (t) => {
  const w = tree(t); w.put(f, readFileSync(join(root, f))); chmodSync(join(w.d, f), 0o755); for (const x of ['m.glb', 'f.glb', 'm.json', 'f.json']) w.put(`assets/models/partner-${x}`); w.put('assets/models/src/mavka/build.py'); mkdirSync(join(w.card, 'w/t'), { recursive: true }); for (const p of ['w/props', 'w/depot-office/out', 'w/mavka-b/out', 'shots/w/t/tools', ...[1, 2, 3, 4, 5, 6].map((n) => `ci/u${n}`)]) mkdirSync(join(w.card, p), { recursive: true });
  // Кто считает на Builder, у того вместо сервера та же соседняя папка: в неё ложится всё, что Builder забрал бы из текущей папки.
  writeFileSync(join(w.box, 'bin/builder'), `#!/bin/bash\nmkdir -p '${w.card}/w/builder'; cp -R . '${w.card}/w/builder/'; exit 1\n`); chmodSync(join(w.box, 'bin/builder'), 0o755);
  const r = w.go(f, args), got = walk(w.card); assert.ok(got.length, `ничего не уехало: ${r.err}`); named(r.err + r.out, PRIVATE);
  assert.deepEqual(got.filter(bad(w.card)), []);
});

test('tools/clean.sh: личное не увёз и назвал, даже закоммиченное', { skip: far }, (t) => {
  const w = tree(t); w.put('tools/clean.sh', readFileSync(join(root, 'tools/clean.sh'))); w.git('add', '-A', '-f'); w.git('commit', '-qm', 'y'); mkdirSync(w.d + '.wt.noindex'); mkdirSync(join(w.card, 'ci'), { recursive: true });
  const r = w.go('bash', ['tools/clean.sh', 'HEAD']), got = walk(w.card); assert.ok(got.length, `ничего не уехало: ${r.err}`); named(r.err + r.out, PRIVATE); assert.deepEqual(got.filter(bad(w.card)), []);
});

test('tools/qa/webkit/run.mjs: личное не увёз и назвал', { skip }, (t) => {
  const w = tree(t), dir = join(w.d, 'tools/qa/webkit'); cpSync(join(root, 'tools/qa/webkit'), dir, { recursive: true }); w.put('client/index.html', '<script type="module" src="./src/main.ts"></script>'); w.put('package-lock.json', '{}'); mkdirSync(w.d + '.wt.noindex');
  writeFileSync(join(w.box, 'bin/builder'), `#!/bin/bash\nmkdir -p '${w.card}'; cp -R . '${w.card}/'; exit 1\n`); chmodSync(join(w.box, 'bin/builder'), 0o755);
  const r = w.go('node', ['tools/qa/webkit/run.mjs', '--own']); assert.ok(existsSync(join(w.card, 'files.json')), `ничего не уехало: ${r.err}`); named(r.err + r.out, PRIVATE);
  const went = Object.values(JSON.parse(readFileSync(join(w.card, 'files.json'), 'utf8'))).flatMap(Object.keys); assert.ok(went.includes('client/src/main.ts')); assert.deepEqual(went.filter(bad('')), []);
});

test('своей дороги ни у кого больше нет', () => {
  const at = ['tools', 'assets/models/src', 'client/src'].flatMap((d) => walk(join(root, d))).filter((f) => (/\.(sh|mjs|py|command)$/.test(f) || !/\.[^/]*$/.test(f)) && !/tools\/card\.(sh|test\.mjs)$/.test(f));
  assert.deepEqual(at.filter((f) => /\b(rsync|scp|sftp)["']?\s+["'$-]|spawn(Sync)?\(['"](rsync|scp|sftp)|execFileSync\(['"](rsync|scp|sftp)/.test(readFileSync(f, 'utf8').replace(/--rsync-path=\S+.*$/gm, ''))).map((f) => f.slice(root.length)), []);
});
