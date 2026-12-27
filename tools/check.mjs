// Проверка целого: типы, сборка, данные, тесты клиента, go vet и go test. Независимые части идут одновременно.
// node tools/check.mjs [client|server] — только одна часть.
import { readdirSync, readFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname, server = join(root, 'server'), bin = join(root, 'node_modules/.bin');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
let bad = 0, n = 0;
for (const f of walk(join(root, 'data'))) if (f.endsWith('.json')) { try { JSON.parse(readFileSync(f, 'utf8')); n++; } catch (e) { console.error(f, String(e)); bad = 1; } }
console.log(`данные: ${n} файлов читаются`);

const run = (name, cmd, args, cwd = root) => new Promise((done) => {
  const t = performance.now(); let out = '';
  const p = spawn(cmd, args, { cwd });
  p.stdout.on('data', (b) => (out += b)); p.stderr.on('data', (b) => (out += b));
  p.on('error', (e) => (out += String(e)));
  p.on('close', (code) => {
    if (code !== 0) bad = 1;
    console.log(`${code === 0 ? 'хорошо' : 'ПЛОХО'}  ${name}  ${((performance.now() - t) / 1000).toFixed(1)} с`);
    if (code !== 0 && out.trim()) console.log(out.trim());
    done();
  });
});
const tests = walk(join(root, 'client/src')).filter((f) => f.endsWith('.test.ts'));
const only = process.argv[2], jobs = only === 'server' ? [] : [run('типы', join(bin, 'tsc'), ['--noEmit']), run('сборка', join(bin, 'vite'), ['build', '--logLevel', 'warn'])];
if (tests.length && only !== 'server') jobs.push(run(`тесты клиента (${tests.length})`, 'node', ['--test', '--test-reporter=dot', ...tests]));
if (only === 'client') { /* сервер не менялся */ }
else if (spawnSync('go', ['version']).status === 0) jobs.push(run('go vet', 'go', ['vet', './...'], server), run('go test', 'go', ['test', '-count=1', './...'], server) /* данные лежат вне модуля, кэш их правок не видит */);
else { console.log('go нет, сервер не проверен'); if (only) bad = 1; }
await Promise.all(jobs);
process.exit(bad);
