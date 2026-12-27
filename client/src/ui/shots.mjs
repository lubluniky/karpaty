// Снимки интерфейса на сервере, все сразу: node client/src/ui/shots.mjs <папка> [фильтр]. Нужна готовая dist/.
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';
const [out = 'out/ui', only = ''] = process.argv.slice(2), dist = new URL('../../../dist/', import.meta.url).pathname;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const srv = createServer((q, s) => { const f = join(dist, normalize(decodeURIComponent(q.url.split('?')[0]))); if (!existsSync(f) || !statSync(f).isFile()) { s.writeHead(404).end(); return; } s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' }); createReadStream(f).pipe(s); }).listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));
const sizes = { ipad: [1194, 834, ''], iphone: [912, 420, '&notch=1'] };
const views = {
  'start': 's=start&name=ОЛЕНА&hero=0', 'start-blue': 's=start&name=МАКС&hero=1', 'start-empty': 's=start&name=',
  'hud-calm': 's=calm&mate=Максим', 'hud-bad': 's=bad&mate=Максим', 'hud-keys': 's=calm&input=keys',
};
const jobs = []; for (const [v, q] of Object.entries(views)) for (const [d, [w, h, x]] of Object.entries(sizes)) for (const l of ['uk', 'ru']) { const n = `${v}-${d}-${l}`; if (!only || only.split(',').some((o) => n.includes(o))) jobs.push([n, `${q}${x}&lang=${l}`, w, h]); }
const b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox'] }); mkdirSync(out, { recursive: true }); let bad = 0;
const run = async () => { for (let j; (j = jobs.shift());) { const [n, q, width, height] = j, c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 2 }), p = await c.newPage(); p.on('pageerror', (e) => { bad = 1; console.log(n, e.message); }); p.on('console', (m) => { if (m.type() === 'error') { bad = 1; console.log(n, m.text()); } });
  await p.goto(`http://127.0.0.1:${srv.address().port}/sandbox/ui.html?${q}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 30000 }); await p.waitForTimeout(1300); await p.screenshot({ path: `${out}/${n}.png` }); await c.close(); } };
await Promise.all([run(), run(), run(), run()]); await b.close(); srv.close(); console.log('готово, ошибок:', bad); process.exit(bad);
