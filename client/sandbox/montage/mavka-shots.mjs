// Много кадров Мавки одним браузером (на общей карте мало потоков): из корня копии
//   tools/qa/gpu.sh mavka --run 'node client/sandbox/montage/mavka-shots.mjs "from=180&board=7|s180.png|1000x800" …'
// Кадр: параметры sandbox/mavka.html (или страница целиком: sandbox/loner.html?…) | файл в out/ | размер. Рядом с файлом печатаются вызовы, треугольники и мегабайты.
import { createServer } from 'node:http'; import { createReadStream, existsSync, mkdirSync } from 'node:fs'; import { extname, join, normalize } from 'node:path'; import { chromium } from 'playwright';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = createServer((q, s) => { const f = join('dist', normalize(decodeURIComponent(q.url.split('?')[0]))); if (!existsSync(f)) { s.writeHead(404).end(); return; } s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' }); createReadStream(f).pipe(s); }).listen(0, '127.0.0.1'); await new Promise((r) => srv.once('listening', r));
let b; for (let i = 0; !b; i++) try { b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--renderer-process-limit=1', '--disable-extensions'] }); } catch (e) { if (i > 8) throw e; console.log('нет потоков, жду'); await new Promise((r) => setTimeout(r, 4000)); }
mkdirSync('out', { recursive: true }); let bad = 0;
const tab = async () => { const p = await b.newPage({ viewport: { width: 1000, height: 800 } }); p.on('console', (m) => { if (m.type() === 'error') { bad = 1; console.log('консоль:', m.text().slice(0, 900)); } }); p.on('pageerror', (e) => { bad = 1; console.log('ошибка:', e.message); }); return p; };
const jobs = process.argv.slice(2), tabs = await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, tab));
const card = await tabs[0].evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), i = g?.getExtension('WEBGL_debug_renderer_info'); return i ? String(g.getParameter(i.UNMASKED_RENDERER_WEBGL)) : 'нет'; }); if (/llvmpipe|swiftshader|нет/i.test(card)) { bad = 1; console.log('рисует процессор:', card); }
const again = new Map(), at = new Map(); // вкладка помнит, что открыто: следующий кадр Мавки ставится без перезагрузки
await Promise.all(tabs.map(async (p) => {
  for (let a; (a = jobs.shift());) {
    const [q, file, size = '1000x800'] = a.split('|'), [width, height] = size.split('x').map(Number), page = q.includes('.html') ? q : `sandbox/mavka.html?${q}`;
    try { await p.setViewportSize({ width, height }); if (at.get(p) === page.split('?')[0] && !q.includes('fresh')) { await p.evaluate((k) => globalThis.karpaty.stage(k), `?${page.split('?')[1]}`); await p.waitForTimeout(500); } else { await p.goto(`http://127.0.0.1:${srv.address().port}/${page}${page.includes('?') ? '&' : '?'}q=high&dpr=1`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 40000 }); at.set(p, await p.evaluate(() => !!globalThis.karpaty?.stage) ? page.split('?')[0] : ''); } await p.waitForTimeout(150); await p.screenshot({ path: `out/${file}` }); const s = await p.evaluate(() => ({ ...globalThis.karpaty?.engine?.stats, seen: globalThis.karpaty?.seen })); console.log(file, JSON.stringify({ calls: s?.calls, tris: s?.tris, mb: s?.mb, seen: s?.seen })); } catch (e) { const n = (again.get(a) ?? 0) + 1; again.set(a, n); if (n < 3) { jobs.push(a); await p.close().catch(() => {}); p = await tab(); } else { bad = 1; console.log(file, 'не снят:', String(e).slice(0, 200)); } }
  }
}));
await b.close(); srv.close(); process.exit(bad);
