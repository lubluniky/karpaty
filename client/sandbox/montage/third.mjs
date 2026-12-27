// Третий в отражении, в настоящей игре: с каждого места у столика до, во время и после, плюс цена снимка.
//   tools/qa/gpu.sh wagon-third --run 'node client/sandbox/montage/third.mjs [место …]'   → out/t-<место>-<миг>.png
import { mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, serve, stats } from '../../../tools/qa/page.mjs';

const page = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=0&calm=1', at = (x, z, yaw, pitch) => ({ s: 900, v: 12, frame: 2, x, z, yaw, pitch, held: 4 });
/** Лавка у окна и у прохода, вторая лавка, на корточках перед столиком. stand — стоя: прийти не должен. */
const SEATS = {
  window: at(-0.93, 2.8, -159, -2), aisle: at(-0.51, 2.8, -135, -2), across: at(-0.51, 1.4, -45, -2), near: at(-0.93, 1.4, -21, -2), low: at(-0.7, 2.1, -84, -3), stand: at(-0.7, 2.1, -84, -5),
  l2: at(0.51, 2.8, 135, -2), r4: at(-0.51, 0, -135, -2), l6: at(0.51, -2.8, 135, -2), r1: at(-0.93, 4.17, -159, -2) }, PANE = { l2: 'l2', r4: 'r4', l6: 'l6', r1: 'r1' };
const [size, only] = [process.env.SIZE ?? '1194x834', process.argv.slice(2)], srv = await serve(); mkdirSync('out', { recursive: true });
const arm = async ({ name, pane }) => {
  const { engine: e, game } = globalThis.karpaty, w = game.roll.saloons.get(2), g = w.ghostly, h = game.hero, i = e.renderer.info, gl = e.renderer.getContext(), nap = (ms) => new Promise((r) => setTimeout(r, ms)), clock = () => Performance.prototype.now.call(performance);
  const n = game.q.net, s0 = n.state;
  // напарника в вагоне нет, как и требует сцена; сидящему сервер называет его лавку
  const m = game.beings.mate?.e.id; if (m !== undefined) { s0.entities.delete(m); game.beings.leave(m); }
  if (name === 'low') Object.defineProperty(h, 'crouch', { get: () => 1, set() {} });
  else if (name !== 'stand') { const b = [...s0.entities.values()].filter((x) => x.frame === 2 && s0.types[x.type] === 'bench').sort((a, c) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(c.x - h.x, c.z - h.z))[0]; s0.entities.get(s0.me).target = b.id; }
  globalThis.karpatyStep(60);
  // смотрит в стекло, но не ровно в середину
  if (name !== 'low' && name !== 'stand') { const q = g.q.panes.find((x) => x.id === pane), f = 0.26 * h.sit, ex = h.x + Math.sin(h.sitYaw) * f, ez = h.z + Math.cos(h.sitYaw) * f; h.yaw = Math.atan2(q.x - ex, q.z - ez) + 0.06; globalThis.karpatyStep(2); }
  const real = g.shoot.bind(g); g.shoot = (p) => { const c = i.render.calls, q = i.render.triangles, a = i.autoReset; i.autoReset = false; gl.finish(); const t0 = clock(); real(p); const cpu = clock() - t0; gl.finish(); globalThis.cost = `${i.render.calls - c} вызовов, ${Math.round((i.render.triangles - q) / 1000)} тыс., процессор ${cpu.toFixed(1)} мс, с картой ${(clock() - t0).toFixed(1)}`; i.autoReset = a; };
  const ok = w.third(pane, 5, 30, () => true); for (let k = 0; k < 120 && !g.warm; k++) await nap(100);
  for (let k = 0; k < 90 && !g.busy; k++) globalThis.karpatyStep(1);
  const s = g.spot; return `глаз ${[12, 13, 14].map((k) => g.cam.elements[k].toFixed(2))}; взведён ${ok}, прогрет ${g.warm}, пришёл ${g.busy}, стоит x ${s.x.toFixed(2)} z ${s.z.toFixed(2)}; ${globalThis.cost ?? 'снимка не было'}`;
};
const phase = (p) => p.evaluate(() => { const w = globalThis.karpaty.game.roll.saloons.get(2), u = w.glass.root.material.uniforms; return `${w.ghostly.phase}, в стекле ${u.uSnapOn.value}, лампа ${w.level.toFixed(2)}`; });
const run = async (b, name) => {
  const q = { page, at: SEATS[name] }, p = await openFrozen(b, srv.url, q, { size }), snap = (n) => p.screenshot({ path: `out/t-${name}-${n}.png`, animations: 'disabled' }), step = (n) => p.evaluate((k) => globalThis.karpatyStep(k), n), mem = async () => { const m = await stats(p); return `, текстуры ${m.texMb} МБ, всего ${m.mb}`; }, say = [];
  await goto(p, q, 60); const was = await mem(); say.push(await p.evaluate(arm, { name, pane: PANE[name] ?? 'r2' }) + `; до съёмки${was}`); await snap('before');
  if (name !== 'stand') {
    await step(14); say.push(`0,23 с: ${await phase(p)}`); await snap('dark'); await step(46); say.push(`1 с: ${await phase(p)}${await mem()}`); await snap('here');
    await p.evaluate(() => { const h = globalThis.karpaty.game.hero; h.yaw += Math.PI; }); await step(3); say.push(`обернулся: ${await phase(p)}`); await snap('back');
    await p.evaluate(() => { const h = globalThis.karpaty.game.hero; h.yaw -= Math.PI; }); await step(20); say.push(`снова в окно: ${await phase(p)}${await mem()}`); await snap('after');
  }
  console.log(`${name}\n  ${say.join('\n  ')}\n  ошибки: ${[...new Set(p.errors)].join(' | ').slice(0, 400) || 'нет'}`); await p.close();
};
const names = Object.keys(SEATS).filter((n) => !only.length || only.includes(n));
const b = await launch(); for (const n of names) await run(b, n); await b.close(); srv.close();
process.exit(0);
