// Видеопамять глав на настоящем сервере: вход сразу в главу, переход из первой, возврат, обновление страницы и потеря видеокарты.
//   tools/qa/gpu.sh engine --run '(cd server && CGO_ENABLED=0 go build -o ../karpaty ./cmd/karpaty); node tools/qa/mem.mjs [--ch 2,5] [--dir .] [--saves папка с ch5.json] [--out out/mem] [--chain 1,2,3,4,5] [--jobs вход,переход,подряд,застрял]'
// Печатает МБ счёта vram-audit (плотность 1,6, 1194×834) и какие миры страница скачала. Код 1: в главе 1 после возврата больше, чем было, или вход и переход расходятся больше чем на 2 МБ (осталось от прошлой главы или репетиция прошла без моделей), или застрявший файл держит вход, или есть ошибки страницы.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { launch } from './page.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; }, dir = arg('dir', '.'), saves = arg('saves', ''), out = arg('out', 'out/mem'), list = arg('ch', '2,5').split(',').map(Number), chain = arg('chain', '').split(',').filter(Boolean).map(Number);
const HOOK = readFileSync(new URL('./vram-audit.mjs', import.meta.url), 'utf8').match(/const HOOK_SCRIPT = (\(\) => \{[\s\S]*?\n\});/)[1], tmp = mkdtempSync(join(tmpdir(), 'karpaty-mem-')), bad = [], res = {}; mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, what, ms = 90000) => { for (const e = Date.now() + ms; Date.now() < e; await sleep(100)) { const v = await f().catch(() => null); if (v) return v; } throw new Error(`не дождался: ${what}`); };
let n = 0;
const host = async (ch, port = 0) => {
  const save = join(tmp, `s${++n}.json`), own = saves && join(saves, `ch${ch}.json`); if (own && existsSync(own)) copyFileSync(own, save);
  const h = spawn('./karpaty', ['-dir', dir, '-addr', `127.0.0.1:${port}`, '-save', save, ...(own && existsSync(own) ? [] : ['-chapter', String(ch)]), '-quiet', '-seed', '7', '-personal', ''], { stdio: ['ignore', 'ignore', 'pipe'] }); let log = ''; h.stderr.on('data', (x) => { log += x; });
  const m = await until(async () => log.match(/http:\/\/127\.0\.0\.1:(\d+)/), `хост главы ${ch}: ${log.slice(-300)}`, 20000);
  return { port: Number(m[1]), stop: () => new Promise((r) => { h.once('exit', r); h.kill('SIGTERM'); }) };
};
/** Память перестала меняться: два одинаковых счёта через секунду, не раньше трёх секунд на месте. */
const weigh = async (p, name, ch) => {
  await until(() => p.evaluate((c) => { const g = globalThis.karpaty; return !!g?.game?.placed && g.net.state.chapter === c && g.net.state.link === 'open' && !!g.world; }, ch), `${name}: герой в главе ${ch}`); const took = p.from ? `  вошли за ${((Date.now() - p.from) / 1000).toFixed(1)} с` : ''; p.from = 0; await sleep(3000);
  let r = null, was = -1; for (let i = 0; i < 12; i++) { r = await p.evaluate(() => { globalThis.karpaty.engine.renderer.getContext().finish(); return globalThis.__vramAudit(); }); if (r.totals.glTotalMB === was) break; was = r.totals.glTotalMB; await sleep(1000); }
  await p.screenshot({ path: join(out, `${name}.jpg`), quality: 88, timeout: 60000 }); writeFileSync(join(out, `${name}.json`), JSON.stringify(r));
  const miri = p.miri.splice(0).join(', '), t = r.totals; res[name] = t; console.log(`${name.padEnd(16)} ${t.glTotalMB.toFixed(2)} МБ (картинки ${t.texMB.toFixed(2)}, ${t.texCount} шт; буферы ${t.bufMB.toFixed(2)}; экраны ${t.rbMB.toFixed(2)})  миры: ${miri || '—'}${took}`); return t.glTotalMB;
};
const open = async (b, port, stuck = '') => {
  const c = await b.newContext({ viewport: { width: 1194, height: 834 }, deviceScaleFactor: 2 }), p = await c.newPage(); p.miri = []; p.from = Date.now();
  p.on('pageerror', (e) => bad.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebSocket/.test(m.text())) bad.push(m.text().slice(0, 200)); }); p.on('request', (q) => { const m = /world\/(ch\d+)\.json/.exec(q.url()); if (m) p.miri.push(m[1]); });
  if (stuck) await p.route(stuck, () => {}); await p.addInitScript(`(${HOOK})()`); await p.addInitScript(() => { try { localStorage.setItem('kin.lit', '1'); } catch { /* память закрыта */ } }); await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=0&name=a&q=high&dpr=1.6`, { timeout: 90000 }); return p;
};
const lose = (p) => p.evaluate(async () => { const x = globalThis.karpaty.engine.renderer.getContext().getExtension('WEBGL_lose_context'); x.loseContext(); await new Promise((r) => setTimeout(r, 700)); x.restoreContext(); });
const only = arg('jobs', 'вход,переход,подряд,застрял').split(','), want = (n) => only.includes(n);
const jobs = [
  ...(want('вход') ? list : []).map((ch) => async (b) => { const h = await host(ch), p = await open(b, h.port), a = await weigh(p, `вход-${ch}`, ch); await p.reload(); await weigh(p, `обновил-${ch}`, ch); await lose(p); await sleep(4000); await weigh(p, `потеря-${ch}`, ch); void a; await p.context().close(); await h.stop(); }),
  ...(want('переход') ? list : []).map((ch, i) => async (b) => { let h = await host(1); const p = await open(b, h.port), a = await weigh(p, `первая-${ch}`, 1), port = h.port; await h.stop(); h = await host(ch, port); await weigh(p, `переход-1-${ch}`, ch); if (!i) { await h.stop(); h = await host(1, port); const z = await weigh(p, `возврат-${ch}-1`, 1); if (z > a + 2) bad.push(`глава 1 после возврата: ${z} МБ, было ${a}`); } await p.context().close(); await h.stop(); }),
  // Как у игрока: все главы подряд на одной странице.
  ...(chain.length && want('подряд') ? [async (b) => { let h = await host(chain[0]), p = null; const port = h.port; for (const [i, ch] of chain.entries()) { if (i) { await h.stop(); h = await host(ch, port); } p ??= await open(b, port); await weigh(p, `подряд-${ch}`, ch); } await p.context().close(); await h.stop(); }] : []),
  // Модель чудища не приехала вовсе: вход подождёт и начнёт без неё.
  ...(want('застрял') ? [async (b) => { const ch = list.at(-1), h = await host(ch), t = Date.now(), p = await open(b, h.port, '**/models/kontroler.glb'); await until(() => p.evaluate(() => !!globalThis.karpaty?.game?.placed), 'вход с застрявшим файлом', 60000); const s = (Date.now() - t) / 1000; console.log(`застрял файл: вход за ${s.toFixed(1)} с`); if (s > 45) bad.push(`застрявший файл держит вход ${s} с`); await p.context().close(); await h.stop(); }] : []),
];
await Promise.all([0, 1].slice(0, jobs.length).map(async () => { const b = await launch(); for (let j; (j = jobs.shift());) try { await j(b); } catch (e) { bad.push(String(e.message).slice(0, 300)); } await b.close(); }));
for (const ch of list) { const a = res[`вход-${ch}`], z = res[`переход-1-${ch}`]; if (a && z && Math.abs(z.glTotalMB - a.glTotalMB) > 2) bad.push(`глава ${ch}: вход ${a.glTotalMB}, переход ${z.glTotalMB} МБ`); }
for (const x of new Set(bad)) console.log('ПЛОХО:', x); process.exit(bad.length ? 1 : 0);
