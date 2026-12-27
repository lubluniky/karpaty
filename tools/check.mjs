// Быстрая проверка целого: данные читаются, протокол совпадает у обеих сторон, сервер собирается.
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
let n = 0;
for (const f of walk(join(root, 'data'))) if (f.endsWith('.json')) { try { JSON.parse(readFileSync(f, 'utf8')); n++; } catch (e) { console.error(f, String(e)); process.exit(1); } }
console.log(`данные: ${n} файлов читаются`);
const run = (cmd, args, cwd) => { const r = spawnSync(cmd, args, { cwd, stdio: 'inherit' }); if (r.status !== 0) process.exit(r.status ?? 1); };
const tests = walk(join(root, 'client/src')).filter((f) => f.endsWith('.test.ts'));
if (tests.length) run('node', ['--test', '--test-reporter=dot', ...tests], root);
try { execFileSync('go', ['version'], { stdio: 'ignore' }); } catch { console.log('go нет, сервер не проверен'); process.exit(0); }
run('go', ['vet', './...'], join(root, 'server'));
run('go', ['test', './...'], join(root, 'server'));
