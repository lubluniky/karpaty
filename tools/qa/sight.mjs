// Картинка пропала у одного из двоих: вернулся ли мир, за сколько, обновлялась ли страница, на месте ли игрок и ходит ли второй. Два игрока, каждый в своём браузере, один хост, около двух минут.
// Случаи подряд: карту отобрали и вернули; холст пуст при живой карте (сторож client/src/engine/sight.ts); карту отобрали и не вернули; холст пуст и после пересборки.
// Сторож обязан молчать на здоровой картинке и пока экран потери сам ждёт карту. gpu.sh <папка> --run 'node tools/qa/sight.mjs' [--quiet 300: ещё столько секунд здоровой игры]
import { chromium } from 'playwright'; import { spawn, spawnSync } from 'node:child_process'; import { mkdirSync } from 'node:fs'; import { voidSpy } from './void.mjs'; import { NO_POLL } from './chrome.mjs';
const sleep = (t) => new Promise((r) => setTimeout(r, t)), out = 'out/sight', bin = `/tmp/sight-host-${process.pid}`, T0 = Date.now(), el = () => ((Date.now() - T0) / 1000).toFixed(1).padStart(6), at = process.argv.indexOf('--quiet'), quiet = at < 0 ? 10 : Number(process.argv[at + 1]); mkdirSync(out, { recursive: true });
const go = spawnSync('go', ['build', '-p', '4', '-o', bin, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (go.status) { console.log(go.stderr); process.exit(1); }
const port = 26000 + Math.floor(Math.random() * 900), host = spawn(bin, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', `/tmp/sight-${port}.json`, '-quiet', '-new', '-seed', '5'], { stdio: 'ignore' }); await sleep(1200);
let bad = 0; const said = [], opened = [0, 0], bs = [], P = [];
const ready = (p) => p.waitForFunction(() => document.documentElement.dataset.ready === '1' && globalThis.karpaty?.game.placed && document.querySelector('.load')?.hidden, null, { timeout: 120000 });
const see = (p) => p.evaluate(() => { const z = globalThis.karpaty, h = z?.game.hero, e = document.querySelector('.load.gl'); return { ok: !!z?.game.placed && !z.engine.lost && !z.engine.renderer.getContext().isContextLost() && globalThis.voids?.empty === 0 && !(e && !e.hidden && e.getClientRects().length) && !!document.querySelector('.load')?.hidden, n: globalThis.voids?.frames ?? 0, paused: z?.net.state.world.paused, at: h && [h.frame, h.x, h.z] }; }).catch(() => ({ ok: false }));
const far = (u, v) => (u && v && u[0] === v[0] ? Math.hypot(u[1] - v[1], u[2] - v[2]) : 99);
/** Второй идёт: вперёд, не пустили — назад. */
const walks = async (p) => { let most = 0; for (const k of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) { const u = (await see(p)).at; await p.keyboard.down(k); await sleep(600); await p.keyboard.up(k); most = Math.max(most, far(u, (await see(p)).at)); if (most > 0.3) break; } return most; };
/** Последний проход и заливка экрана не рисуют; once — пока карту не отберут. */
const hole = (once) => { const G = WebGL2RenderingContext.prototype; let on = true; if (once) karpaty.engine.renderer.domElement.addEventListener('webglcontextlost', () => { on = false; }, { capture: true, once: true }); for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'clear']) { const real = G[k]; G[k] = function (...a) { if (on && this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) === null) return; return real.apply(this, a); }; } };
const take = (ms) => { const x = karpaty.engine.renderer.getContext().getExtension('WEBGL_lose_context'); x.loseContext(); if (ms) setTimeout(() => x.restoreContext(), ms); };
const CASES = [['карту отобрали и вернули через 1 с', take, 1000, 0, 0], ['холст пуст при живой карте', hole, true, 1, 0], ['карту отобрали и не вернули', take, 0, 0, 1], ['холст пуст и после пересборки', hole, false, 2, 1]];
try {
  await Promise.all([[1194, 834, {}], [912, 420, { hasTouch: true, isMobile: true }]].map(async ([width, height, how], i) => {
    const b = (bs[i] = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', NO_POLL, '--ignore-gpu-blocklist'] })), p = (P[i] = await (await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, ...how })).newPage()); await p.addInitScript(voidSpy);
    p.on('console', (m) => { if (/холст пуст/.test(m.text())) { said.push(i); console.log(`${el()} игрок ${i}: ${m.text()}`); } }); p.on('framenavigated', (f) => { if (f === p.mainFrame()) opened[i]++; }); p.on('pageerror', (e) => { bad++; console.log(`${el()} игрок ${i} ОШИБКА: ${e.message.slice(0, 200)}`); });
    await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=${i}&name=${i ? 'B' : 'A'}`); await ready(p);
  }));
  const [a, b] = P; console.log(`${el()} оба в игре`); for (const end = Date.now() + quiet * 1000; Date.now() < end; ) { if (quiet > 30) await Promise.all(P.map(walks)); else await sleep(500); }
  if (said.length) bad++; console.log(`${el()} ${said.length ? 'НЕТ' : 'да '} здоровая игра ${quiet} с: сторож сработал ${said.length} раз`);
  for (const [name, f, arg, calls, loads] of CASES) {
    const was = (await see(a)).at, o = [...opened], s = said.length; let stood = 0, ok = 0, sec = null, now = null, seen = 0; const t = Date.now(); await a.evaluate(f, arg); await sleep(500); await a.screenshot({ path: `${out}/${name.replace(/ /g, '-')}.jpg`, type: 'jpeg', quality: 80, timeout: 8000 }).catch(() => {});
    // Счёт кадров датчика вырос и ни один не пуст: на экране правда мир, а не застывшая картинка.
    while (Date.now() - t < 75000) { const [u, v] = await Promise.all([see(a), see(b)]), due = said.length - s >= calls && opened[0] - o[0] >= loads; if (v.paused) stood += 0.25; if (u.ok && due && u.n !== seen) { if (!ok++) sec = (Date.now() - t) / 1000; now = u; if (ok > 5) break; } else if (!u.ok) ok = 0; seen = u.n ?? 0; await sleep(250); }
    const back = ok > 5, d = far(was, now?.at), went = await walks(b), n = said.length - s, l = [opened[0] - o[0], opened[1] - o[1]], good = back && d < 0.5 && went > 0.3 && n === calls && l[0] === loads && !l[1]; if (!good) bad++;
    console.log(`${el()} ${good ? 'да ' : 'НЕТ'} ${name}: мир ${back ? `вернулся за ${sec.toFixed(1)} с` : 'НЕ ВЕРНУЛСЯ за 75 с'}; обновлений страницы ${l[0]}, у второго ${l[1]}; игрок в ${d.toFixed(2)} м от места; мир второго стоял ~${stood.toFixed(0)} с, потом второй прошёл ${went.toFixed(1)} м; сторож сработал ${n}`);
    await a.screenshot({ path: `${out}/${name.replace(/ /g, '-')}-после.jpg`, type: 'jpeg', quality: 80, timeout: 15000 }).catch(() => {}); await sleep(3500);
  }
} catch (e) { bad++; console.log(`${el()} СБОЙ: ${e.message.slice(0, 400)}`); }
await Promise.all(bs.map((b) => b?.close().catch(() => {}))); host.kill('SIGKILL'); spawnSync('rm', ['-f', bin, `/tmp/sight-${port}.json`]); console.log(bad ? `НЕ ТАК: ${bad}` : 'ВСЁ ТАК'); process.exit(bad ? 1 : 0);
