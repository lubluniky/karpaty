// Живая ли загрузка: снимает экран с композитора, пока страница разбирает модели, и ищет, сколько секунд подряд на нём ничего не двигалось.
//   tools/qa/gpu.sh live --run 'node tools/qa/live.mjs'      --hold 25 модели приходят через столько секунд; --choose 1 смотреть на экран выбора, под которым идёт загрузка; --size 912x420 --q low --lang ru --out out/live
// Двигалось — между кадрами сменилось не меньше 12 точек (мерцание огонька не считается). Код 1: стояло дольше 1,5 с.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';
const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [width, height] = flag('size', '912x420').split('x').map(Number), out = flag('out', 'out/live'), hold = Number(flag('hold', '0')) * 1000, onPick = args.includes('--choose'), port = 20000 + Math.floor(Math.random() * 20000);
mkdirSync(out, { recursive: true }); const tmp = mkdtempSync(join(tmpdir(), 'live-')), exe = join(tmp, 'host'), built = spawnSync('go', ['build', '-p', '4', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' });
if (built.status !== 0) { console.error('хост не собрался', built.error ?? built.stderr); process.exit(1); }
const host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', join(tmp, 's.json'), '-quiet', '-new'], { stdio: 'ignore' }), url = `http://127.0.0.1:${port}/?q=${flag('q', 'low')}&lang=${flag('lang', 'uk')}${onPick ? '' : '&who=3'}`;
for (let k = 0; k < 100; k++) { if (await fetch(url).then((r) => r.ok, () => false)) break; await sleep(100); }
const b = await launch(); let worst = 99;
try {
  const x = await b.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true }), p = await x.newPage(), c = await x.newCDPSession(p), shots = [];
  if (hold) { const until = Date.now() + hold; await x.route('**/assets/models/**', async (r) => { await sleep(until - Date.now()); await r.continue().catch(() => {}); }); }
  await p.addInitScript(() => { const T = (globalThis.busy = []); try { new PerformanceObserver((l) => { for (const e of l.getEntries()) T.push(e.duration); }).observe({ type: 'longtask', buffered: true }); } catch {} });
  await p.goto(url); await p.waitForSelector('.tk-name'); await p.locator('.tk-name').tap(); await p.keyboard.type('Оля'); await p.locator('form button.go').tap();
  const go = p.locator('.brightbar button.go'); await go.waitFor({ timeout: 3000 }).catch(() => {}); if (await go.count()) await go.tap();
  c.on('Page.screencastFrame', (f) => { shots.push([f.metadata.timestamp, f.data]); void c.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await c.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: width, maxHeight: height }); const t0 = Date.now() / 1000;
  await p.waitForFunction((c) => (c || document.querySelector('.load')?.hidden) && globalThis.karpaty?.game.placed, onPick, { timeout: 120000 }); const t1 = await p.evaluate(() => performance.timeOrigin / 1000 + performance.now() / 1000); await c.send('Page.stopScreencast');
  const busy = await p.evaluate(() => Math.max(0, ...globalThis.busy)); await p.close();
  const w = await x.newPage(), all = shots.filter(([t]) => t >= t0 && t < t1 - 0.3), pick = []; for (const s of all) if (!pick.length || s[0] - pick.at(-1)[0] >= 0.2) pick.push(s);
  let same = pick[0]?.[0] ?? t0, at = 0; worst = same - t0;
  await w.evaluate(() => { const v = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); let was = null; globalThis.diff = async (d) => { const i = new Image(); i.src = `data:image/jpeg;base64,${d}`; await i.decode(); v.canvas.width = i.width; v.canvas.height = i.height; v.drawImage(i, 0, 0); const a = v.getImageData(0, 0, i.width, i.height).data; let n = 0; if (was) for (let k = 0; k < a.length; k += 4) if (Math.abs(a[k] - was[k]) > 40) n++; was = a; return n; }; });
  for (const [t, d] of pick) { const n = await w.evaluate((q) => globalThis.diff(q), d); if (n >= 12) { if (t - same > worst) { worst = t - same; at = same - t0; } same = t; } } if (t1 - 0.3 - same > worst) { worst = t1 - 0.3 - same; at = same - t0; }
  for (let k = 0; k < 8 && pick.length; k++) { const s = pick[Math.floor(k * (pick.length - 1) / 7)]; writeFileSync(`${out}/${k}-${(s[0] - t0).toFixed(1)}s.jpg`, Buffer.from(s[1], 'base64')); }
  console.log(`${worst > 1.5 ? 'НЕТ' : 'да '} загрузка ${(t1 - t0).toFixed(1)} с, кадров ${all.length}, дольше всего экран стоял ${worst.toFixed(1)} с (на ${at.toFixed(1)}-й секунде); страница была занята подряд до ${(busy / 1000).toFixed(1)} с`);
} finally { await b.close(); const over = new Promise((r) => host.once('exit', r)); host.kill('SIGTERM'); await Promise.race([over, sleep(3000)]); rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
process.exit(worst > 1.5 ? 1 : 0);
