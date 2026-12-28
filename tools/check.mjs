// Проверка целого: типы, сборка, данные, тесты клиента, go vet и go test. Независимые части идут одновременно.
// node tools/check.mjs [client|server] — только одна часть.
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname, server = join(root, 'server'), bin = join(root, 'node_modules/.bin');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
let bad = 0, n = 0;
for (const f of walk(join(root, 'data'))) if (f.endsWith('.json')) { try { JSON.parse(readFileSync(f, 'utf8')); n++; } catch (e) { console.error(f, String(e)); bad = 1; } }
console.log(`данные: ${n} файлов читаются`);

// Личное владельца в git не попадает никогда: здесь только пустая заготовка. На машине с картой её нет, tools/card.sh личное не возит.
// Содержимое не печатаем, даже если проверка красная.
const STUB = '454b66657924c56054c340591cf5553d619f7794e1a1aa22f76b752e27a7f2aa', stub = join(root, 'data/personal.example.json');
if (existsSync(stub) && createHash('sha256').update(readFileSync(stub)).digest('hex') !== STUB) {
  console.error('ПЛОХО  data/personal.example.json изменён. Это пустая заготовка: верни её (git checkout main -- data/personal.example.json). Настоящее письмо живёт вне репозитория, путь в server/internal/own.');
  bad = 1;
}
if (existsSync(join(root, 'data/personal.json'))) { console.error('ПЛОХО  в копии лежит data/personal.json. Настоящему файлу место вне репозитория, путь в server/internal/own.'); bad = 1; }

const run = (name, cmd, args, cwd = root) => new Promise((done) => {
  const t = performance.now(); let out = '';
  const p = spawn(cmd, args, { cwd });
  p.stdout.on('data', (b) => (out += b)); p.stderr.on('data', (b) => (out += b));
  p.on('error', (e) => (out += String(e)));
  p.on('close', (code) => {
    if (code !== 0) bad = 1;
    console.log(`${code === 0 ? 'хорошо' : 'ПЛОХО'}  ${name}  ${((performance.now() - t) / 1000).toFixed(1)} с`);
    if (code !== 0 && out.trim()) { // из тестов — только упавшие; файл не загрузился — причина стоит выше списка
      const i = Math.max(0, out.indexOf('✖ failing tests')), why = i ? out.slice(0, i).split('\n').filter((l) => /Error\b|^\s+at .*client\/src|does not provide|Cannot find/.test(l)).slice(0, 12).join('\n') : '';
      console.log(`${why}\n${out.slice(i)}`.trim());
    }
    done();
  });
});
// go test: в пакете с правилами тесты долгие и идут друг за другом. Собираем один раз, каждый тест — свой процесс, сколько есть ядер.
// Данные лежат вне модуля, кэш их правок не видит: всегда -count=1.
async function goTests() {
  const t = performance.now(), slow = ['rules', 'game'], tmp = mkdtempSync(join(tmpdir(), 'karpaty-go-')), fails = [], times = [];
  const go = (cmd, args, cwd) => new Promise((done) => { let out = ''; const p = spawn(cmd, args, { cwd }); p.stdout.on('data', (b) => (out += b)); p.stderr.on('data', (b) => (out += b)); p.on('error', (e) => done([1, String(e)])); p.on('close', (c) => done([c, out])); });
  // На пустом кэше go пишет сюда же «go: downloading …»: берём только строки с именем пакета.
  const [lc, lo] = await go('go', ['list', './...'], server); if (lc) fails.push(lo);
  const list = lo.split('\n').filter((p) => p.startsWith('karpaty/') && !slow.some((s) => p.endsWith(`internal/${s}`)));
  const queue = [];
  const rest = go('go', ['test', '-count=1', ...list], server).then(([c, out]) => { if (c) fails.push(out); });
  await Promise.all(slow.map(async (s) => {
    const bin = join(tmp, s), dir = join(server, 'internal', s), [c, out] = await go('go', ['test', '-c', '-o', bin, `./internal/${s}`], server);
    if (c) return void fails.push(out);
    for (const name of (await go(bin, ['-test.list', '.'], dir))[1].split('\n')) if (/^(Test|Example|Fuzz)/.test(name)) queue.push([bin, dir, name, s]);
  }));
  const all = queue.length;
  await Promise.all(Array.from({ length: Number(process.env.GOMAXPROCS) || Math.min(8, availableParallelism()) }, async () => {
    for (let q; (q = queue.shift()); ) { const t1 = performance.now(), [c, out] = await go(q[0], ['-test.run', `^${q[2]}$`, '-test.timeout=5m'], q[1]); times.push([(performance.now() - t1) / 1000, q[2]]); if (c) fails.push(`${q[3]} ${out}`); }
  }));
  await rest; rmSync(tmp, { recursive: true });
  if (fails.length) bad = 1;
  console.log(`${fails.length ? 'ПЛОХО' : 'хорошо'}  go test (${all} по одному и остальные пакеты)  ${((performance.now() - t) / 1000).toFixed(1)} с; дольше всех ${times.sort((a, b) => b[0] - a[0]).slice(0, 4).map(([d, m]) => `${m} ${d.toFixed(0)} с`).join(', ')}`);
  for (const f of fails) console.log(f.trim());
}
const tests = walk(join(root, 'client/src')).filter((f) => f.endsWith('.test.ts'));
const only = process.argv[2], jobs = only === 'server' ? [] : [run('типы', join(bin, 'tsc'), ['--noEmit']), run('сборка', join(bin, 'vite'), ['build', '--logLevel', 'warn'])];
if (tests.length && only !== 'server') jobs.push(run(`тесты клиента (${tests.length})`, 'node', ['--test', '--test-reporter=spec', ...tests]));
if (only === 'client') { /* сервер не менялся */ }
else if (spawnSync('go', ['version']).status === 0) jobs.push(run('go vet', 'go', ['vet', './...'], server), goTests());
else { console.log('go нет, сервер не проверен'); if (only) bad = 1; }
// Строка в assets/LICENSES.md у каждого файла. Пока предупреждение: главы 2–5 ещё дописывают свои.
if (only !== 'server') jobs.push(new Promise((done) => {
  let out = ''; const p = spawn('node', [join(root, 'tools/licenses.mjs')]); p.stdout.on('data', (b) => (out += b)); p.stderr.on('data', (b) => (out += b)); p.on('error', (e) => (out += String(e)));
  p.on('close', (code) => { console.log(code ? `ВНИМАНИЕ  ${out.trim().replaceAll('ПЛОХО  ', '')}` : out.trim()); done(); });
}));
jobs.push(run('дорога на карту', 'node', ['--test', join(root, 'tools/card.test.mjs')]));
await Promise.all(jobs);
// Собранная страница о личном файле не знает: ни копии, ни следа в js.
if (only !== 'server' && existsSync(join(root, 'dist'))) {
  const leak = walk(join(root, 'dist')).filter((f) => /personal[^/]*$/.test(f) || /\.(js|html|json)$/.test(f) && readFileSync(f, 'utf8').includes('"_letter"'));
  if (leak.length) { console.error(`ПЛОХО  личный файл попал в сборку: ${leak.length} мест`); bad = 1; }
}
// Мавка сделана из сетки напарника и берёт его карты: перепекли его — на ней чужие пятна. Только предупреждение: другим веткам это не мешает.
for (const f of only === 'server' ? [] : readdirSync(join(root, 'assets/models')).filter((x) => /^mavka-.*\.json$/.test(x))) {
  const own = JSON.parse(readFileSync(join(root, 'assets/models', f), 'utf8')), mate = join(root, `assets/models/${own.like}.glb`); if (!existsSync(mate)) continue;
  if (own.mate !== createHash('sha256').update(readFileSync(mate)).digest('hex').slice(0, 16)) console.warn(`ВНИМАНИЕ  ${f.slice(0, -5)}: перепечён ${own.like}, запусти assets/models/src/mavka/rebuild`);
}
process.exit(bad);
