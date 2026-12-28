// Лист кадров из игры (песочница people): node assets/models/src/partner/shots.mjs out/лист.png 300x420 6 "who=ranger&from=0" "who=ranger&from=90" …
// Размер клетки, клеток в ряд, дальше кадры. Нужна готовая dist/ и playwright. Одна страница на все кадры: шейдеры собираются один раз.
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';
const [out, cell, row, ...qs] = process.argv.slice(2), [w, h] = cell.split('x').map(Number), n = Number(row), dist = new URL('../../../../dist/', import.meta.url).pathname; let bad = 0;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary' };
const srv = createServer((q, s) => { const f = join(dist, normalize(decodeURIComponent(q.url.split('?')[0]))); if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) return s.writeHead(404).end(); s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' }); createReadStream(f).pipe(s); }).listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));
const b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: w, height: h } });
p.on('console', (m) => { if (m.type() === 'error') { bad = 1; console.error('консоль:', m.text()); } }); p.on('pageerror', (e) => { bad = 1; console.error('ошибка:', e.message); });
const base = `http://127.0.0.1:${srv.address().port}/client/sandbox/people.html`, url = existsSync(join(dist, 'client/sandbox/people.html')) ? base : base.replace('/client', '');
await p.goto(`${url}?${qs[0]}&still=1&q=high&dpr=1`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 240_000 });
const shots = [];
for (const q of qs) { await p.evaluate(async (x) => { await globalThis.karpaty.stage(x); }, `${q}&still=1`); await p.waitForTimeout(Number(new URLSearchParams(q).get('hold') ?? 900)); shots.push((await p.screenshot({ type: 'png', timeout: 120_000 })).toString('base64')); }
console.log('всего', await p.evaluate(() => { const s = globalThis.karpaty.engine.stats; return `вызовов ${s.calls}, ${(s.tris / 1000).toFixed(1)} тыс., ${s.mb.toFixed(1)} МБ`; }));
const g = await b.newPage({ viewport: { width: w * Math.min(n, qs.length), height: h * Math.ceil(qs.length / n) } }); await g.setContent(`<style>body{margin:0;background:#000;display:grid;grid-template-columns:repeat(${Math.min(n, qs.length)},${w}px)}img{display:block}</style>${shots.map((x) => `<img src="data:image/png;base64,${x}">`).join('')}`); await g.waitForTimeout(300);
mkdirSync(dirname(out), { recursive: true }); await g.screenshot({ path: out }); await b.close(); srv.close(); process.exit(bad);
