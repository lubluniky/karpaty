// Мышь после паузы: Esc отпускает курсор, пауза закрыта, щелчок, ещё щелчок. Со второго щелчка удар обязан уходить на сервер.
//   xvfb-run -a node tools/qa/lock.mjs --server ./karpaty-host [--engine chromium|webkit]
// Нужно окно: без него захват мыши ненастоящий. В окне под xvfb рисует процессор, кадр раз в несколько секунд, поэтому рисование отключено, как в webkit/desk.mjs: картинку здесь не смотрим. Мышь и клавиши тоже настоящие, а не события из скрипта. Удары считаем по просьбам, ушедшим на сервер.
// Четыре порядка: пауза закрыта кнопкой или вторым Esc; щёлкаем сразу или через две секунды. И ещё два «как в Chrome»: там Esc забирает себе браузер, страница видит только потерю захвата, а новый захват 1,25 с не дают. Здесь это изображено: захват снят из страницы, просьбы раньше срока отклонены. Код 1: второй щелчок не ударил ни сразу, ни с повтором.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as pw from 'playwright';
import { ours } from './host.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, engine = arg('engine', 'chromium'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), bad = [];
const port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const srv = spawn(arg('server', './karpaty-host'), ['-quiet', '-dir', '.', '-addr', `127.0.0.1:${port}`, '-new', '-save', join(mkdtempSync(join(tmpdir(), 'lock-')), 'save.json'), '-seed', '333'], { stdio: 'ignore' }); await ours(srv, port);
const b = await pw[engine].launch({ headless: false, ...(engine === 'chromium' ? { channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] } : {}) }), p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
p.on('pageerror', (e) => bad.push(e.message)); await p.addInitScript(() => {
  globalThis.noDraw = true; for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'clear', 'blitFramebuffer', 'generateMipmap']) { const f = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function (...a) { if (!globalThis.noDraw) return f.apply(this, a); }; }
  globalThis.sight = []; const read = WebGL2RenderingContext.prototype.getBufferSubData; WebGL2RenderingContext.prototype.getBufferSubData = function (t, o, a, ...r) { read.call(this, t, o, a, ...r); if (a instanceof Uint8Array) { if (globalThis.noDraw) a.fill(255); else globalThis.sight.push(a.some((v, i) => i % 4 === 3 && v > 0)); } };
});
await p.addInitScript(() => { try { localStorage.setItem('kin.lit', '1'); } catch { /* нет хранилища */ } globalThis.lockErr = 0; document.addEventListener('pointerlockerror', () => globalThis.lockErr++); });
await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=0&name=Перший&q=low&dpr=0.5`, { timeout: 120000 }); await p.waitForFunction(() => globalThis.karpaty?.game?.placed && globalThis.karpaty.net.state.link === 'open', null, { timeout: 120000 });
await p.evaluate(() => { const ask = Element.prototype.requestPointerLock; globalThis.freed = -1e9; globalThis.no = 0; Element.prototype.requestPointerLock = function (...q) { if (performance.now() - globalThis.freed < 1250) { globalThis.no++; return Promise.reject(new DOMException('рано', 'SecurityError')); } return ask.apply(this, q); }; });
await p.evaluate(() => { const n = globalThis.karpaty.net, send = n.act.bind(n); globalThis.hits = 0; n.act = (a) => { if (a.do === 0) globalThis.hits++; return send(a); }; });
const me = () => p.evaluate(() => { const w = document.querySelector('.win'); return { lock: !!document.pointerLockElement, page: w && !w.hidden ? w.dataset.page ?? null : null, hits: globalThis.hits, err: globalThis.lockErr + globalThis.no }; });
const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { const m = await me(); if (f(m)) return m; await sleep(30); } return null; };
// Щелчок и ответ на него: захват и сколько ударов ушло за 0,7 с (взмах длится 0,62).
const click = async () => { await p.waitForFunction(() => !(globalThis.karpaty.game.reach.rest > 0), null, { timeout: 5000, polling: 30 }); /* щелчок посреди взмаха игра пропускает нарочно */ const a = await me(); await p.mouse.down(); await sleep(60); await p.mouse.up(); await sleep(700); const z = await me(); return { hit: z.hits - a.hits, lock: z.lock, page: z.page, err: z.err - a.err }; };
await p.mouse.move(640, 300); await sleep(1500);
const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(), f = () => { n++; if (performance.now() - t > 1000) r(n); else requestAnimationFrame(f); }; f(); })); console.log(`кадров в секунду ${fps}`); if (fps < 20) bad.push(`кадров в секунду ${fps}: щелчок может ждать кадра, проверка не считается`);
let m = null; for (let i = 0; i < 4 && !(m?.lock && m.hit); i++) { m = await click(); console.log(`вход, щелчок ${i + 1}:`, JSON.stringify(m)); if (m.page) { await p.keyboard.press('Escape'); await sleep(500); } } if (!m.lock || !m.hit) bad.push('до паузы удара нет: дальше проверять нечего');
if (!bad.length) for (const [how, wait, chrome] of [['кнопка', 0], ['кнопка', 2000], ['Esc', 0], ['Esc', 2000], ['кнопка', 0, true], ['кнопка', 2000, true]]) {
  const name = `${how}, ${wait ? 'через 2 с' : 'сразу'}${chrome ? ', как в Chrome' : ''}`; if (chrome) await p.evaluate(() => { globalThis.freed = performance.now(); document.exitPointerLock(); }); else await p.keyboard.press('Escape'); let q = await until((v) => v.page === 'pause', 2500), real = true;
  if (!q) { real = false; await p.evaluate(() => document.exitPointerLock()); q = await until((v) => v.page === 'pause', 2500); } if (!q) { bad.push(`${name}: пауза не открылась`); continue; }
  const freed = !q.lock; await sleep(350); if (how === 'кнопка') await p.click('.pause nav .main'); else await p.keyboard.press('Escape'); const shut = await until((v) => v.page !== 'pause', 2500); if (!shut) { bad.push(`${name}: пауза не закрылась`); continue; }
  await p.mouse.move(640, 300); await sleep(wait); const before = await me(), c = [await click(), await click(), await click()]; if (chrome && !wait) c.push(await click()); /* щелчки раньше 1,25 с теряет сам браузер: считаем второй после срока */ const due = c.findIndex((v) => v.lock) + 1; console.log(`${name}: Esc ${chrome ? 'изображён' : real ? 'настоящий' : 'заменён на exitPointerLock'}, курсор отпущен ${freed ? 'да' : 'НЕТ'}; до щелчков захват ${before.lock}; щелчки ${c.map((v) => `[захват ${v.lock ? 'да' : 'нет'}, ударов ${v.hit}, отказов ${v.err}${v.page ? `, открыто ${v.page}` : ''}]`).join(' ')}`);
  if (!due) bad.push(`${name}: захват не вернулся за ${c.length} щелчка`); else if (!c[Math.max(1, due)]?.hit) bad.push(`${name}: захват вернулся на щелчке ${due}, а следующий не ударил`); if (due > 1) console.log(`  первые щелчки потеряны: ${due - 1}`); if ((await me()).page) { await p.keyboard.press('Escape'); await sleep(500); }
}
await b.close(); srv.kill('SIGTERM'); if (bad.length) { console.log(`Беды: ${bad.length}\n${bad.join('\n')}`); process.exit(1); } console.log('мышь возвращается'); process.exit(0);
