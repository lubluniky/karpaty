// Третий в отражении: в чёрном окне за спиной игрока стоит человек, обернёшься — никого.
//   tools/qa/gpu.sh wagon-third --run 'node client/sandbox/montage/third.mjs'   → out/t-<вид>.png, цена зеркала в конце
import { mkdirSync } from 'node:fs';
import { AnimNames } from '../../src/net/proto.gen.ts';
import { goto, launch, openFrozen, serve } from '../../../tools/qa/page.mjs';

const page = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=0&calm=1', at = (x, z, yaw, pitch) => ({ s: 900, v: 12, frame: 2, x, z, yaw, pitch, held: 4 });
const LOOK = at(-0.7, 2.1, -84, -5), BACK = at(-0.7, 2.1, 96, -5), size = '1194x834', srv = await serve(), out = []; mkdirSync('out', { recursive: true });
/**
 * way: mirror — плоское зеркало каждый кадр, cube — один снимок салона с гостем внутри. dark — во сколько раз гость темнее обычного, more — сила отражения (в игре 3).
 * low — игрок сидит. Стоя он видит гостя без головы: верх окна на 3 см выше глаз. pos и turn — где гость и куда лицом, anim — поза, size — рост для снимка: у стены он крупнее, чтобы из окна выглядел как надо.
 */
const AISLE = { pos: [0.22, 1.05, 2.42], turn: -1.87, anim: 'stare' }, BENCH = { pos: [0.68, 1.05, 2.62], turn: 3.14, anim: 'sit' }, WALL = { pos: [0.8, 0.735, 2.52], turn: -1.87, anim: 'stare', size: 1.3 };
const SHOTS = [['cube', LOOK, { way: 'cube', dark: 0.16, more: 4, low: true, ...WALL }], ['clean', LOOK, { way: 'cube', dark: 1, more: 4, low: true, ...WALL, alone: true }], ['mirror', LOOK, { way: 'mirror', dark: 0.16, more: 4, low: true, ...AISLE }], ['back', BACK, { way: 'cube', dark: 0.16, more: 4, low: true, ...WALL }]].filter(([n]) => process.argv.length < 3 || process.argv.includes(n));
const put = async ({ way, dark, more, low, pos, turn, size = 1, anim, alone: empty }) => {
  const { engine: e, game } = globalThis.karpaty, w = game.roll.saloons.get(2), g = (w.ghost ??= w.guest()), gl = w.glass, i = e.renderer.info, off = [], nap = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let k = 0; k < 80 && !g.ready; k++) await nap(100);
  // заглушка напарника в кадре лишняя
  const mate = game.beings?.mate; (mate?.actor?.root ?? mate?.root)?.scale.setScalar(0.001);
  if (low) Object.defineProperty(game.hero, 'crouch', { get: () => 1, set() {} }); globalThis.karpatyStep(40);
  g.root.position.set(...pos); g.root.rotation.set(0, turn, 0); g.root.scale.setScalar(size); w.group.add(g.root); g.setState(anim, 0); for (let k = 0; k < 90; k++) g.update(1 / 60, 0); gl.mirrored = more;
  g.root.traverse((o) => { if (o.isMesh) for (const m of [o.material].flat()) { m.color?.multiplyScalar(dark); m.envMapIntensity = 0; m.roughness = 1; m.roughnessMap = null; m.metalness = 0; m.metalnessMap = null; m.needsUpdate = true; } });
  const alone = (f) => { for (const s of [e.world, e.scene]) for (const o of s.children) if (o !== w.group && o !== e.world && o.visible && !o.isLight) { o.visible = false; off.push(o); } f(); for (const o of off) o.visible = true; off.length = 0; };
  if (empty) g.root.visible = false;
  const auto = i.autoReset; i.autoReset = false; const run = () => { const c = i.render.calls, q = i.render.triangles; if (way === 'cube') { const eye = w.group.worldToLocal(e.camera.getWorldPosition(g.root.position.clone())); alone(() => gl.shoot(e.renderer, e.scene, eye)); } else if (way === 'mirror') { const m = gl.root.material; if (m.defines.MIRROR === undefined) { m.defines.MIRROR = ''; m.needsUpdate = true; } alone(() => gl.mirror(e.renderer, e.scene, e.camera, 'r2', 640)); } return [i.render.calls - c, Math.round((i.render.triangles - q) / 1000)]; };
  run(); await nap(1500); const [c, t] = run(); i.autoReset = auto; g.root.visible = false; globalThis.karpatyStep(1); const y = w.group.worldToLocal(e.camera.getWorldPosition(g.root.position.clone())).y; return `${way}: глаза ${y.toFixed(2)}, вызовов ${c}, тысяч треугольников ${t}, гость ${g.ready ? 'готов' : 'не приехал'}`;
};
const b = await launch();
try {
  await Promise.all(SHOTS.map(async ([name, view, how]) => {
    const q = { page, at: view }, p = await openFrozen(b, srv.url, q, { size }); await goto(p, q, 90);
    out.push([name, await p.evaluate(put, { ...how, anim: AnimNames.indexOf(how.anim) }), [...new Set(p.errors)].join(' | ').slice(0, 300)]); await p.screenshot({ path: `out/t-${name}.png`, animations: 'disabled' }); await p.close();
  }));
} finally { await b.close(); srv.close(); }
for (const r of out) console.log(...r);
process.exit(0);
