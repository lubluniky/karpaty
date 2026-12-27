// Проверка интерфейса и управления в Хромиуме: node client/src/ui/check.mjs. Нужна dist/. Касания идут через CDP, как от экрана.
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';
const root = new URL('../../../', import.meta.url).pathname, dist = join(root, 'dist/'); let bad = 0;
const ok = (name, v, note = '') => { if (!v) bad++; console.log(`${v ? 'хорошо' : 'ПЛОХО '}  ${name}${note !== '' ? '  ' + JSON.stringify(note) : ''}`); };
const [uk, ru] = ['uk', 'ru'].map((l) => JSON.parse(readFileSync(join(root, `data/i18n/${l}/ui.json`), 'utf8')));
ok('ключи uk и ru совпадают', JSON.stringify(Object.keys(uk).sort()) === JSON.stringify(Object.keys(ru).sort()), Object.keys(uk).length); ok('пустых строк нет', [...Object.values(uk), ...Object.values(ru)].every((s) => s.trim()));
const vars = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join(); ok('подстановки совпадают', Object.keys(uk).every((k) => vars(uk[k]) === vars(ru[k] ?? '')));
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const srv = createServer((q, s) => { const f = join(dist, normalize(decodeURIComponent(q.url.split('?')[0]))); if (!existsSync(f) || !statSync(f).isFile()) { s.writeHead(404).end(); return; } s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' }); createReadStream(f).pipe(s); }).listen(0, '127.0.0.1'); await new Promise((r) => srv.once('listening', r));
const b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox'] });
const open = async (q, o = {}) => { const c = await b.newContext({ viewport: { width: 912, height: 420 }, hasTouch: true, isMobile: true, ...o }), p = await c.newPage(); p.on('pageerror', (e) => ok('ошибка страницы', false, e.message)); await p.goto(`http://127.0.0.1:${srv.address().port}/sandbox/ui.html?${q}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1'); return p; };
const step = (p) => p.evaluate(() => { const i = globalThis.karpatyUi.input; i.update(1 / 60); return { ...i.intents }; });

const touch = async () => {
  const p = await open('s=calm'), cdp = await p.context().newCDPSession(p), T = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y })) });
  const mid = async (s) => { const r = await p.locator(s).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; }, U = await mid('.pad-use'), A = await mid('.pad-attack'), C = await mid('.pad-crouch'), L = await mid('.pad-light');
  await T('touchStart', [1, 200, 250]); await T('touchMove', [1, 200, 222]); let i = await step(p); ok('джойстик: полшага вперёд', i.moveY > 0.3 && i.moveY < 0.6 && !i.sprint, i.moveY);
  await T('touchMove', [1, 200, 180]); i = await step(p); ok('джойстик до края: бег', i.moveY === 1 && i.sprint);
  await T('touchStart', [1, 200, 180], [2, 600, 200]); await T('touchMove', [1, 200, 180], [2, 640, 190]); i = await step(p); ok('бег и обзор вместе', i.sprint && i.lookX > 0.1 && i.lookY > 0.01, [i.lookX, i.lookY]);
  i = await step(p); ok('обзор не копится', i.lookX === 0 && i.lookY === 0);
  await p.evaluate(() => addEventListener('pointerdown', (e) => { globalThis.third = e.pointerId; }, { capture: true, once: true })); await T('touchStart', [1, 200, 180], [2, 640, 190], [3, ...A]); i = await step(p); ok('три пальца: бег, обзор, удар', i.sprint && i.attack && !i.use);
  await p.evaluate(() => document.querySelector('.pad-attack').dispatchEvent(new PointerEvent('pointerup', { pointerId: globalThis.third, pointerType: 'touch', bubbles: true }))); i = await step(p); ok('отпустил удар, бег остался', !i.attack && i.sprint); // CDP не умеет отпустить один палец из трёх
  await T('touchCancel'); i = await step(p); ok('потерянные касания: всё в ноль', i.moveX === 0 && i.moveY === 0 && !i.sprint && !i.attack && !i.use);
  await T('touchStart', [4, ...U]); await T('touchEnd'); i = await step(p); ok('короткий тап между кадрами не потерян', i.use); i = await step(p); ok('и не залип', !i.use);
  await T('touchStart', [5, ...C]); await T('touchEnd'); i = await step(p); ok('присел', i.crouch); await T('touchStart', [5, ...C]); await T('touchEnd'); i = await step(p); ok('встал', !i.crouch);
  await T('touchStart', [6, ...L]); await T('touchEnd'); i = await step(p); const j = await step(p); ok('фонарь: один кадр', i.light && !j.light);
  await T('touchStart', [7, 200, 250]); await T('touchMove', [7, 200, 190]); await p.evaluate(() => { globalThis.karpatyUi.input.enabled = false; }); i = await step(p); ok('открыто окно: ноль', i.moveY === 0); await T('touchEnd'); await p.evaluate(() => { globalThis.karpatyUi.input.enabled = true; globalThis.karpatyUi.input.leftHanded = true; });
  await T('touchStart', [8, 640, 250]); await T('touchMove', [8, 640, 190]); i = await step(p); ok('левша: джойстик справа', i.moveY > 0.9); await T('touchEnd'); await p.context().close();
};
const keys = async () => {
  const p = await open('s=calm&input=keys', { viewport: { width: 1194, height: 834 }, hasTouch: false, isMobile: false }); const D = (k) => p.keyboard.down(k), U = (k) => p.keyboard.up(k);
  await D('KeyW'); await D('ShiftLeft'); let i = await step(p); ok('W и Shift: бег', i.moveY === 1 && i.sprint); await D('KeyD'); i = await step(p); ok('наискосок не быстрее', Math.abs(Math.hypot(i.moveX, i.moveY) - 1) < 1e-6); await U('KeyW'); await U('KeyD'); await U('ShiftLeft'); i = await step(p); ok('отпустил', i.moveX === 0 && i.moveY === 0 && !i.sprint);
  await p.keyboard.press('KeyE'); i = await step(p); ok('E', i.use); await p.keyboard.press('KeyF'); i = await step(p); ok('F', i.light); await p.keyboard.press('KeyC'); i = await step(p); ok('C', i.crouch); await p.keyboard.press('KeyC'); await D('ControlLeft'); i = await step(p); ok('Ctrl держит', i.crouch); await U('ControlLeft'); i = await step(p); ok('Ctrl отпустил', !i.crouch); await p.keyboard.press('Space'); i = await step(p); ok('пробел', i.dodge);
  await D('KeyW'); await p.evaluate(() => dispatchEvent(new Event('blur'))); i = await step(p); ok('окно потеряло фокус: стоим', i.moveY === 0); await U('KeyW');
  await p.mouse.move(500, 400); await p.mouse.down(); await p.waitForTimeout(150); await p.mouse.up(); await step(p); await p.mouse.down(); i = await step(p); ok('ЛКМ после захвата мыши', i.attack, await p.evaluate(() => document.pointerLockElement?.tagName ?? 'нет')); await p.mouse.move(560, 400); i = await step(p); ok('мышь вправо', i.lookX > 0, i.lookX); await p.mouse.up(); await p.context().close();
};
const still = async () => {
  const p = await open('s=bad'); await p.waitForTimeout(500);
  const r = await p.evaluate(async () => { const { ui } = globalThis.karpatyUi; let n = 0; const m = new MutationObserver((l) => { n += l.length; }); m.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true }); const h = { icon: 'chop', key: 'act.chop', progress: 0, danger: false }; ui.action(h); await new Promise((q) => setTimeout(q, 50)); n = 0; let ms = 0; for (let k = 0; k < 300; k++) { const t = performance.now(); ui.update(1 / 600); ui.action(h); ui.marker('mate', 273.6, 168, true); ms += performance.now() - t; await new Promise((q) => requestAnimationFrame(q)); } return { n, ms: ms / 300 }; });
  ok('300 кадров без перемен: правок DOM', r.n === 0, r.n); ok('интерфейс на кадр, мс (потолок 0.3)', r.ms < 0.3, +r.ms.toFixed(4)); await p.context().close();
};
await Promise.all([touch(), keys(), still()]); await b.close(); srv.close(); console.log(bad ? `не прошло: ${bad}` : 'всё прошло'); process.exit(bad ? 1 : 0);
