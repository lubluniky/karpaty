// Глава 1 до отхода поезда вдвоём: первый на MacBook с настоящими клавишами и захватом мыши, второй на айпаде пальцами. Оба в WebKit.
//   xvfb-run -a -s '-screen 0 1600x1000x24' node tools/qa/webkit/duo.mjs [--server lin/karpaty-film] [--sec 420] [--seed 333] [--trace 17-24: где оба стоят и куда идут, дважды в секунду]
// Куда идти, решает водитель кино (tools/film/pilot.js), но в игру он не лезет: его намерения становятся клавишами и касаниями и проходят через client/src/input.
// Сервер с тактом по зову (tools/film/host.sh), поэтому медленный WebKit без видеокарты не мешает. Рисования нет.
// Чего водитель не делает руками: взять вещь в руку и сделать доски он просит у сервера прямо. Сумку с клавиатуры проверяет desk.mjs.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { webkit } from 'playwright';
import { openFrozen } from '../page.mjs';
import { ours } from '../host.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; }, FPS = 60, [from, to] = arg('trace', '0-0').split('-').map((x) => x * FPS), max = Number(arg('sec', 420)) * FPS, read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error('водитель изменился: нет «' + a + '»'); return s.replace(a, () => b); };
// Водитель кладёт намерения в want, а не подменяет собой ввод.
// С поезда теперь сходят только кнопкой: дошёл до проёма, смотрит наружу и жмёт «Зійти».
const off = `g.look = at(f, side * 4, 1, st); for (let k = 0; k < 8 && h().frame === f && h().hop < 0; k++) { if (z().game.reach.deed === 'alight') g.use = 3; else if (Math.abs(h().z - st) > 0.12) { yield* walk(side * 0.4, st, { near: 0.12, t: 1.5 }); yield* walk(side * 1.7, st, { near: 0.1, t: 0.6 }); g.go = null; g.look = at(f, side * 4, 1, st); } yield* hold(0.4); } if (h().frame === f && h().hop < 0) note('не сошёл', z().game.reach.deed, h().x, h().z); g.look = null; `;
const pilot = swap(swap(read('../../film/pilot.js'), 'if (q.input !== input) { q.input = input;', 'if (!q.karpatyHook) { q.karpatyHook = true; globalThis.want = it;'), "{ near: 0.1, t: 3 }); g.go = null; yield* until(() => h().frame === 0", "{ near: 0.1, t: 3 }); g.go = null; " + off + "yield* until(() => h().frame === 0"), film = read('../../film/page.js');
// Не рисуем, а игра раз в секунду смотрит, не пуст ли холст, и чинит пустой перезагрузкой: отвечаем, что кадр есть. Настоящий ответ проверяет desk.mjs --part sight.
const still = () => { for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'clear', 'blitFramebuffer', 'generateMipmap']) WebGL2RenderingContext.prototype[k] = () => {};  const read = WebGL2RenderingContext.prototype.getBufferSubData; WebGL2RenderingContext.prototype.getBufferSubData = function (t, o, a, ...r) { read.call(this, t, o, a, ...r); if (true && a instanceof Uint8Array) a.fill(255); }; };

/** Мышь: сдвиг под захватом. Пальцы: левый — стик, правый — взгляд, третий — кнопка. Живёт в странице. */
const hands = (touch) => {
  const R = 58, pe = (type, id, x, y, el = document.elementFromPoint(x, y) ?? document.body) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 11, clientX: x, clientY: y, bubbles: true, cancelable: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }));
  let ex = 0, ey = 0, stick = false, look = false, lx = 0, ly = 0, btn = {}; const S = [200, innerHeight - 200];
  globalThis.apply = () => {
    const w = globalThis.want; if (!w) return null; const n = 3;
    if (!touch) { const dx = Math.round(w.lookX * n / 0.0022), dy = Math.round(-w.lookY * n / 0.0022); if (dx || dy) document.body.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', movementX: dx, movementY: dy, bubbles: true }));
      // Клавиша знает только «да» и «нет»: медленный шаг получается частыми нажатиями, как у человека.
      ex += w.moveX; ey += w.moveY; const kx = Math.abs(ex) >= 0.5 ? Math.sign(ex) : 0, ky = Math.abs(ey) >= 0.5 ? Math.sign(ey) : 0; ex -= kx; ey -= ky; ex = Math.max(-1, Math.min(1, ex)); ey = Math.max(-1, Math.min(1, ey)); if (!w.moveX) ex = 0; if (!w.moveY) ey = 0;
      return { KeyD: kx > 0, KeyA: kx < 0, KeyW: ky > 0, KeyS: ky < 0, ShiftLeft: w.sprint && ky > 0, KeyE: w.use, KeyF: w.light, mouse: w.attack, lock: document.pointerLockElement === document.body };
    }
    const m = Math.hypot(w.moveX, w.moveY); if (m > 0.03) { if (!stick) { pe('pointerdown', 11, S[0], S[1]); stick = true; } const q = (w.sprint ? R * 1.3 : 7 + Math.min(1, m) * (R - 7)) / m; pe('pointermove', 11, S[0] + w.moveX * q, S[1] - w.moveY * q, document.body); } else if (stick) { pe('pointerup', 11, ...S, document.body); stick = false; }
    if (Math.abs(w.lookX) + Math.abs(w.lookY) > 1e-4) { if (!look) { lx = innerWidth * 0.72; ly = innerHeight * 0.4; pe('pointerdown', 12, lx, ly, document.getElementById('view')); look = true; } lx += w.lookX * n / 0.0052 / 1.3; ly -= w.lookY * n / 0.0052 / 0.85 / 1.3; pe('pointermove', 12, lx, ly, document.body); if (Math.abs(lx - innerWidth * 0.72) > 250 || Math.abs(ly - innerHeight * 0.4) > 250) { pe('pointerup', 12, lx, ly, document.body); look = false; } }
    for (const [a, on] of [['use', w.use], ['attack', w.attack], ['light', w.light]]) if (on !== !!btn[a]) { const el = document.querySelector(`[data-act="${a}"]`); if (!el) (globalThis.noButton ??= new Set()).add(a); else { const r = el.getBoundingClientRect(); pe(on ? 'pointerdown' : 'pointerup', 20 + a.length, r.x + r.width / 2, r.y + r.height / 2, el); } btn[a] = on; }
    return { touch: true };
  };
};
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const [port, beat] = await Promise.all([free(), free()]), t0 = Date.now(), base = `http://127.0.0.1:${port}/`; rmSync('/tmp/duo', { recursive: true, force: true }); mkdirSync('/tmp/duo');
const srv = spawn(arg('server', 'lin/karpaty-film'), ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', '/tmp/duo/save.json', '-new', '-quiet', '-seed', arg('seed', '333')], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, FILM_TICK: String(beat) } });
await ours(srv, port);
const open = async (hero) => {
  const touch = hero === 1, size = touch ? '1194x834' : '1440x900', [width, height] = size.split('x').map(Number), b = await webkit.launch({ headless: touch });
  const c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch }); await c.addInitScript(still); await c.addInitScript({ content: `(${film})(${JSON.stringify({ mode: 'record', frames: 60, rate: 48000, fps: FPS })});\n(${pilot})(${JSON.stringify({ hero, fps: FPS, story: hero })});` }); await c.addInitScript(hands, touch);
  // Без видеокарты две загрузки сразу идут дольше полутора минут, которые даёт page.mjs.
  const fresh = c.newPage.bind(c); c.newPage = async () => { const p = await fresh(), wait = p.waitForFunction.bind(p); p.waitForFunction = (f, a, o) => wait(f, a, { ...o, timeout: 300000 }); return p; };
  b.karpaty = { [`${size}@1${touch}`]: c }; const p = await openFrozen(b, base, { page: `index.html?auto=1&hero=${hero}&name=${touch ? 'Друга' : 'Перший'}&q=low` }, { size, dpr: 1, touch }); await p.evaluate(() => { globalThis.karpatyFilm.blind(true); document.getElementById('view').style.visibility = 'hidden'; return globalThis.karpatyFilm.idle(); }); return p;
};
let bad = 0, ps = []; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'хорошо' : 'ПЛОХО ', n, x); };
try {
  ps = await Promise.all([open(0), open(1)]); const [mac, pad] = ps; console.log('оба в игре за', Math.round((Date.now() - t0) / 1000), 'с');
  // Пока грузилась вторая страница, первая стояла и сервер её отпустил: даём обоим вернуться, пока время сервера ещё обычное.
  const state = () => Promise.all(ps.map((p) => p.evaluate(async () => { const f = globalThis.karpatyFilm, q = f.pilot; f.pilot = null; await f.ticks(3); f.pilot = q; await new Promise((r) => setTimeout(r, 40)); const z = globalThis.karpaty, s = z.net.state; return s.link === 'open' && z.game.placed && !z.ui.busy && s.mates.filter((m) => m.online).length === 2; })));
  let both = false; for (let i = 0; i < 400 && !both; i++) both = (await state()).every(Boolean); ok('оба на связи', both, `${Math.round((Date.now() - t0) / 1000)} с`); if (!both) throw new Error(JSON.stringify(await Promise.all(ps.map((p) => p.evaluate(() => { const z = globalThis.karpaty, s = z.net.state; return [s.link, s.reason, z.game.placed, z.ui.busy, s.mates]; })))));
  // Без видеокарты страницы молчат дольше, чем ждёт сервер, и он рвёт связь ещё при загрузке. Это печатаем отдельно, в итог идут жалобы за саму игру.
  for (const [i, p] of ps.entries()) if (p.errors.length) { console.log(`при загрузке, ${i ? 'айпад' : 'MacBook'}:`, [...new Set(p.errors)].join(' | ').slice(0, 400)); p.errors.length = 0; }
  await mac.mouse.click(720, 450); await mac.waitForTimeout(500); ok('мышь захвачена', await mac.evaluate(() => document.pointerLockElement === document.body));
  const down = new Set(); let relock = 0, n = 0, gone = null; const used = {};
  const press = async (w) => { if (!w) return; if (!w.lock) { relock++; console.log('   захвата нет,', (n / FPS).toFixed(1), 'с игры', JSON.stringify(await mac.evaluate(() => { const z = globalThis.karpaty, q = z.game.q; return { link: z.net.state.link, placed: z.game.placed, busy: q.ui?.busy, on: q.input.enabled, page: document.querySelector('.win')?.dataset.page }; }))); if (await mac.evaluate(() => { const q = document.querySelector('.win'); return q && !q.hidden; })) await mac.click('.pause nav .main').catch(() => {}); else await mac.mouse.click(720, 450); return; }
    for (const k in w) { if (k === 'lock' || !!w[k] === down.has(k)) continue; if (w[k]) { down.add(k); used[k] = (used[k] ?? 0) + 1; } else down.delete(k); await (k === 'mouse' ? (w[k] ? mac.mouse.down() : mac.mouse.up()) : (w[k] ? mac.keyboard.down(k) : mac.keyboard.up(k))); } };
  const T = [0, 0, 0]; let at = Date.now(); const lap = (i) => { const q = Date.now(); T[i] += q - at; at = q; };
  for (; n < max && !gone; n += 3) { at = Date.now();
    const heard = await Promise.all(ps.map((p) => p.evaluate(async () => { await globalThis.karpatyFilm.ticks(3); return globalThis.karpatyFilm.heard; }))); lap(0);
    let beaten = false; for (let k = 0; k < 5 && !beaten; k++) beaten = (await fetch(`http://127.0.0.1:${beat}/tick`)).ok; if (!beaten) throw new Error('сервер не сделал такт, кадр ' + n); lap(1);
    const [w] = await Promise.all(ps.map((p, i) => p.evaluate(async (was) => { const f = globalThis.karpatyFilm; for (let k = 0; k < 400 && f.heard === was; k++) await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); return globalThis.apply(); }, heard[i]))); await press(w); lap(2);
    if (n % 60 === 0) gone = await mac.evaluate(() => (globalThis.karpaty.net.state.train.v > 0.3 ? { v: globalThis.karpaty.net.state.train.v, s: globalThis.karpaty.net.state.train.s } : null));
    if (n >= from && n < to && n % 30 === 0) console.log('   след', (n / FPS).toFixed(1), ...(await Promise.all(ps.map((p) => p.evaluate(() => { const g = globalThis.karpaty.game, h = g.hero, i = g.q.input.intents; return `${h.frame} ${h.x.toFixed(2)},${h.z.toFixed(2)} hop ${(h.hop ?? 0).toFixed(1)} идёт ${i.moveX.toFixed(1)},${i.moveY.toFixed(1)} взгляд ${h.yaw.toFixed(2)} |`; })))));
    if (n % 600 === 0) console.log(n / FPS, 'с игры,', Math.round((Date.now() - t0) / 1000), 'с жизни, мс на такт (кадры, сервер, руки)', T.map((x) => Math.round(x / (n / 3 + 1))).join(' '), JSON.stringify(await mac.evaluate(() => globalThis.karpatyFilm.look())).slice(0, 330));
  }
  for (const [i, p] of ps.entries()) console.log(`— ${i ? 'айпад' : 'MacBook'}:`, (await p.evaluate(() => (globalThis.karpatyFilm.tape.notes ?? []).map((x) => `${(x[0] / 60).toFixed(0)} ${x.slice(1).map((y) => (typeof y === 'number' ? Math.round(y * 10) / 10 : y)).join(' ')}`))).join(' | ').slice(0, 3000));
  const kinds = await Promise.all(ps.map((p) => p.evaluate(() => [globalThis.karpaty.game.q.input.kind, [...(globalThis.noButton ?? [])]])));
  ok('поезд тронулся', gone, gone ?? ''); ok('первый играл клавишами, второй пальцами', kinds[0][0] === 'keys' && kinds[1][0] === 'touch', JSON.stringify(kinds)); ok('захват мыши не терялся', !relock, relock); console.log('нажато:', JSON.stringify(used));
  for (const [i, p] of ps.entries()) ok(`${i ? 'айпад' : 'MacBook'}: страница не ругалась`, !p.errors.length, [...new Set(p.errors)].slice(0, 4).join(' | ')); console.log(`${(n / FPS).toFixed(0)} с игры за ${Math.round((Date.now() - t0) / 1000)} с`);
} catch (e) { ok('сценарий', false, String(e.stack ?? e).slice(0, 500)); } finally { for (const p of ps) await p.context().browser()?.close().catch(() => {}); srv.kill('SIGTERM'); }
process.exit(bad ? 1 : 0);
