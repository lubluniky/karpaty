// Загрузка KTX2 в Хромиуме и WebKit из готовой сборки dist/, по http и НЕ с localhost: как iPad с ноутбука, без защищённого контекста.
//   node tools/tex/check.mjs out     → снимки out/*.png и таблица. На сервере, образ playwright; команда целиком в docs/textures.md
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { chromium, webkit } from 'playwright';

const out = process.argv[2] ?? 'out', only = process.argv[3], dist = new URL('../../dist/', import.meta.url).pathname; mkdirSync(out, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png' };
const srv = createServer((q, s) => { if (q.url === '/favicon.ico') return void s.writeHead(204).end(); const f = join(dist, normalize(decodeURIComponent(q.url.split('?')[0]))); if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) return void s.writeHead(404).end(); s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream', 'content-length': statSync(f).size }); createReadStream(f).pipe(s); }).listen(0, '0.0.0.0');
await new Promise((r) => srv.once('listening', r));
const ip = Object.values(networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal)?.address ?? '127.0.0.1', base = `http://${ip}:${srv.address().port}/sandbox/tex.html`;
const PAD = [1194, 834], PHONE = [912, 420], jobs = [
  ['rgba', 'c', 'fmt=rgba', PAD], ['ktx2-bc7', 'c', '', PAD], ['ktx2-astc', 'c', 'fmt=astc', PAD], ['rgba-close', 'c', 'fmt=rgba&close=1&still=1', PAD], ['ktx2-astc-close', 'c', 'fmt=astc&close=1&still=1', PAD],
  ['ktx2-phone', 'c', '', PHONE], ['churn', 'c', 'churn=40', PHONE], ['cut', 'c', '', PHONE], ['lost', 'c', '', PHONE], ['webkit', 'w', '', PAD], ['webkit-phone', 'w', '', PHONE],
].filter(([n]) => !only || new RegExp(only).test(n));
const browsers = { c: await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] }), w: jobs.some((j) => j[1] === 'w') ? await webkit.launch() : null };
let bad = 0; const queue = [...jobs], ready = (p) => p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 });
async function one([name, b, params, [width, height]]) {
  const p = await browsers[b].newPage({ viewport: { width, height } }), errs = [];
  p.on('console', (m) => { if (m.type() === 'error' || /WebGL|GL_INVALID/.test(m.text()) && !/ReadPixels|GPU stall/.test(m.text())) errs.push(m.text()); }); p.on('pageerror', (e) => errs.push(e.message));
  try {
    // cut: две первых попытки скачать цвет обрываются, загрузчик должен справиться сам.
    if (name === 'cut') { let n = 0; await p.route('**/ground/color.ktx2', (r) => (n++ < 2 ? r.abort() : r.continue())); }
    await p.goto(`${base}?${params}`); await ready(p);
    if (name === 'lost') { // потеря и возврат контекста: всё должно приехать заново
      const r = await p.evaluate(async () => { const r = globalThis.karpaty.engine.renderer, x = r.getContext().getExtension('WEBGL_lose_context'), tx = globalThis.karpaty.tx, was = tx.memory.mb, wait = (ms) => new Promise((k) => setTimeout(k, ms)); x.loseContext(); await wait(400); const gone = tx.memory.mb; x.restoreContext(); await wait(300); for (let i = 0; i < 200 && tx.pending; i++) await wait(100); await wait(400); return { was, gone, back: tx.memory.mb, pending: tx.pending }; });
      console.log('lost:', JSON.stringify(r)); if (r.pending || Math.abs(r.back - r.was) > 2) { bad = 1; console.log('ПЛОХО lost'); }
    }
    const z = await p.evaluate(() => globalThis.karpatyTex); await p.screenshot({ path: join(out, `${name}.png`), timeout: 90000 }); const g = z.report.owners.find((o) => o.owner === 'земля' || o.owner === 'пол');
    console.log(`${name}: ${z.format}, https ${z.secure}, готово ${z.loadedMs} мс, распаковка ${z.transcode.toFixed(0)} мс, порций ${z.portions} до ${z.worst.toFixed(1)} мс, сеть ${(z.net / 1e6).toFixed(1)} МБ, память ${z.report.mb.toFixed(1)} МБ (${JSON.stringify(Object.fromEntries(Object.entries(z.report.kinds).map(([k, v]) => [k, +v.toFixed(1)])))}), земля ${g?.mb.toFixed(1)} МБ`);
    if (name === 'webkit') console.log('  сжатие в WebKit:', z.exts.join(' ') || 'нет');  if (name === 'churn' && z.report.owners.some((o) => o.owner === 'проба')) { bad = 1; console.log('ПЛОХО churn: отпущенное осталось в памяти'); }
  } catch (e) { bad = 1; console.log(`ПЛОХО ${name}: ${String(e).slice(0, 400)}`); }
  const real = errs.filter((e) => !(name === 'cut' && /ERR_FAILED/.test(e)) && !(name === 'lost' && /[Cc]ontext/.test(e))); if (real.length) { bad = 1; console.log(`ПЛОХО ${name}, консоль: ${[...new Set(real)].slice(0, 4).join(' | ').slice(0, 900)}`); } await p.close();
}
await Promise.all([0, 1, 2].map(async () => { for (let j; (j = queue.shift());) await one(j); }));
// Числа бывают хороши, а на экране мусор: сравнить снимки с распаковкой без сжатия. Хуже 24 дБ — сломано.
const url = (n) => `data:image/png;base64,${readFileSync(join(out, `${n}.png`)).toString('base64')}`, pg = await browsers.c.newPage();
for (const [a, b] of [['rgba', 'ktx2-bc7'], ['rgba', 'ktx2-astc'], ['rgba', 'webkit'], ['rgba-close', 'ktx2-astc-close']]) if ([a, b].every((n) => existsSync(join(out, `${n}.png`)))) {
  const db = await pg.evaluate(async (u) => { const [x, y] = await Promise.all(u.map(async (s) => { const i = new Image(); i.src = s; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 100, i.width, i.height - 100).data; })); let e = 0; for (let k = 0; k < x.length; k++) e += (x[k] - y[k]) ** 2; return 10 * Math.log10(255 ** 2 / Math.max(1e-6, e / x.length * 4 / 3)); }, [url(a), url(b)]);
  console.log(`${b} против ${a}: ${db.toFixed(1)} дБ`); if (db < 24) { bad = 1; console.log(`ПЛОХО ${b}: картинка не та`); }
}
await browsers.c.close(); await browsers.w?.close(); srv.close(); console.log(bad ? 'ЕСТЬ СБОИ' : 'всё хорошо'); process.exit(bad);
