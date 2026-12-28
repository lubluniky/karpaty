// Ночные события на настоящих вещах: node tools/qa/night.mjs <глава> <что:fx[:вторая][@секунды+секунды]>… [--size 1194x834] [--out out/night] [--gpu] [--q high]
//   node tools/qa/night.mjs 1 chest2:0 window:23@0.5+3 lamp:26 --gpu
// Каждая сцена: до события, во время (через названные секунды) и после снятия. Часы стоят, поэтому два запуска дают один кадр.
import { launch, openFrozen, serve, stats } from './page.mjs';
import { mkdirSync, rmdirSync } from 'node:fs';
const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, cut = args.findIndex((a) => a.startsWith('--')), [ch = '1', ...jobs] = cut < 0 ? args : args.slice(0, cut);
const size = flag('size', '1194x834'), dir = flag('out', 'out/night'), gpu = args.includes('--gpu'), lock = '/tmp/karpaty-gpu.lock'; mkdirSync(dir, { recursive: true });
/** Где встать и куда смотреть: вагон, место героя, вещь. Без вагона — от точки карты: сколько метров перед ней. */
export const SPOTS = {
  chest2: [2, 0.05, -1.7, 0.75, 1.35, -3.8, 'chest'], aisle2: [2, 0, 1.2, 0.3, 1.5, -3.8, 'chest'], aisle3: [3, 0.1, 0.9, -0.3, 1.4, -3.8, 'chest'], chest3: [3, 0, -1.9, -0.8, 1.35, -3.8, 'chest'], bench: [2, 0.1, -1.3, -0.72, 1.6, 1.4, 'bench'], workbench: [3, -0.3, -0.4, 0.8, 1.75, 1.6, 'workbench'],
  scheme: [2, 0, 2.0, -0.7, 2.4, 4.2, 'scheme'], clock: [2, 0, 0.5, 0, 3.0, 4.22, 'clock'], window: [2, 0.2, 0.2, -1.2, 2.3, 0.7, 'window'], window3: [3, 0.1, 0.4, 1.2, 2.3, 2.1, 'window'], windows: [2, 0, -3, -1.2, 2.2, 0.7, 'window'], lamp: [2, 0, -1.5, 0, 3.0, 2, 'lamp'], lamp3: [3, 0, -1.2, 0, 3.0, 2, 'lamp'],
  door: [2, 0, 1.4, 0, 2.1, 4.3, 'door'], firebox: [1, 0.1, -2.9, 0, 1.6, -1.05, 'firebox'], gauge: [1, 0.2, -2.6, 0.7, 2.33, -1.08, 'gauge'], whistle: [1, 0, -2.8, -0.5, 2.9, -1.5, 'whistle'], lampcab: [1, 0, -3.1, 0, 3.05, -2, 'lamp'], coalbox: [1, 0, -1.5, 0.74, 1.5, -2.75, 'coalbox'], woodbox: [1, 0, -1.5, -0.72, 1.5, -2.7, 'woodbox'],
};
let mine = false; process.on('exit', () => { if (mine) rmdirSync(lock); }); for (const k of ['SIGINT', 'SIGTERM']) process.on(k, () => process.exit(130));
if (gpu) for (let i = 0; !mine; i++) { try { mkdirSync(lock); mine = true; } catch { if (i > 600) { console.error('видеокарта занята, замок', lock); process.exit(3); } await new Promise((r) => setTimeout(r, 1000)); } }
const srv = await serve(), b = gpu ? await (await import('playwright-core')).chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }) : await launch();
const p = await openFrozen(b, srv.url, { page: `sandbox/ability.html?bare=1&who=4&mate=3&spot=${flag('spot', 'wagon')}&calm=1&ch=${ch}&q=${flag('q', 'high')}` }, { size, dpr: 1, touch: true }), step = (s) => p.evaluate((n) => globalThis.karpatyStep(n), Math.round(s * 60));
// Готово ещё не значит «на экране»: заставка уходит по своим часам, и первый кадр снимался поверх неё.
for (let i = 0; i < 40; i++) { await step(0.5); if (await p.evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !e || !/%/.test(e.closest('#ui > *')?.textContent ?? ''); })) break; }
const shot = (n) => p.screenshot({ path: `${dir}/${n}-${size}.png`, timeout: 60000 }); await step(1.5);
for (const j of jobs) {
  const [head, when = '1.2'] = j.split('@'), [name, fx = '0', kind] = head.split(':'), at = SPOTS[name]; if (!at) { console.error('нет места', name); process.exitCode = 1; continue; }
  await p.evaluate(([f, x, z, tx, ty, tz]) => { const { game: g, net } = globalThis.karpaty, h = g.hero; globalThis.karpaty.fake.clear(); h.place(f, x, f === 1 ? 1.05 : 1.05, z, Math.atan2(tx - x, tz - z), net.state.frames, g.world); h.pitch = Math.atan2(ty - 2.67, Math.hypot(tx - x, tz - z)); }, at);
  await step(1.2); await shot(`${name}-${fx}-before`); const s0 = await stats(p); if (!+fx) { console.log(name, s0.calls, 'вызовов', s0.tris, 'треугольников'); continue; }
  const id = await p.evaluate(([f, , , x, , z, k, n]) => { const s = globalThis.karpaty.net.state, e = [...s.entities.values()].filter((v) => v.typeName === k && v.frame === f).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]; if (!e) return 0; e.fx = n; return e.id; }, [...at.slice(0, 6), kind ?? at[6], +fx]); if (!id) { console.error('нет вещи', name); process.exitCode = 1; continue; }
  let t = 0; for (const k of when.split('+').map(Number)) { await step(k - t); t = k; await shot(`${name}-${fx}-${String(k).replace('.', '_')}`); }
  const s1 = await stats(p); await p.evaluate((i) => { globalThis.karpaty.net.state.entities.get(i).fx = 0; }, id); await step(2); await shot(`${name}-${fx}-after`); console.log(name, fx, 'вызовов', s0.calls, '→', s1.calls, 'треугольников', s0.tris, '→', s1.tris, 'программ', s0.programs, '→', s1.programs);
}
for (const e of p.errors) { console.log('консоль:', e); process.exitCode = 1; } await b.close(); srv.close();
