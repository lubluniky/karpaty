// Снимок страницы из готовой сборки dist/. На сервере рисует процессор, на Mini с --gpu — видеокарта.
//   node tools/shot.mjs <страница?параметры> <файл.png> [--size 1194x834] [--dpr 2] [--wait 3000] [--gpu] [--touch] [--eval 'js'] [--stats]
// На сервере: builder run --image mcr.microsoft.com/playwright:v1.66.1-noble --cpu 6 --mem 8 --collect out -- \
//   'npm ci --silent && npx vite build --logLevel warn && npm i --no-save --silent playwright@1.66.1 && node tools/shot.mjs sandbox/world.html out/a.png'
// Страница готова, когда document.documentElement.dataset.ready === '1'. Ошибки консоли печатаются и дают код 1.
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, rmdirSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';

const [page = 'index.html', out = 'out/shot.png', ...rest] = process.argv.slice(2);
const flag = (n, d) => { const i = rest.indexOf(`--${n}`); return i < 0 ? d : rest[i + 1]; };
const has = (n) => rest.includes(`--${n}`);
const [width, height] = flag('size', '1194x834').split('x').map(Number);
const dist = new URL('../dist/', import.meta.url).pathname;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4' };
const srv = createServer((q, s) => {
  const f = join(dist, normalize(decodeURIComponent(q.url.split('?')[0])));
  if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) { s.writeHead(404).end(); return; }
  s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream', 'content-length': statSync(f).size });
  createReadStream(f).pipe(s);
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));

const lock = '/tmp/karpaty-gpu.lock';
if (has('gpu')) for (let i = 0; ; i++) { try { mkdirSync(lock); break; } catch { if (i > 300) { console.error('видеокарта занята, замок', lock); process.exit(3); } await new Promise((r) => setTimeout(r, 1000)); } }
let code = 0, browser;
try {
  const { chromium } = await import(has('gpu') ? 'playwright-core' : 'playwright').catch(() => import('playwright'));
  browser = await chromium.launch(has('gpu') ? { channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }
    : { channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] });
  const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(flag('dpr', '1')), hasTouch: has('touch'), isMobile: has('touch') });
  p.on('console', (m) => { if (m.type() === 'error') { code = 1; console.error('консоль:', m.text()); } });
  p.on('pageerror', (e) => { code = 1; console.error('ошибка:', e.message); });
  await p.goto(`http://127.0.0.1:${srv.address().port}/${page}`);
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 180000 });
  await p.waitForTimeout(Number(flag('wait', '1500')));
  if (flag('eval')) console.log(JSON.stringify(await p.evaluate(flag('eval'))));
  if (has('stats')) console.log(JSON.stringify(await p.evaluate(() => globalThis.karpaty?.engine?.stats ?? null)));
  mkdirSync(dirname(out), { recursive: true });
  await p.screenshot({ path: out, timeout: 120000 });
  console.log(out);
} catch (e) { code = 1; console.error(String(e)); } finally { await browser?.close(); srv.close(); if (has('gpu')) rmdirSync(lock); }
process.exit(code);
