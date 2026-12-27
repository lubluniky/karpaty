// Лампы вагона по одной: горят обе, только передняя, только задняя, ни одной; передняя погасла, а печка топится. И закреплённые точки, чтобы сверить с main до точки.
//   tools/qa/gpu.sh cabin --run 'node client/sandbox/wagon/lamps.mjs [--ch 3] [--size 844x390] [points] [cases]'   → out/<что>.png
import { mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, POINTS, serve, stats } from '../../../tools/qa/page.mjs';

const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args.splice(i, 2)[1]; }, ch = Number(opt('--ch', 3)), size = opt('--size', '1194x834'), want = (n) => !args.length || args.includes(n);
const at = (x, z, yaw, pitch = 0, frame = 2, held = 0) => ({ s: 900, v: 12, frame, x, z, yaw, pitch, held });
const VIEW = { long1: at(0, 3.7, 180, -4), long2: at(0, -3.9, 0, -4), front: at(0, 4.85, 100, 0), back: at(0, -4.85, 260, 0), up: at(0, 0, 0, 30), hands: at(0, 2.6, 0, -8, 2, 4), shop1: at(0, 3.7, 180, -4, 3), shop2: at(0, -3.7, 0, -4, 3) }, CASE = { both: [1, 1], front: [1, 0], rear: [0, 1], none: [0, 0] };
mkdirSync('out', { recursive: true }); const srv = await serve(), b = await launch(), errors = new Set();
const shoot = (p, n) => p.screenshot({ path: `out/${n}.png`, animations: 'disabled' }), done = async (p, n) => { const s = await stats(p); console.log(n, `вызовов ${s.calls}, треугольников ${s.tris}, шейдеров ${s.programs}, ${s.mb} МБ`); for (const e of p.errors) errors.add(e); await p.close(); };
if (want('points')) { let p; for (const n of ['cab', 'wagon', 'window', 'torch', 'train', 's860']) { p ??= await openFrozen(b, srv.url, POINTS[n], { size }); await goto(p, POINTS[n]); await shoot(p, `point-${n}`); } await done(p, 'точки'); }
if (want('cases')) {
  const page = `index.html?auto=1&fake=1&spot=wagon&speed=12&n=0&calm=1&ch=${ch}&weather=1`, p = await openFrozen(b, srv.url, { page }, { size });
  const lamps = (c) => p.evaluate(([f, r]) => { for (const e of globalThis.karpaty.net.state.entities.values()) if (e.typeName === 'lamp' && e.frame > 1) e.state = (e.z > 0 ? f : r) ? 1 : 0; globalThis.karpatyStep(60); }, CASE[c]);
  await goto(p, { page, at: VIEW.long1 }, 10);
  for (const c of Object.keys(CASE)) { await lamps(c); for (const [n, w] of Object.entries(VIEW)) { await goto(p, { page, at: w }, 14); await shoot(p, `${n}-${c}`); } }
  // печка у передней стены: её свет от ламп не зависит
  await p.evaluate(async () => { const { net, game } = globalThis.karpaty, like = [...net.state.entities.values()].find((e) => e.typeName === 'bench'), e = Object.assign(Object.create(Object.getPrototypeOf(like)), like, { id: 60001, typeName: 'stove', frame: 2, x: 0.8, y: 1.05, z: 3.8, yaw: 0, state: 1, value: 1, hp: 100 }); net.state.entities.set(e.id, e); game.beings.add(e); for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 25)); globalThis.karpatyStep(1); } });
  for (const c of ['both', 'rear', 'none']) { await lamps(c); await goto(p, { page, at: at(-0.15, 1.6, 25, -10) }, 14); await shoot(p, `stove-${c}`); }
  await done(p, `глава ${ch}`);
}
console.log([...errors].join(' | ').slice(0, 600) || 'без ошибок'); await b.close(); srv.close(); process.exit(errors.size ? 1 : 0);
