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
  'pause': 's=pause&mate=Максим', 'pause-off': 's=pause&mate=Максим&off=1', 'settings': 's=settings', 'help': 's=help', 'help-keys': 's=help&input=keys', 'bright': 's=start&name=ОЛЕНА&first=1&go=1', 'load': 's=load', 'failed': 's=failed',
  'lost': 's=lost', 'long': 's=long', 'taken': 's=hero_taken', 'version': 's=version', 'replaced': 's=replaced', 'end': 's=end', 'clock': 's=clock',
  'bag': 's=bag&kit=1', 'bag-pick': 's=bag&kit=1&pick=6&mate=Максим', 'crate': 's=crate&kit=1', 'start-ask': 's=start&name=&ask=1', 'pads-lefty': 's=calm&kit=1&lefty=1&quest=ch1.wood.0&need=24', 'ticket': 's=calm&kit=1&ticket=1&mate=Максим', 'ticket-both': 's=calm&kit=1&ticket=2&hero=1&mate=Максим', 'card-keys': 's=calm&kit=1&card=1&input=keys',
  'goal-ticket': 's=calm&kit=1&quest=ch1.wake.0&need=2&goal=0.03,0.55', 'goal-radio': 's=calm&kit=1&quest=ch1.radio.0&goal=0.60,0.38&radio=1', 'goal-wood': 's=calm&kit=1&quest=ch1.wood.0&n=7&need=24&goal=0.97,0.4', 'place-text': 's=place-text&mate=Юрій', 'place-photo': 's=place-photo&mate=Юрій', 'place-only': 's=place-only&mate=Юрій', 'place-long': 's=place-long&mate=Юрій', 'own-radio': 's=own-radio&kit=1&mate=Юрій', 'goal-far': 's=calm&kit=1&quest=ch1.wood.0&n=7&need=24&goal=0.3,3&far=1&mate=Юрій', 'goal-count': 's=calm&kit=1&quest=ch1.steam.1&n=31&need=45&wait=7&note=quest.ch1.tree.hint', 'goal-back': 's=calm&kit=1&quest=ch1.windows.0&need=8&goal=0.02,0.4', 'leaf': 's=leaf', 'leaf-short': 's=leaf-short', 'letter': 's=letter', 'fin': 's=fin&wait=4', 'fin-next': 's=fin-next&wait=4', 'brake': 's=calm&kit=1&quest=ch1.depart.2&wait=7&note=fail.handbrake&goal=0.02,0.6', 'mate-down': 's=bad&mate=Максим&back=1', 'fall': 's=fall&mate=Максим', 'held': 's=held&mate=Максим', 'card': 's=calm&kit=1&card=1', 'hud-calm': 's=calm&mate=Максим', 'hud-bad': 's=bad&mate=Максим', 'hud-keys': 's=calm&input=keys',
};
const jobs = []; for (const [v, q] of Object.entries(views)) for (const [d, [w, h, x]] of Object.entries(sizes)) for (const l of ['uk', 'ru']) { const n = `${v}-${d}-${l}`; if (!only || only.split(',').some((o) => n.includes(o))) jobs.push([n, `${q}${x}&lang=${l}`, w, h]); }
if (!only || 'turn-iphone-uk'.includes(only)) for (const l of ['uk', 'ru']) jobs.push([`turn-iphone-${l}`, `s=calm&lang=${l}`, 420, 912]);
const b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox'] }); mkdirSync(out, { recursive: true }); let bad = 0;
const run = async () => { for (let j; (j = jobs.shift());) { const [n, q, width, height] = j, c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: n.startsWith('turn') }), p = await c.newPage(); p.on('pageerror', (e) => { bad = 1; console.log(n, e.message); }); p.on('console', (m) => { if (m.type() === 'error') { bad = 1; console.log(n, m.text()); } });
  await p.goto(`http://127.0.0.1:${srv.address().port}/sandbox/ui.html?${q}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 30000 }); if (q.includes('go=1')) await p.click('.start .go'); await p.waitForTimeout(q.includes('s=end') ? 3600 : q.includes('s=clock') ? 4300 : q.includes('wait=4') ? 3000 : q.includes('wait=7') ? 7600 : 1300); await p.screenshot({ path: `${out}/${n}.png` }); await c.close(); } };
await Promise.all(Array.from({ length: 6 }, run)); await b.close(); srv.close(); console.log('готово, ошибок:', bad); process.exit(bad);
