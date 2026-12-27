// Вход вдвоём живыми часами и настоящими касаниями: билет, имя, «Грати», яркость. Второй торопится и жмёт, пока модели ещё грузятся.
// Так нашли поломку, когда вместо вагона насыпь и висящие рукава, а взгляд и стик мертвы: сервер назвал место раньше, чем игра начала слушать.
//   tools/qa/gpu.sh enter --run 'node tools/qa/enter.mjs'            все случаи из CASES, больше двадцати входов
// --heal 45 сколько секунд ждать, что игра починит себя сама после поломки;
// --only оба,дважды  выбрать случаи; --size 1194x834 --dpr 1 --q low; --shot — снимок каждого, а не только сломанного.
// Код 1: кто-то без места, не в вагоне, камера не на герое, взгляд не слушается, показали лес вместо загрузки, страховка не помогла или в консоли ошибка.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';

/** имя: first/second — сколько мс игрок медлит с билетом; twice — жмёт дважды; hide — страница свёрнута, пока грузится; hold — модели приходят через столько мс; after — что случилось потом. */
const CASES = {
  'оба спешат': { n: 4, first: 0, second: 0, together: true }, 'второй спешит': { n: 3, second: 0 }, 'через 0,3 с': { second: 300 }, 'через 1,5 с': { second: 1500 }, 'через 4 с': { second: 4000 }, 'никто не спешит': { second: 'ready' },
  'дважды': { n: 2, second: 0, twice: true }, 'свёрнута': { n: 2, second: 0, hide: true }, 'медленно 30 с': { second: 0, hold: 30000 }, 'обновил страницу': { n: 2, second: 0, after: ['reload'] },
'поломки': { second: 0, after: ['placed', 'nan', 'throw', 'lose', 'gone'] }, 'вечно падает': { second: 0, after: ['always'] },
};
const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, has = (n) => args.includes(`--${n}`), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = flag('only')?.split(','), [width, height] = flag('size', '1194x834').split('x').map(Number), dpr = Number(flag('dpr', '1')), out = flag('out', 'out/enter'), /** сколько секунд ждём, что игра починит себя сама */ heal = Number(flag('heal', '45'));
const list = Object.entries(CASES).filter(([k]) => !only || only.some((o) => k.startsWith(o))).flatMap(([k, c]) => Array.from({ length: c.n ?? 1 }, () => [k, c]));
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'enter-')), exe = join(tmp, 'host'), built = spawnSync('go', ['build', '-p', '4', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' });
if (built.status !== 0) { console.error('хост не собрался', built.error ?? built.stderr); process.exit(1); }
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });

/** Живёт в странице до её кода: пишет судьбу сокетов и считает кадры, где загрузка уже снята, а героя на месте нет. */
function spy() {
  const S = (globalThis.spy = { socks: [], bare: 0, hide: null }), Real = globalThis.WebSocket, t = () => (performance.now() / 1000).toFixed(1);
  globalThis.WebSocket = class extends Real { constructor(...a) { super(...a); const o = `${t()} с открыт`, i = S.socks.push(o) - 1; this.addEventListener('close', (e) => { S.socks[i] = `${o}, ${t()} с закрыт ${e.code} ${e.reason}`; }); } };
  let hidden = false; Object.defineProperty(document, 'hidden', { get: () => hidden }); Object.defineProperty(document, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible') });
  S.hide = (on) => { hidden = on; document.dispatchEvent(new Event('visibilitychange')); }; 
  const each = () => { requestAnimationFrame(each); const z = globalThis.karpaty, l = document.querySelector('.load'), s = document.querySelector('.start'); if (z && l?.hidden && s?.hidden && !hidden && !z.game.placed) S.bare++; }; requestAnimationFrame(each);
}
const look = (p) => p.evaluate(() => { const z = globalThis.karpaty; if (!z) return null; const h = z.game.hero, c = z.engine.camera, e = z.net.state.entities.get(z.net.state.me); return { placed: z.game.placed, frame: h.frame, yaw: h.yaw, off: Math.hypot(c.position.x - h.at.x, c.position.y - h.at.y - 1.5, c.position.z - h.at.z), solid: c.matrixWorld.elements.every(Number.isFinite), cam: c.position.toArray().map((v) => +v.toFixed(1)), server: e ? e.frame : -1, link: z.net.state.link, lost: z.engine.lost, sane: !z.game.astray, load: !document.querySelector('.load')?.hidden, calls: z.engine.stats.calls }; }).catch(() => null);
async function drag(p) {
  const c = await p.context().newCDPSession(p), t = (type, x) => c.send('Input.dispatchTouchEvent', { type, touchPoints: x === null ? [] : [{ id: 1, x, y: height * 0.35 }] }), x0 = width * 0.6;
  await t('touchStart', x0); for (let k = 1; k <= 10; k++) { await t('touchMove', x0 + k * 12); await sleep(20); } await t('touchEnd', null); await sleep(200); await c.detach();
}
const middle = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
async function enter(p, i, wait, twice) {
  await p.waitForSelector('.tk-name'); if (wait === 'ready') await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 }); else await sleep(wait);
  if (i) await p.locator('.tk-jackets label').nth(1).tap(); await p.locator('.tk-name').tap(); await p.keyboard.type(i ? 'Макс' : 'Оля');
  const tap = async (l) => { const [x, y] = await middle(l); await p.touchscreen.tap(x, y); if (twice) { await sleep(90); await p.touchscreen.tap(x, y); } };
  await tap(p.locator('form button.go')); const early = await p.evaluate(() => !globalThis.karpaty);
  const b = p.locator('.brightbar button.go'); await b.waitFor({ timeout: 3000 }).catch(() => {}); if (await b.count()) await tap(b);
  return early;
}
/** Что не так у этого игрока, пусто — всё хорошо. */
async function sick(p) {
  const a = await look(p); if (!a) return 'игра не поднялась'; await drag(p); const b = await look(p); if (!b) return 'страница ушла'; const bad = [];
  if (!b.placed) bad.push('нет места'); if (b.frame !== 2) bad.push(`frame ${b.frame}, у сервера ${b.server}`); if (b.sane === false) bad.push('герой не число'); if (!b.solid) bad.push('камера не число'); else if (!(b.off < 1.2)) bad.push(`камера в ${b.off.toFixed(1)} м от героя, ${b.cam}`); if (!(Math.abs(b.yaw - a.yaw) > 0.05)) bad.push('взгляд не слушается'); if (b.lost) bad.push('нет видеокарты'); if (b.load) bad.push('висит загрузка'); if (b.link !== 'open') bad.push(b.link); if (b.calls < 20) bad.push(`в кадре ${b.calls} вызовов`);
  return bad.join(', ');
}
/** Поломки после входа. Возвращает, за сколько секунд игра стала здоровой, или null. */
async function hurt(p, how) {
  const t0 = Date.now();
  if (how === 'reload') await p.reload();
  else await p.evaluate(async (how) => {
    const z = globalThis.karpaty, g = z.game, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (how === 'lose' || how === 'gone') { const x = z.engine.renderer.getContext().getExtension('WEBGL_lose_context'); x.loseContext(); if (how === 'lose') { await wait(600); x.restoreContext(); } }
    if (how === 'placed') { g.placed = false; g.placing = null; z.net.state.place = null; z.engine.camera.position.set(0, 1.62, 0); z.engine.camera.rotation.set(0, 0, 0); g.hero.frame = 0; g.hero.x = g.hero.y = g.hero.z = 0; }
    if (how === 'nan') { g.hero.x = NaN; g.hero.yaw = NaN; }
    if (how === 'throw') { let n = 40; const f = g.beings.update; g.beings.update = function (...a) { if (n-- > 0) throw new Error('укол'); return f.apply(this, a); }; }
    if (how === 'always') g.eyes.update = () => { throw new Error('укол'); };
  }, how);
  await sleep(500); let ok = 0; while (Date.now() - t0 < heal * 1000) { const s = await look(p); if (s && s.placed && s.solid && s.sane !== false && !s.lost && !s.load && s.link === 'open' && s.off < 1.2 && s.frame === 2) { if (++ok >= 4) return (Date.now() - t0) / 1000; } else ok = 0; await sleep(250); }
  return null;
}

let code = 0, good = 0, hurried = 0, entered = 0;
for (const [n, [name, c]] of list.entries()) {
  const t0 = Date.now(), port = await free(), host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', join(tmp, `s${n}.json`), '-quiet', '-new'], { stdio: 'ignore' }), url = `http://127.0.0.1:${port}/?q=${flag('q', 'low')}&dpr=${dpr}`, who = (i) => (i ? 'второй' : 'первый');
  for (let k = 0; k < 100; k++) { if (await fetch(url).then((r) => r.ok, () => false)) break; await sleep(100); }
  const b = await launch(), errors = [[], []], notes = [], bad = []; let early = false, extra = '';
  try {
    const two = await Promise.all([0, 1].map(async (i) => {
      const x = await b.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: true, isMobile: true }), p = await x.newPage(); await p.addInitScript(spy);
      p.on('console', (m) => { const t = m.text(); if (/^картинка сломалась/.test(t)) notes.push(`${who(i)}: ${t}`); else if (/^сеть:/.test(t) || (m.type() === 'error' && !/^Failed to load resource/.test(t) && !/укол/.test(t))) errors[i].push(t); }); p.on('pageerror', (e) => errors[i].push(e.message));
      if (c.hold && i) { const until = Date.now() + c.hold; await x.route('**/assets/models/**', async (r) => { await sleep(until - Date.now()); await r.continue().catch(() => {}); }); } return p;
    }));
    const go = async (i, wait) => { const p = two[i]; await p.goto(url); const e = await enter(p, i, wait, c.twice && i === 1); if (c.hide && i) { await p.evaluate(() => globalThis.spy.hide(true)); await sleep(6000); await p.evaluate(() => globalThis.spy.hide(false)); } await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 }); return e; };
    if (c.together) early = (await Promise.all([go(0, c.first), go(1, c.second)])).some(Boolean); else { await go(0, 0); early = await go(1, c.second); }
    if (early) hurried++; entered++; await sleep(1500);
    const check = async (tag) => { for (const [i, p] of two.entries()) { const s = await sick(p); if (s) bad.push(`${tag}${who(i)}: ${s}`); if (has('shot') || s || tag) await p.screenshot({ path: `${out}/${String(n + 1).padStart(2, '0')}${tag ? `-${tag.replace(/после |: /g, '')}` : ''}-${i}.jpg`, quality: 85 }); } };
    await check(''); for (const [i, p] of two.entries()) { const s = await p.evaluate(() => globalThis.spy); if (s.bare > 3) bad.push(`${who(i)}: ${s.bare} кадров леса вместо загрузки`); if (s.socks.length > 1) notes.push(`заметка, ${who(i)} перезаходил сам: ${s.socks.join('; ')}`); }
    for (const how of c.after ?? []) {
      const said = notes.length, sec = await hurt(two[1], how); extra += `, ${how} ${sec === null ? 'НЕ ПОЧИНИЛОСЬ' : `${sec.toFixed(1)} с`}`; if (sec === null) bad.push(`${how}: само не починилось за ${heal} с`);
      if (['placed', 'nan', 'throw', 'always', 'gone'].includes(how) && !notes.slice(said).some((t) => /сломалась/.test(t))) bad.push(`${how}: причины в консоли нет`);
      if (sec === null) { await two[1].reload(); await two[1].waitForFunction(() => globalThis.karpaty?.game.placed, null, { timeout: 60000 }); } else { await sleep(1000); await check(`после ${how}: `); await sleep(8000); /* лечит не чаще раза в десять секунд */ }
    }
    for (const [i, e] of errors.entries()) for (const t of new Set(e)) bad.push(`${who(i)}, консоль: ${t.slice(0, 300)}`);
  } catch (e) { bad.push(String(e.stack ?? e).slice(0, 300)); } finally { await b.close(); const over = new Promise((r) => host.once('exit', r)); host.kill('SIGTERM'); await Promise.race([over, sleep(3000)]); }
  if (bad.length) code = 1; else good++; console.log(`${bad.length ? 'НЕТ' : 'да '} ${n + 1}. ${name}${early ? ', нажали до конца загрузки' : ''}${extra}, ${((Date.now() - t0) / 1000).toFixed(0)} с${notes.map((t) => `\n    ${t}`).join('')}${bad.map((t) => `\n    ! ${t}`).join('')}`);
}
rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); console.log(`${good} из ${list.length} входов целы, вошли до конца загрузки ${hurried}`); process.exit(code || good !== list.length ? 1 : 0);
