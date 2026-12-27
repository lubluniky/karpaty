// Из чего состоит первая загрузка: каждый файл до показа игры, сколько весит по сети, когда приехал. Холодный кэш, один игрок.
//   tools/qa/gpu.sh weight --run '(cd server && go build -o ../karpaty-host ./cmd/karpaty) && node tools/qa/weight.mjs --net 50'
// --pack — игра изнутри собранной программы, уже сжатая, как у игроков (сначала node tools/pack.mjs dist server/internal/web/site и go build); без него файлы едут как есть и цифра выше.
// --skip 'выражение' — что если этих файлов не качать: запросы к ним обрываются.
// --size 1194x834 (для телефона 844x390), --net мегабит в секунду (0 — без зажима), --after 20 сколько секунд слушать после показа, --out out/weight, --all — весь список, а не папки.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';
import { ours, fresh } from './host.mjs';
import { ear, slow } from './ear.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const size = flag('size', '1194x834'), [width, height] = size.split('x').map(Number), net = Number(flag('net', '50')), after = Number(flag('after', '20')), out = flag('out', 'out/weight'), server = flag('server', './karpaty-host');
mkdirSync(out, { recursive: true }); const pack = args.includes('--pack'), skip = flag('skip'); if (!pack && typeof fresh === 'function') fresh(server);
const tmp = mkdtempSync(join(tmpdir(), 'weight-')), port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const host = spawn(server, [...(pack ? [] : ['-dir', '.']), '-addr', `127.0.0.1:${port}`, '-save', join(tmp, 's.json'), '-quiet', '-new'], { stdio: 'ignore' });
if (!pack) await ours(host, port); else for (let i = 0; i < 100 && !(await fetch(`http://127.0.0.1:${port}/stats`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 100)); // в программе страница помечена сборкой и с dist не совпадёт
const b = await launch(); let code = 0;
try {
  const x = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, isMobile: true }), p = await x.newPage(), c = await x.newCDPSession(p), files = new Map(); await p.addInitScript(ear);
  await c.send('Network.enable'); c.on('Network.requestWillBeSent', (e) => files.set(e.requestId, { url: e.request.url, at: e.timestamp, end: 0, wire: 0, raw: 0 })); c.on('Network.dataReceived', (e) => { const f = files.get(e.requestId); if (f) f.raw += e.dataLength; }); c.on('Network.loadingFinished', (e) => { const f = files.get(e.requestId); if (f) { f.end = e.timestamp; f.wire = e.encodedDataLength; } });
  if (skip) await x.route(new RegExp(skip), (q) => q.abort()); if (net) await slow(p, net); await p.goto(`http://127.0.0.1:${port}/?auto=1&q=low&dpr=1&name=qa`); await p.waitForFunction(() => globalThis.ear.t0, null, { timeout: 120000, polling: 50 });
  const load = await p.evaluate(() => globalThis.ear.t0 / 1000), all = () => [...files.values()].filter((f) => f.url.startsWith('http')), t0 = Math.min(...all().map((f) => f.at)); await p.waitForTimeout(after * 1000);
  const list = all().filter((f) => f.end).map((f) => ({ path: decodeURIComponent(new URL(f.url).pathname).slice(1) || 'index.html', wire: f.wire, raw: f.raw, from: +(f.at - t0).toFixed(2), to: +(f.end - t0).toFixed(2) })).sort((a, z) => z.wire - a.wire), before = list.filter((f) => f.from < load), mb = (l) => (l.reduce((n, f) => n + f.wire, 0) / 1e6).toFixed(1);
  console.log(`${pack ? 'программа' : 'папка'}${skip ? ' без лишнего' : ''}, ${size}, ${net || 'без зажима'}${net ? ' Мбит/с' : ''}: показ через ${load.toFixed(1)} с, до него ${mb(before)} МБ, ${before.length} файлов; ещё ${mb(list.filter((f) => f.from >= load))} МБ за ${after} с после`);
  const dir = {}; for (const f of before) { const k = f.path.split('/').slice(0, 3).filter((s) => !/\.\w+$/.test(s)).join('/') || '/', v = (dir[k] ??= [0, 0]); v[0]++; v[1] += f.wire; }
  for (const [k, [n, m]] of Object.entries(dir).sort((a, z) => z[1][1] - a[1][1])) console.log(`  ${(m / 1e6).toFixed(2).padStart(6)} МБ  ${String(n).padStart(3)} шт.  ${k}`);
  if (args.includes('--all')) for (const f of before) console.log(`  ${(f.wire / 1e6).toFixed(3).padStart(7)} МБ (в файле ${(f.raw / 1e6).toFixed(3)})  ${f.from.toFixed(1)}–${f.to.toFixed(1)} с  ${f.path}`);
  writeFileSync(`${out}/weight-${size}.json`, JSON.stringify({ size, net, load, list }, null, 1));
} catch (e) { console.error(e); code = 1; } finally { await b.close(); host.kill('SIGTERM'); rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } process.exit(code);
