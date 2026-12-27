// Вход на настоящий сервер при медленной сети: node client/src/ui/enter.mjs <случаи через запятую>. Нужны dist/, go и видеокарта.
// early — «Грати» до загрузки моделей у обоих; twice — нажато трижды; hide — нажато и сразу свёрнута страница; late — второй позже на двадцать секунд и загрузку.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
const only = (process.argv[2] ?? 'early,twice,hide,late').split(','), tmp = mkdtempSync(join(tmpdir(), 'enter-')), exe = join(tmp, 'host'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'хорошо' : 'ПЛОХО ', n, v ? x : x || ''); };
const built = spawnSync('go', ['build', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status !== 0) { console.error(built.error ?? built.stderr); process.exit(1); }
const b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] });
const world = async (name, f) => {
  const port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); }), base = `http://127.0.0.1:${port}/`, host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', join(tmp, `${name}.json`), '-quiet', '-new'], { stdio: 'ignore' }), pages = [];
  for (let i = 0; i < 100; i++) { if (await fetch(base).then((r) => r.ok, () => false)) break; await sleep(100); }
  /** Страница с заполненным билетом; первая модель приходит через slow мс, поэтому «Грати» точно раньше игры. */
  const page = async (who, hero, slow = 4000) => { const c = await b.newContext({ viewport: { width: 912, height: 420 }, hasTouch: true, isMobile: true }), p = await c.newPage(); pages.push(c); p.setDefaultTimeout(70000); p.on('pageerror', (e) => ok(`${name}: ошибка страницы у ${who}`, false, e.message));
    await p.addInitScript(([n, h]) => { localStorage.setItem('kin.lit', '1'); localStorage.setItem('kin.me', JSON.stringify({ name: n, hero: h }));
      // Свёрнутая страница: кадров нет, document.hidden правда. Сокеты и загрузка живут, как в настоящем браузере в первые секунды.
      const raf = globalThis.requestAnimationFrame.bind(globalThis); let off = false, box = []; globalThis.requestAnimationFrame = (g) => off ? (box.push(g), 0) : raf((t) => { if (off) box.push(g); else g(t); });
      Object.defineProperty(document, 'hidden', { get: () => off }); Object.defineProperty(document, 'visibilityState', { get: () => (off ? 'hidden' : 'visible') }); globalThis.fold = (v) => { off = v; document.dispatchEvent(new Event('visibilitychange')); if (!v) { const q = box; box = []; q.forEach((g) => raf(g)); } };
      const S = globalThis.WebSocket; globalThis.socks = 0; globalThis.WebSocket = class extends S { constructor(...a) { super(...a); globalThis.socks++; } }; }, [who, hero]);
    let gate = null; await p.route('**/assets/models/**', async (r) => { gate ??= sleep(slow); await gate; await r.continue().catch(() => {}); }); await p.goto(`${base}index.html?q=low&dpr=1`); await p.waitForSelector('.start.whole .go'); return p; };
  const go = async (p, n = 1) => { const early = await p.evaluate((k) => { const was = !globalThis.karpaty, q = document.querySelector('.start .go'); for (let i = 0; i < k; i++) q.click(); return was; }, n); return early; };
  const stood = (p) => p.waitForFunction(() => globalThis.karpaty?.game?.placed && !globalThis.karpaty.ui.busy, null, { polling: 200 }).then(() => true, () => false), at = (p) => p.evaluate(() => ({ t: globalThis.karpaty.net.state.world.t, socks: globalThis.socks, on: globalThis.karpaty.net.state.mates.filter((m) => m.online).length, me: globalThis.karpaty.net.state.me }));
  try { await f({ page, go, stood, at }); } catch (e) { ok(`${name}: сценарий`, false, e.message.split('\n')[0]); } for (const c of pages) await c.close().catch(() => {}); host.kill();
};
const cases = {
  async early(w) { const two = await Promise.all([w.page('ЛЕСЯ', 0), w.page('ЮРА', 1)]), was = await Promise.all(two.map((p) => w.go(p))); ok('early: «Грати» нажато до игры у обоих', was.every(Boolean)); ok('early: оба встали', (await Promise.all(two.map(w.stood))).every(Boolean)); const a = await w.at(two[0]); await sleep(1500); const z = await w.at(two[0]); ok('early: часы мира идут, видят друг друга', z.t > a.t && z.on === 2, JSON.stringify([a, z])); },
  async twice(w) { const p = await w.page('ЛЕСЯ', 0); await w.go(p, 3); ok('twice: встал', await w.stood(p)); const a = await w.at(p); ok('twice: соединение одно и герой один', a.socks === 1 && a.on === 1, JSON.stringify(a)); },
  async hide(w) { const p = await w.page('ЛЕСЯ', 0, 2000); await w.go(p); await p.evaluate(() => globalThis.fold(true)); await sleep(9000); ok('hide: пока свёрнута, игра не началась', await p.evaluate(() => !globalThis.karpaty?.game?.placed)); await p.evaluate(() => globalThis.fold(false)); ok('hide: вернулись и встал', await w.stood(p)); const a = await w.at(p); await sleep(1500); ok('hide: часы мира идут', (await w.at(p)).t > a.t); },
  async late(w) { const x = await w.page('ЛЕСЯ', 0, 1000); await w.go(x); ok('late: первый встал один', await w.stood(x)); const y = await w.page('ЮРА', 1, 4000); await sleep(20000); await w.go(y); ok('late: второй встал через двадцать секунд с лишним', await w.stood(y)); /* world.t сервер не ведёт, клиент считает от последнего письма о мире: смотрим, что идёт у обоих */ const [a0, c0] = await Promise.all([w.at(x), w.at(y)]); await sleep(2000); const [a, c] = await Promise.all([w.at(x), w.at(y)]); ok('late: видят друг друга, время идёт у обоих', a.on === 2 && c.on === 2 && a.t !== a0.t && c.t !== c0.t, JSON.stringify([a, c])); },
};
await Promise.all(only.map((k) => world(k, cases[k]))); await b.close(); console.log(bad ? `не прошло: ${bad}` : 'вход: всё прошло'); process.exit(bad ? 1 : 0);
