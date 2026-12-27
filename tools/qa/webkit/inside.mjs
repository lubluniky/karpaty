// Работает на сервере, его зовёт run.mjs. Собирает деревья, открывает страницы сразу в двух движках, складывает снимки и out/report.json.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { cpSync, createReadStream, linkSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { networkInterfaces, availableParallelism } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { chromium, webkit } from 'playwright';

const plan = JSON.parse(readFileSync('plan.json', 'utf8')), probe = readFileSync('probe.js', 'utf8'), out = 'out'; mkdirSync(out, { recursive: true });
for (const [tree, files] of Object.entries(JSON.parse(readFileSync('files.json', 'utf8')))) { for (const [f, h] of Object.entries(files)) { const to = join('trees', tree, f); mkdirSync(dirname(to), { recursive: true }); linkSync(join('blobs', h), to); } if (!existsSync(join('trees', tree, 'data/personal.json'))) writeFileSync(join('trees', tree, 'data/personal.json'), '{}'); }
const t0 = Date.now(), say = (...a) => console.error(`${((Date.now() - t0) / 1000).toFixed(0)}с`, ...a);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4' };
// У каждой копии свой порт: страницы просят /assets от корня, как на настоящем хосте.
const ports = {}, servers = [];
const serve = async (tree) => { const srv = createServer((q, s) => {
  const f = join('trees', tree, 'dist', normalize('/' + decodeURIComponent(q.url.split('?')[0])));
  if (!existsSync(f) || !statSync(f).isFile()) return void s.writeHead(404).end();
  s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream', 'content-length': statSync(f).size }); createReadStream(f).pipe(s);
}).listen(0, '0.0.0.0'); await new Promise((r) => srv.once('listening', r)); ports[tree] = srv.address().port; servers.push(srv); };
for (const t of new Set(plan.pages.map((p) => p.tree))) await serve(t);
// loopback — безопасный контекст, как у игры по https. --http: адрес сети, как если бы открыли без https.
const ip = Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal)?.address ?? '127.0.0.1';
const base = (tree) => `http://${plan.http ? ip : '127.0.0.1'}:${ports[tree]}`;

async function pool(items, n, f) { const q = [...items]; await Promise.all(Array.from({ length: n }, async () => { for (let x; (x = q.shift());) await f(x); })); }
const cores = availableParallelism(), broken = {};
const build = (tree) => new Promise((ok) => {
  let log = ''; const p = spawn(join(process.cwd(), 'node_modules/.bin/vite'), ['build', '--logLevel', 'error'], { cwd: join('trees', tree) });
  p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d));
  p.on('close', (c) => { if (c) { broken[tree] = log.replace(/\x1b\[\d+m/g, '').trim().slice(0, 700); say('не собралось:', tree); } ok(); });
});
await pool([...new Set(plan.pages.map((p) => p.tree))], cores, build); say('собрано');

const engines = {
  webkit: () => webkit.launch(),
  chromium: () => chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] }),
};
const rows = [];
async function visit({ page, engine }) {
  const row = { ...page, engine, console: [], ok: false, sec: 0 }; rows.push(row);
  if (broken[page.tree]) { row.console.push('НЕ СОБРАЛОСЬ: ' + broken[page.tree]); return; }
  const from = Date.now(); let b;
  try {
    b = await engines[engine]();
    const [width, height] = plan.size, ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true });
    await ctx.addInitScript(probe); const p = await ctx.newPage(), add = (s) => { s = s.slice(0, 900); if (row.console.length < 40 && !row.console.includes(s)) row.console.push(s); };
    p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') add(`${m.type()}: ${m.text()}`); });
    let fell; const early = new Promise((r) => (fell = r)); p.on('pageerror', (e) => { add('ошибка: ' + e.message); setTimeout(fell, 8000); }); p.on('crash', () => add('ВКЛАДКА УПАЛА'));
    p.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) add(`${r.status()} ${new URL(r.url()).pathname}`); });
    await p.goto(`${base(page.tree)}/${page.page}${page.query ? '?' + page.query : ''}`, { waitUntil: 'commit' }); // load ждёт весь модуль, а он бывает долгим
    // Упала с ошибкой — до конца срока не ждём.
    if (page.tap) await p.tap(page.tap, { timeout: 30000 });
    const ready = p.waitForFunction((tap) => tap ? !document.querySelector(tap) : document.documentElement.dataset.ready === '1', page.tap ?? null, { timeout: plan.timeout, polling: 250 }).then(() => (row.ok = true), () => add(`не готова за ${plan.timeout / 1000} с`));
    await Promise.race([ready, early]); if (!row.ok && !row.console.some((x) => x.startsWith('не готова'))) add('не готова после ошибки');
    row.sec = (Date.now() - from) / 1000; await p.waitForTimeout(page.tap ? 4000 : 700);
    row.probe = await p.evaluate(() => globalThis.__probe?.collect?.() ?? null); row.png = `${page.id}.${engine}.png`;
    await p.screenshot({ path: join(out, row.png), timeout: 90000 });
    if (plan.lose && row.ok && engine === 'webkit') { row.lose = await p.evaluate(() => globalThis.__probe.lose()); row.lostPng = `${page.id}.lost.png`; await p.screenshot({ path: join(out, row.lostPng), timeout: 90000 }); }
  } catch (e) { row.ok = false; row.console.push(String(e).slice(0, 400)); } finally { await b?.close().catch(() => {}); }
  say(engine, page.id, row.ok ? 'готово' : 'НЕТ', row.sec.toFixed(0) + 'с', row.ok ? '' : row.console.slice(0, 3).join(' | ').slice(0, 300));
}
await pool(plan.pages.flatMap((page) => Object.keys(engines).map((engine) => ({ page, engine }))), plan.parallel ?? Math.max(1, cores >> 1), visit);

// Сначала отчёт и сборки, потом склейка: её сбой не должен стоить всего прогона.
const report = () => writeFileSync(join(out, 'report.json'), JSON.stringify({ sec: (Date.now() - t0) / 1000, cores, broken, rows }, null, 1)); report();
if (plan.dist) for (const t of new Set(plan.pages.map((p) => p.tree))) if (!broken[t]) cpSync(join('trees', t, 'dist'), join('dists', t), { recursive: true });

// Рядом: WebKit, Хромиум и разница, усиленная вчетверо.
const b = await engines.chromium(), p = await b.newPage();
for (const page of plan.pages) try {
  const [w, c] = ['webkit', 'chromium'].map((e) => rows.find((r) => r.id === page.id && r.engine === e)); if (!w?.png || !c?.png || !existsSync(join(out, w.png)) || !existsSync(join(out, c.png))) continue;
  const uri = (f) => 'data:image/png;base64,' + readFileSync(join(out, f)).toString('base64');
  const r = await p.evaluate(async ([a, d]) => {
    const load = async (u) => { const i = new Image(); i.src = u; await i.decode(); return i; }, [x, y] = await Promise.all([load(a), load(d)]), W = x.width, H = x.height, k = document.createElement('canvas'); k.width = W * 3; k.height = H; const g = k.getContext('2d', { willReadFrequently: true });
    g.drawImage(x, 0, 0); g.drawImage(y, W, 0); const A = g.getImageData(0, 0, W, H), B = g.getImageData(W, 0, W, H); let sum = 0, far = 0, la = 0, lb = 0;
    for (let i = 0; i < A.data.length; i += 4) { let m = 0; for (let j = 0; j < 3; j++) { const e = Math.abs(A.data[i + j] - B.data[i + j]); la += A.data[i + j]; lb += B.data[i + j]; sum += e; m = Math.max(m, e); A.data[i + j] = Math.min(255, e * 4); } if (m > 24) far++; }
    g.putImageData(A, W * 2, 0); const n = W * H; return { mean: sum / n / 3, far: (far / n) * 100, light: [la / n / 3, lb / n / 3], jpg: k.toDataURL('image/jpeg', 0.86) };
  }, [uri(w.png), uri(c.png)]);
  writeFileSync(join(out, `${page.id}.pair.jpg`), Buffer.from(r.jpg.split(',')[1], 'base64')); w.diff = { mean: r.mean, far: r.far, light: r.light };
  if (w.lostPng) w.lostLight = await p.evaluate(async (us) => Promise.all(us.map(async (u) => { const i = new Image(); i.src = u; await i.decode(); const k = document.createElement('canvas'); k.width = k.height = 64; const g = k.getContext('2d'); g.drawImage(i, 0, 0, 64, 64); const d = g.getImageData(0, 0, 64, 64).data; let s = 0; for (let j = 0; j < d.length; j += 4) s += d[j] + d[j + 1] + d[j + 2]; return s / 64 / 64 / 3; })), [uri(w.png), uri(w.lostPng)]);
} catch (e) { say('пара не склеилась:', page.id, String(e).slice(0, 200)); }
await b.close(); for (const s of servers) s.close();
report(); say('всё');
