// Ночные события на настоящих вещах: node tools/qa/night.mjs <глава> <что:fx[:вторая][!][@секунды+секунды]>… (! — с фонарём) [--size 1194x834,912x420] [--out out/night] [--gpu] [--q high]
//   node tools/qa/night.mjs 1 chest2:0 window:23@0.5+3 lamp:26 --gpu
// Каждая сцена: до события, во время (через названные секунды) и после снятия. Часы стоят, поэтому два запуска дают один кадр.
import { launch, openFrozen, serve, stats } from './page.mjs';
import { mkdirSync, rmdirSync } from 'node:fs';
const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, cut = args.findIndex((a) => a.startsWith('--')), [ch = '1', ...jobs] = cut < 0 ? args : args.slice(0, cut);
const sizes = flag('size', '1194x834').split(','), dir = flag('out', 'out/night'), gpu = args.includes('--gpu'), lock = '/tmp/karpaty-gpu.lock'; mkdirSync(dir, { recursive: true });
/** Где встать и куда смотреть: вагон, место героя, вещь. Без вагона — от точки карты: сколько метров перед ней. */
export const SPOTS = {
  sign: [0, 5.6, 153.2, 4.21, 2.1, 158.22, 'sign'], stove: [0, 30.2, 91.6, 32.98, 1.7, 92.96, 'look'], signfar: [0, 6.5, 149.5, 4.21, 2.1, 158.22, 'sign'],
  chest2: [2, 0.05, -1.7, 0.75, 1.35, -3.8, 'chest'], chestby: [2, -0.25, -2.9, 0.7, 1.2, -3.8, 'chest'], aisle2: [2, 0, 1.2, 0.3, 1.5, -3.8, 'chest'], aisle3: [3, 0.1, 0.9, -0.3, 1.4, -3.8, 'chest'], chest3: [3, 0, -1.9, -0.8, 1.35, -3.8, 'chest'], bench: [2, 0.1, -1.3, -0.72, 1.6, 1.4, 'bench'], workbench: [3, -0.3, -0.4, 0.8, 1.75, 1.6, 'workbench'],
  scheme: [2, 0, 2.0, -0.7, 2.4, 4.2, 'scheme'], clock: [2, 0, 0.5, 0, 3.0, 4.22, 'clock'], window: [2, 0.2, 0.2, -1.2, 2.3, 0.7, 'window'], window3: [3, 0.1, 0.4, 1.2, 2.3, 2.1, 'window'], windows: [2, 0, -3, -1.2, 2.2, 0.7, 'window'], lamp: [2, 0, -1.5, 0, 3.0, 2, 'lamp'], lamp3: [3, 0, -1.2, 0, 3.0, 2, 'lamp'],
  door: [2, 0, 1.4, 0, 2.1, 4.3, 'door'], firebox: [1, 0.1, -2.9, 0, 1.6, -1.05, 'firebox'], gauge: [1, 0.2, -2.6, 0.7, 2.33, -1.08, 'gauge'], whistle: [1, 0, -2.8, -0.5, 2.9, -1.5, 'whistle'], lampcab: [1, 0, -3.1, 0, 3.05, -2, 'lamp'], coalbox: [1, 0, -1.5, 0.74, 1.5, -2.75, 'coalbox'], woodbox: [1, 0, -1.5, -0.72, 1.5, -2.7, 'woodbox'],
};
let mine = false; process.on('exit', () => { if (mine) rmdirSync(lock); }); for (const k of ['SIGINT', 'SIGTERM']) process.on(k, () => process.exit(130));
if (gpu) for (let i = 0; !mine; i++) { try { mkdirSync(lock); mine = true; } catch { if (i > 1500) { console.error('видеокарта занята, замок', lock); process.exit(3); } await new Promise((r) => setTimeout(r, 400)); } }
const srv = await serve(), b = gpu ? await (await import('playwright-core')).chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }) : await launch();
for (const size of sizes) {
const p = await openFrozen(b, srv.url, { page: `sandbox/ability.html?bare=1&who=4&mate=3&spot=${flag('spot', 'wagon')}&calm=1&ch=${ch}&q=${flag('q', 'high')}` }, { size, dpr: 1, touch: true }), step = (s) => p.evaluate((n) => globalThis.karpatyStep(n), Math.round(s * 60));
// Готово ещё не значит «на экране»: заставка уходит по своим часам, и первый кадр снимался поверх неё.
for (let i = 0; i < 40; i++) { await step(0.5); if (await p.evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !e || !/%/.test(e.closest('#ui > *')?.textContent ?? ''); })) break; }
const shot = async (n) => { await new Promise((r) => setTimeout(r, 350)); return p.screenshot({ path: `${dir}/${n}-${size}.png`, timeout: 60000 }); }; await step(1.5);
for (const j of jobs) {
  const [raw, when = '1.2'] = j.split('@'), lit = raw.endsWith('!'), head = lit ? raw.slice(0, -1) : raw, [name, fx = '0', kind] = head.split(':'), at = SPOTS[name]; if (!at) { console.error('нет места', name); process.exitCode = 1; continue; }
  await p.evaluate(([f, x, z, tx, ty, tz, , on]) => { const { game: g, net } = globalThis.karpaty, h = g.hero; globalThis.karpaty.fake.clear(); const me = net.state.entities.get(net.state.me); if (!!(me.state & 1) !== on) net.act({ do: 13 }); h.place(f, x, f ? 1.05 : 0, z, Math.atan2(tx - x, tz - z), net.state.frames, g.world); h.pitch = Math.atan2(ty - (f ? 2.67 : g.world.height(x, z) + 1.62), Math.hypot(tx - x, tz - z)); }, [...at, lit]);
  await step(1.2); await shot(`${name}-${fx}-before`); const s0 = await stats(p); if (!+fx) { console.log(name, s0.calls, 'вызовов', s0.tris, 'треугольников'); continue; }
  const id = await p.evaluate(([f, , , x, y, z, k, n]) => { const plant = (s, f, x, z, k) => { if ([...s.entities.values()].some((v) => v.typeName === k && v.frame === f)) return []; const w = globalThis.karpaty.game.world, e = { ...[...s.entities.values()].find((v) => v.typeName === 'lamp'), id: 9000 + s.entities.size, typeName: k, frame: f, x, y: f ? y : y - w.height(x, z), z, wx: x, wz: z, state: 0, value: 0, fx: 0 }; s.entities.set(e.id, e); globalThis.karpaty.net.fire('spawn', e); return [e]; }; const s = globalThis.karpaty.net.state, e = [...s.entities.values(), ...plant(s, f, x, z, k)].filter((v) => v.typeName === k && v.frame === f).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]; if (!e) return 0; e.fx = n; return e.id; }, [...at.slice(0, 6), kind ?? at[6], +fx]); if (!id) { console.error('нет вещи', name); process.exitCode = 1; continue; }
  let t = 0; for (const k of when.split('+').map(Number)) { await step(k - t); t = k; await shot(`${name}-${fx}-${String(k).replace('.', '_')}`); }
  const s1 = await stats(p); await p.evaluate((i) => { globalThis.karpaty.net.state.entities.get(i).fx = 0; }, id); await step(2); await shot(`${name}-${fx}-after`); console.log(name, fx, 'вызовов', s0.calls, '→', s1.calls, 'треугольников', s0.tris, '→', s1.tris, 'программ', s0.programs, '→', s1.programs);
}
for (const e of p.errors.filter((x) => !x.endsWith('/stats'))) { console.log('консоль:', e); process.exitCode = 1; } await p.close();
}
await b.close(); srv.close();
