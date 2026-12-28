// Второй экран — MacBook: WebKit, 1440×900, плотность 2, мышь и клавиатура, настоящий сервер игры.
//   node tools/qa/webkit/desk.mjs [--server lin/karpaty] [--out out/desk] [--engine webkit|chromium] [--shots] [--part mouse|keys|sight]
// Запускать под xvfb-run: захват мыши WebKit даёт только странице с окном. Нужны dist/ и сервер под эту машину. Живой Safari это не заменяет: чего не доказывает, написано в docs/qa/safari.md.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import * as pw from 'playwright';
import { ours } from '../host.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; }, has = (n) => process.argv.includes('--' + n);
const out = arg('out', 'out/desk'), engine = arg('engine', 'webkit'), port = Number(arg('port', 7871)), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
let bad = 0; const t0 = Date.now(), ok = (n, v, x = '') => { if (!v) bad++; console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}с  ${v ? 'хорошо' : 'ПЛОХО '}  ${n}${x === '' ? '' : '  ' + (typeof x === 'string' ? x : JSON.stringify(x))}`); return !!v; };
const dir = `/tmp/desk-${port}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
const srv = spawn(arg('server', 'lin/karpaty'), ['-quiet', '-dir', '.', '-addr', `127.0.0.1:${port}`, '-new', '-save', dir + '/save.json', '-seed', '333'], { stdio: ['ignore', 'ignore', 'inherit'] });
const base = `http://127.0.0.1:${port}/`; await ours(srv, port);

/** Ставится до игры: пишет, что браузер на самом деле прислал. */
const spy = () => {
  globalThis.noDraw = true; for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'clear', 'blitFramebuffer', 'generateMipmap']) { const f = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function (...a) { if (!globalThis.noDraw) return f.apply(this, a); }; }
  // Без рисования игра приняла бы холст за сломанный и обновила страницу: отвечаем, что кадр есть. С рисованием ответ настоящий, его и смотрит --part sight.
  globalThis.sight = []; const read = WebGL2RenderingContext.prototype.getBufferSubData; WebGL2RenderingContext.prototype.getBufferSubData = function (t, o, a, ...r) { read.call(this, t, o, a, ...r); if (a instanceof Uint8Array) { if (globalThis.noDraw) a.fill(255); else globalThis.sight.push(a.some((v, i) => i % 4 === 3 && v > 0)); } };
  const s = globalThis.spy = { keys: [], moves: 0, dx: 0, lock: [], lockErr: 0, audio: [], unload: 0, scroll: 0 };
  addEventListener('keydown', (e) => setTimeout(() => s.keys.push([e.code, e.key, e.defaultPrevented, e.isTrusted])), true);
  addEventListener('pointermove', (e) => { if (document.pointerLockElement) { s.moves++; s.dx += e.movementX; } }, true);
  document.addEventListener('pointerlockchange', () => s.lock.push(!!document.pointerLockElement)); document.addEventListener('pointerlockerror', () => s.lockErr++);
  addEventListener('beforeunload', () => s.unload++); addEventListener('scroll', () => s.scroll++, true);
  s.ws = []; const W = globalThis.WebSocket; globalThis.WebSocket = class extends W { constructor(...a) { super(...a); s.ws.push(this); if (s.cut) this.close(); } };
  const A = globalThis.AudioContext; if (A) globalThis.AudioContext = class extends A { constructor(...a) { super(...a); s.audio.push(this); s.audioAt = performance.now(); } };
};
const b = await pw[engine].launch(engine === 'chromium' ? { channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'], headless: false } : { headless: false });
const c = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'uk-UA' }); await c.addInitScript(spy);
const p = await c.newPage(), errors = []; p.setDefaultTimeout(60000);
p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|closed before the connection|\/ws. failed/.test(m.text())) errors.push(m.text().slice(0, 200)); });
/** Рисует процессор, кадр 2880×1800 стоит секунды. Проверкам картинка не нужна: рисуем только с --shots и только для снимка. */
const draw = (on) => p.evaluate((v) => { globalThis.noDraw = !v; }, on);
const shot = async (n) => { if (!has('shots')) return; await draw(true); await p.evaluate(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)))); await p.screenshot({ path: `${out}/${n}.png`, timeout: 90000 }).catch((e) => ok(`снимок ${n}`, false, e.message.split('\n')[0])); await draw(false); };
/** Как видит игру сама игра. */
const me = () => p.evaluate(() => { const z = globalThis.karpaty, h = z?.game?.hero, i = z?.game?.q?.input, w = document.querySelector('.win'); return h && { x: h.x, z: h.z, yaw: h.yaw, pitch: h.pitch, frame: h.frame, kind: i.kind, on: i.enabled, moveX: i.intents.moveX, moveY: i.intents.moveY, sprint: i.intents.sprint, crouch: i.intents.crouch, page: w && !w.hidden ? w.dataset.page : null, lock: document.pointerLockElement === document.body, busy: z.ui.busy, link: z.net.state.link, placed: z.game.placed }; });
const until = async (f, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await sleep(60); } };
/** Подождать n кадров игры: на процессоре кадр долгий, в миллисекундах мерить нельзя. */
const frames = (n = 3) => p.evaluate((k) => new Promise((r) => { const go = () => (k-- > 0 ? requestAnimationFrame(go) : r()); go(); }), n);
/** Все намерения, которые игра успела увидеть, пока держали клавишу. */
const watch = () => p.evaluate(() => { const i = globalThis.karpaty.game.q.input, w = (globalThis.seen = {}); if (!i.karpatyUpdate) { i.karpatyUpdate = i.update; i.update = (dt) => { i.karpatyUpdate(dt); for (const k in i.intents) { const v = i.intents[k]; if (v && (typeof v === 'boolean' || Math.abs(v) > 1e-4)) globalThis.seen[k] = typeof v === 'number' ? Math.round(v * 1000) / 1000 : v; } }; } });
const seen = () => p.evaluate(() => globalThis.seen), hold = async (k, n = 3) => { await watch(); await p.keyboard.down(k); await frames(n); const r = await seen(); await p.keyboard.up(k); await frames(2); return r; };

try {
  const PART = arg('part', ''), mouse = !PART || PART === 'mouse', keys = !PART || PART === 'keys', lock = async (v, ms = 5000) => until(async () => (await me()).lock === v, ms); let m, n;
  if (mouse) {
  console.log('— 1. вход');
  await p.goto(`${base}?q=${arg('q', 'low')}&dpr=${arg('dpr', '0.5')}&who=3`, { waitUntil: 'commit' }); await p.waitForSelector('.start .go');
  await shot('1-start');
  await sleep(500); ok('пока никто ничего не трогал, звука нет', await p.evaluate(() => globalThis.spy.audio.length === 0)); // тему меню включает первое касание
  await p.click('.tk-punch input'); await p.keyboard.type('Тарас'); await p.click('.tk-jackets label:nth-of-type(2)');
  ok('имя и место 14', await p.evaluate(() => document.querySelector('.tk-punch input').value === 'ТАРАС' && document.querySelector('input[name=jacket][value="1"]').checked)); await shot('1-ticket');
  await p.keyboard.press('Enter').catch(() => {}); if (!(await until(() => p.$('.brightbar'), 4000))) await p.click('.start .go'); ok('после билета спросили яркость', await until(() => p.$('.brightbar'), 8000)); await shot('1-bright');
  await p.click('.brightbar .go'); const enter = Date.now();
  ok('звук включился от нажатия', await until(() => p.evaluate(() => globalThis.spy.audio.some((a) => a.state === 'running')), 20000), await p.evaluate(() => globalThis.spy.audio.map((a) => a.state)));
  await until(async () => (await p.evaluate(() => !document.querySelector('.load').hidden)), 1500); await shot('1-load');
  ok('герой на месте', await until(async () => { const m = await me(); return m?.placed && !m.busy && m.link === 'open'; }, 120000), `${((Date.now() - enter) / 1000).toFixed(1)} с после нажатия`); ok('клавиатура узнана сразу, без касаний', (await p.evaluate(() => document.documentElement.dataset.input)) === 'keys'); await frames(4); await shot('1-game');

  console.log('— 2. мышь');
  m = await me();
  await p.mouse.move(720, 450); await watch(); await p.mouse.click(720, 450); ok('щелчок захватил мышь', await lock(true), await p.evaluate(() => ({ err: globalThis.spy.lockErr, lock: globalThis.spy.lock })));
  await frames(2); ok('захват сам по себе не удар', !(await seen()).attack);
  m = await me(); for (let i = 1; i <= 8; i++) await p.mouse.move(720 + i * 20, 450); await frames(3); n = await me(); ok('мышь поворачивает взгляд', Math.abs(n.yaw - m.yaw) > 0.05, { yaw: +(n.yaw - m.yaw).toFixed(3), события: await p.evaluate(() => [globalThis.spy.moves, globalThis.spy.dx]) });
  await watch(); await p.mouse.down(); await frames(2); await p.mouse.up(); ok('левая кнопка бьёт', (await seen()).attack);
  await watch(); await p.mouse.down({ button: 'right' }); await frames(2); await p.mouse.up({ button: 'right' }); ok('правая кнопка — «сделать»', (await seen()).use);
  await p.keyboard.press('Escape'); await until(async () => (await me()).page === 'pause', 4000); m = await me(); ok('Esc отпустил мышь и открыл паузу', !m.lock && m.page === 'pause', m); await frames(3); m = await me(); ok('пауза не закрылась сама тем же Esc', m.page === 'pause'); await shot('2-pause');
  await sleep(400); await p.click('.pause nav .main'); ok('«Продолжить» вернуло захват', await lock(true), await me());
  await p.keyboard.press('Escape'); await until(async () => (await me()).page === 'pause', 4000); await sleep(500); await p.keyboard.press('Escape'); await until(async () => !(await me()).page, 4000); m = await me(); ok('второй Esc закрыл паузу', !m.page, m);
  if (!m.lock) { await p.mouse.click(720, 450); ok('после Esc щелчок вернул захват', await lock(true)); }
  await p.keyboard.press('Tab'); ok('Tab открыл сумку и отпустил мышь', await until(async () => { const q = await me(); return q.page === 'bag' && !q.lock; }, 5000), await me()); await frames(2); await shot('2-bag');
  await sleep(350); await p.keyboard.press('Tab'); ok('Tab закрыл сумку и вернул захват', await until(async () => { const q = await me(); return !q.page && q.lock; }, 5000), await me()); if (!(await me()).lock) { await p.mouse.click(720, 450); await lock(true); }
  await p.keyboard.down('KeyW'); await p.keyboard.down('ShiftLeft'); await frames(3); ok('идёт и бежит', (await me()).moveY === 1 && (await me()).sprint);
  await p.evaluate(() => dispatchEvent(new Event('blur'))); await frames(2); m = await me(); ok('окно потеряло фокус: клавиши не залипли', m.moveY === 0 && !m.sprint, m); await p.keyboard.up('ShiftLeft'); await p.keyboard.up('KeyW');
  await p.keyboard.down('KeyW'); await frames(2); await p.keyboard.down('Meta'); await frames(1); await p.keyboard.up('Meta'); await frames(2); ok('Cmd при зажатой W: W не залипла', (await me()).moveY === 0); await p.keyboard.up('KeyW');
  const other = await c.newPage(); await other.goto('about:blank'); await other.bringToFront(); await sleep(500); await p.bringToFront(); await other.close(); await frames(3); m = await me(); if (m.page) { await p.click('.pause nav .main').catch(() => {}); } ok('ушёл в другое окно и вернулся: щелчок возвращает захват', await (async () => { if (!(await me()).lock) await p.mouse.click(720, 450); return lock(true); })(), await me());

  // Связь моргнула: ввод на это время выключен, и мышь отпускается. Важно, что будет, когда связь вернётся.
  m = await me(); if (!m.lock) { await p.mouse.click(720, 450); await lock(true); }
  await p.evaluate(() => { globalThis.spy.cut = true; for (const w of globalThis.spy.ws) w.close(); }); ok('связь оборвана', await until(async () => (await me()).link !== 'open', 5000)); await sleep(1500);
  await p.evaluate(() => { globalThis.spy.cut = false; }); ok('связь вернулась', await until(async () => { const q = await me(); return q.link === 'open' && !q.busy; }, 30000), await me()); await frames(4); m = await me();
  ok('после обрыва мышь снова в игре без щелчка', m.lock && !m.page, m); if (m.page) { await sleep(400); await p.click('.pause nav .main').catch(() => {}); } if (!(await me()).lock) await p.mouse.click(720, 450); ok('после обрыва щелчок возвращает мышь', await lock(true));
  }
  if (keys) {
  if (!mouse) { await p.goto(`${base}?q=low&dpr=0.5&auto=1&name=Тарас&hero=0`, { waitUntil: 'commit' }); await until(async () => { const q = await me(); return q?.placed && !q.busy && q.link === 'open'; }, 120000); await p.mouse.click(720, 450); await lock(true); }
  console.log('— 3. клавиши');
  const want = [['KeyW', 'moveY', 1], ['KeyS', 'moveY', -1], ['KeyA', 'moveX', -1], ['KeyD', 'moveX', 1], ['ArrowUp', 'moveY', 1], ['ArrowLeft', 'moveX', -1], ['KeyE', 'use', true], ['KeyF', 'light', true], ['Space', 'dodge', true], ['ControlLeft', 'crouch', true]];
  for (const [k, i, v] of want) { const r = await hold(k, 2); ok(`${k} → ${i}`, r[i] === v, r[i] === v ? '' : r); }
  await p.keyboard.press('KeyC'); await frames(2); const sit = (await me()).crouch; await p.keyboard.press('KeyC'); await frames(2); ok('C присел и встал', sit && !(await me()).crouch);
  // Украинская и русская раскладка: место клавиши то же, буква другая. Playwright букв не меняет, поэтому события свои.
  for (const [lang, rows] of [['укр', [['KeyW', 'ц', 'moveY'], ['KeyS', 'і', 'moveY'], ['KeyA', 'ф', 'moveX'], ['KeyD', 'в', 'moveX'], ['KeyE', 'у', 'use'], ['KeyF', 'а', 'light']]], ['рус', [['KeyW', 'ц', 'moveY'], ['KeyS', 'ы', 'moveY'], ['KeyE', 'у', 'use'], ['KeyF', 'а', 'light']]]]) {
    const r = []; for (const [code, key, i] of rows) { await watch(); await p.evaluate(([code, key]) => dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true })), [code, key]); await frames(2); if (!(await seen())[i]) r.push(key); await p.evaluate(([code, key]) => dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true })), [code, key]); await frames(1); } ok(`раскладка ${lang}: ходьба, «сделать», фонарь`, !r.length, r.length ? { молчат: r } : '');
  }
  for (const [code, key] of [['KeyI', 'ш'], ['Tab', 'Tab']]) { await p.evaluate(([code, key]) => dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true })), [code, key]); const a = await until(async () => (await me()).page === 'bag', 3000); await sleep(350); await p.evaluate(([code, key]) => dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true })), [code, key]); ok(`сумка по ${code} («${key}») открылась и закрылась`, a && (await until(async () => !(await me()).page, 3000))); }
  // Билет: E берёт его с лавки, B достаёт и убирает.
  const hand = () => p.evaluate(() => { const s = globalThis.karpaty.net.state; return s.items[s.self.held] ?? ''; }), bag = () => p.evaluate(() => JSON.stringify(globalThis.karpaty.net.state.self));
  const h0 = JSON.stringify(await hand()), b0 = await bag(); await p.keyboard.press('KeyB'); const h1 = await until(async () => { const v = JSON.stringify(await hand()); return v !== h0 && v; }, 4000); await frames(4); await shot('3-ticket'); await p.keyboard.press('KeyB'); const back = await until(async () => JSON.stringify(await hand()) === h0, 4000);
  ok('B меняет билет в руке и возвращает прежнее', !!h1 && back, { было: h0, стало: h1, сумка: b0.slice(0, 260) });
  const words = await p.evaluate(async () => { const z = []; for (const k of ['Tab']) { dispatchEvent(new KeyboardEvent('keydown', { code: k, key: k, bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 700)); z.push(document.querySelector('.win').textContent); dispatchEvent(new KeyboardEvent('keydown', { code: k, key: k, bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 500)); } return z.join(' '); });
  ok('в сумке нет слов про палец', !/оркн|осни|алец|альц/i.test(words), words.match(/\S*(оркн|осни|алец|альц).{0,30}/i)?.[0] ?? '');
  await p.evaluate(() => { globalThis.spy.keys = []; }); for (const k of ['Space', 'Backspace', 'ArrowDown', 'PageDown', 'End', 'Tab', 'Tab', 'Quote', 'Slash']) { await p.keyboard.press(k); await sleep(330); } await frames(2);
  const q = await p.evaluate(() => ({ y: scrollY, body: document.body.scrollTop, scroll: globalThis.spy.scroll, unload: globalThis.spy.unload, keys: globalThis.spy.keys.map((k) => [k[0], k[2]]), url: location.pathname, focus: document.activeElement?.tagName })); ok('пробел, Backspace, стрелки страницу не листают и не закрывают', q.y === 0 && q.body === 0 && !q.unload, q);
  const ui = await p.evaluate(() => { const vis = (s) => [...document.querySelectorAll(s)].map((e) => getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0); const d = (s) => { const e = document.querySelector(s); return e && getComputedStyle(e).display; }; return { пады: vis('.pads').some(Boolean), стик: d('.stick'), kbd: d('.tip kbd') }; }); ok('кнопок для пальцев нет, у подсказки видна клавиша', !ui.пады && ui.kbd !== 'none', ui);
  if ((await me()).lock) { await p.keyboard.press('Escape'); } else if (!(await me()).page) await p.keyboard.press('KeyP'); await until(async () => (await me()).page === 'pause', 4000); await sleep(350); await p.click('.pause nav button:nth-child(3)'); await frames(2); const help = await p.evaluate(() => [...document.querySelectorAll('.help kbd')].map((e) => e.textContent)); ok('памятка показывает клавиши', help.includes('W') && help.includes('Tab'), help.join(' ')); await shot('3-help');
  }
  if (PART === 'sight') {
    // Настоящее рисование в маленьком окне: видит ли сторож пустого холста в WebKit живую картинку. Ошибётся — страница обновится посреди игры.
    await p.setViewportSize({ width: 480, height: 300 }); await p.goto(`${base}?q=low&dpr=0.5&auto=1&name=Тарас&hero=0`, { waitUntil: 'commit' }); await until(async () => { const q = await me(); return q?.placed && !q.busy && q.link === 'open'; }, 150000);
    await p.evaluate(() => { globalThis.stays = true; }); await draw(true); const t = Date.now();
    // Процессор рисует кадр-два в секунду, а сторож ждёт ровных кадров: это ожидание снимаем, рисование и чтение остаются настоящими.
    await until(() => p.evaluate(() => { const z = globalThis.karpaty, g = (z.engine ?? z.game?.engine ?? z.game?.q?.engine)?.sight; if (g) g.calm = 1e9; else globalThis.noSight = true; return globalThis.sight.length >= 6; }), 60000); ok('сторож найден', !(await p.evaluate(() => globalThis.noSight))); const [n, blind, stays, fps] = await p.evaluate(async () => { const a = performance.now(); let k = 0; await new Promise((f) => { const go = () => (++k < 20 ? requestAnimationFrame(go) : f()); go(); }); return [globalThis.sight.length, globalThis.sight.filter((v) => !v).length, globalThis.stays, 20000 / (performance.now() - a)]; });
    ok('сторож холста видит живую картинку', n >= 6 && !blind, `проверок ${n}, пустых ${blind}, за ${((Date.now() - t) / 1000).toFixed(0)} с, ${fps.toFixed(1)} кадра в секунду`); ok('страница не обновилась сама', stays); await p.screenshot({ path: `${out}/4-sight.png` });
  }
  ok('страница не ругалась', !errors.length, [...new Set(errors)].slice(0, 5));
} catch (e) { ok('сценарий дошёл до конца', false, String(e.message ?? e).split('\n')[0]); await shot('x-fail'); if (errors.length) console.log([...new Set(errors)].slice(0, 6)); }
finally { await b.close().catch(() => {}); srv.kill('SIGTERM'); }
console.log(bad ? `бед: ${bad}` : 'бед нет', `за ${((Date.now() - t0) / 1000).toFixed(0)} с`); process.exit(bad ? 1 : 0);
