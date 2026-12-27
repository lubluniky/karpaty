// Тёмные углы вагона, мастерской и кабины в любой главе; щит целый, побитый, сломанный; вещи, которые строят игроки; лампы по одной; дыры в стенах.
//   tools/qa/gpu.sh wagon-third --run 'node client/sandbox/montage/nooks.mjs [--ch 4] [что …]'   → out/k<глава>-<что>.png; что: имя вида, board, things, lamps, holes. Без списка — всё
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { goto, launch, openFrozen, serve } from '../../../tools/qa/page.mjs';

const args = process.argv.slice(2), ci = args.indexOf('--ch'), ch = ci < 0 ? 1 : Number(args.splice(ci, 2)[1]), only = args, want = (n) => !only.length || only.some((o) => n.startsWith(o));
/** Где стоит поезд и какая погода: лес, лес, тоннель, снег, дорога к рассвету. */
const [S, sky] = [[900, 1], [1100, 1], [500, 0], [900, 3], [1500, 1]][ch - 1], tag = ch > 1 ? `k${ch}` : 'k';
const page = `index.html?auto=1&fake=1&spot=wagon&speed=12&n=0&calm=1&ch=${ch}&weather=${sky}`, at = (x, z, yaw, pitch = 0, low = false, frame = 2) => ({ s: S, v: 12, frame, x, z, yaw, pitch, held: 0, low });
const VIEW = {
  blind: at(-0.62, -0.62, 205, 0), blind2: at(-0.75, -0.2, 190, 2), hat1: at(-0.15, -0.55, 230, 0), hat2: at(-0.05, -1.35, 270, 5), hat3: at(-0.2, -2.0, 315, 5), hat4: at(-0.4, -1.3, 270, 30, true), rack1: at(0, 2.9, 200, 38), rack2: at(0, 0.6, 150, 40), rack3: at(0, -1.6, 20, 40), rack4: at(0.1, 1.3, 250, 45, true),
  low1: at(0, 2.0, 200, -12, true), low2: at(0, 0.0, 120, -10, true), low3: at(0, -2.8, 40, -10, true), pit: at(-0.35, -0.2, 200, 55), pit2: at(0.3, 2.9, 160, 55), low4: at(0, -2.6, 240, -15, true), up1: at(0, 3.4, 180, 25, true), up2: at(0, -3.4, 0, 25, true), cab: { ...at(0.1, -1.7, 130, 5, false, 1), wait: 150 },
  long1: at(0, 3.7, 180, -4), long2: at(0, -3.9, 0, -4), front: at(0, 4.85, 100, 0), back: at(0, -4.85, 260, 0),
  shop1: at(0, 3.7, 180, -4, false, 3), shop2: at(0, -3.7, 0, -4, false, 3), shop3: at(-0.4, 1.6, 90, -18, false, 3), shop4: at(0, 2.8, 200, -14, true, 3), shop5: at(0, -2.2, 320, 22, true, 3), shop6: at(0.1, -3.0, 220, -20, false, 3), shop7: at(0, 0.2, 90, 40, true, 3), shopcap1: at(0, 3.0, 0, 32, false, 3), shopcap2: at(0, -3.0, 180, 32, false, 3), shopend: at(0, -4.75, 180, -10, false, 3) };
/** Щит: wear — доля урона. Окна r* справа по ходу (x > 0); out — с насыпи, окно разбито. */
const BOARD = { whole: 0, worn: 0.5, broken: 0.9 }, FROM = { in: at(0.05, 2.1, 90, -6), side: at(0.25, 2.75, 128, -4), out: { ...at(3.1, 0.7, 270, 33), ground: true } };
/** Что строят со второй главы: [вещь, вагон, x, y, z, yaw, откуда смотреть]. */
const THINGS = [['stove', 2, 0.8, 1.05, 3.8, 0, at(-0.15, 2.5, 35, -18)], ['bunk', 2, -0.72, 1.05, -2.0, 0, at(0.25, -0.6, 215, -22)], ['shelf', 2, 0.9, 2.9, 0, 0, at(-0.2, -1.2, 45, 24)], ['repeater', 1, 1.1, 2.8, -1.5, -1.571, { ...at(-0.1, -2.1, 60, 10, false, 1), wait: 150 }], ['dawn', 2, 0, 1.05, 0, 0, at(0, 2.6, 180, -4)], ['controller', 2, 0, 1.05, -1.6, 0, at(0, 1.6, 180, -4)]];
const srv = await serve(), b = await launch(), err = new Set(); mkdirSync('out', { recursive: true }); let p;
const open = async (w) => { p ??= await openFrozen(b, srv.url, { page, at: w }, { size: '900x640' }); };
const shoot = async (n, w) => {
  await open(w); if (w.ground) { w = { ...w, v: 0 }; await goto(p, { page, at: { ...w, x: 0, frame: 2 } }, 2); w = await p.evaluate((w) => { const { net, world } = globalThis.karpaty, f = net.state.frames[2], X = f.x + w.z * Math.sin(f.yaw), Z = f.z + w.z * Math.cos(f.yaw), r = { x: 0, y: 0, z: 0, yaw: 0 }; let near = 0, d = 1e9; for (let s = w.s - 40; s < w.s + 5; s += 0.05) { world.railAt(s, r); const q = Math.hypot(r.x - X, r.z - Z); if (q < d) { d = q; near = s; } } return { ...w, frame: 0, near, off: w.x }; }, w); }
  await goto(p, { page, at: w }, 10); await p.evaluate(([low, wait]) => { const h = globalThis.karpaty.game.hero; Object.defineProperty(h, 'crouch', { get: () => (low ? 1 : 0), set() {}, configurable: true }); globalThis.karpatyStep(wait); }, [!!w.low, w.wait ?? 12]);
  await p.screenshot({ path: `out/${tag}-${n}.png`, animations: 'disabled' });
};
/** Лампы: сколько первых горит (число) или только передние / задние в обоих вагонах; остальные гаснут плавно. */
const lamps = async (on) => { await open(VIEW.long1); await p.evaluate((on) => { let k = 0; for (const e of globalThis.karpaty.net.state.entities.values()) if (e.typeName === 'lamp' && e.frame > 1) e.state = (typeof on === 'number' ? k++ < on : (on === 'front') === (e.z > 0)) ? 1 : 0; globalThis.karpatyStep(90); }, on); };
// 60 шагов: после прыжка в другой вагон три лампы движка перебираются не сразу, и мастерская выходила темнее, чем в игре
for (const [n, w] of Object.entries(VIEW)) if (want(n)) await shoot(n, w.frame === 3 ? { ...w, wait: 60 } : w);
if (want('lamps') || only.some((o) => o.startsWith('lamps'))) { for (const on of [9, 'front', 'rear', 1, 0]) if (only.includes('lamps') || want(`lamps${on}`)) { await lamps(on); for (const n of ['long1', 'long2', 'blind2', 'low2', 'shop1']) await shoot(`lamps${on}-${n}`, { ...VIEW[n], wait: 60 }); } await lamps(9); }
if (want('things')) for (const [kind, f, x, y, z, yaw, w] of THINGS) {
  await open(w); const what = await p.evaluate(async ([kind, f, x, y, z, yaw]) => { const { net, game } = globalThis.karpaty, B = game.beings, like = [...net.state.entities.values()].find((e) => e.typeName === 'bench'), id = 60000 + B.map.size, e = Object.assign(Object.create(Object.getPrototypeOf(like)), like, { id, kind: kind === 'controller' ? [...net.state.entities.values()].find((q) => q.kind === 2)?.kind ?? 2 : like.kind, typeName: kind, frame: f, x, y, z, yaw, state: 0, value: 0, hp: 100 }); if (kind === 'controller') return 'пропущен: ставит сценарий'; net.state.entities.set(id, e); B.add(e); for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 25)); globalThis.karpatyStep(1); } let tris = 0; const names = new Set(); B.map.get(id)?.root?.traverse((o) => { if (o.isMesh) { tris += (o.geometry.index ?? o.geometry.attributes.position).count / 3; names.add(o.name || o.material.name); } }); return `${tris} треугольников, ${[...names].slice(0, 4).join(', ')}`; }, [kind, f, x, y, z, yaw]).catch((e) => String(e).slice(0, 160));
  console.log(kind, what); await shoot(`things-${kind}`, w);
}
if (want('board')) for (const [n, wear] of Object.entries(BOARD)) for (const [k, w] of Object.entries(FROM)) {
  await open(w); await p.evaluate(([wear, broken]) => { const R = globalThis.karpaty.game.roll, B = R.boards.get(2), G = R.glass.find((q) => q.f === 2); globalThis.keep ??= B.set.bind(B); B.set = (id) => globalThis.keep(id, true, wear); for (const [id, v] of B.list) { v.age = -1; B.set(id); v.age = -1; B.set(id); G.g.crack(id, broken ? 1 : 0); G.g.shut(id, 1); } }, [wear, true]); await shoot(`board-${n}-${k}`, w);
}
/**
 * Дыры: внутри всё рисуем сплошной краской, мир за стенами убран. Виден пустой фон — значит, в этом месте нет ни стены, ни стекла. Стекло тут тоже сплошное.
 * Стороны как в игре: стена, у которой есть только наружная сторона, изнутри дыра. Глаза на трёх высотах через каждые 0,6 м, шесть сторон куба.
 */
if (want('holes')) {
  await open(VIEW.long1); await p.evaluate(() => { for (const e of globalThis.karpaty.net.state.entities.values()) if (e.typeName === 'door') e.state = 0; globalThis.karpatyStep(150); }); await goto(p, { page, at: VIEW.long1 }, 10); const src = (f) => readFileSync(`node_modules/three/build/${f}`, 'utf8');
  for (const f of ['three.module.js', 'three.core.js']) await p.route(`**/${f}`, (r) => r.fulfill({ contentType: 'text/javascript', body: src(f) }));
  const found = await p.evaluate(async () => {
    const T = await import('/three.module.js'), { engine: E, game: { roll } } = globalThis.karpaty, R = E.renderer, N = 200, rt = new T.WebGLRenderTarget(N, N), cam = new T.PerspectiveCamera(90, 1, 0.03, 60), px = new Uint8Array(N * N * 4), out = [], hid = [], own = [];
    const kids = new Set(roll.groups); for (const o of [...E.world.children, ...E.scene.children]) if (o !== E.world && !kids.has(o) && o.visible) { o.visible = false; hid.push(o); }
    const paint = [T.FrontSide, T.BackSide, T.DoubleSide].map((side) => new T.MeshBasicMaterial({ color: 0xffffff, side, fog: false, toneMapped: false }));
    for (const g of roll.groups) g?.traverse((o) => { if (!o.isMesh) return; const m = [o.material].flat()[0]; if (m.transparent && !/glass/.test(`${o.name} ${o.parent?.name} ${m.name}`) && !roll.glass.some((w) => w.g.root === o || w.g.root === o.parent)) { if (o.visible) { o.visible = false; hid.push(o); } return; } own.push([o, o.material, o.frustumCulled]); o.material = paint[m.side === 1 ? 1 : m.side === 2 ? 2 : 0]; o.frustumCulled = false; });
    const back = E.scene.background, fog = E.scene.fog, was = R.getRenderTarget(), ac = R.autoClear, info = new T.Color(), a0 = R.getClearAlpha(); R.getClearColor(info); E.scene.background = null; E.scene.fog = null; R.autoClear = true; R.setClearColor(0x000000, 0); cam.matrixAutoUpdate = cam.matrixWorldAutoUpdate = false;
    const local = new T.Matrix4(), q = new T.Quaternion(), one = new T.Vector3(1, 1, 1), SIDE = { вперёд: [0, Math.PI, 0], назад: [0, 0, 0], право: [0, -Math.PI / 2, 0], лево: [0, Math.PI / 2, 0], вверх: [Math.PI / 2, 0, 0], вниз: [-Math.PI / 2, 0, 0] };
    for (const [f, z0, z1] of [[1, -2.9, -1.7], [2, -4.9, 4.9], [3, -3.9, 4.9]]) for (let z = z0; z <= z1 + 0.01; z += 0.6) for (const y of [2.0, 2.67, 3.1]) for (const [n, e] of Object.entries(SIDE)) {
      const g = roll.groups[f]; if (!g) continue; local.compose(new T.Vector3(0, y, z), q.setFromEuler(new T.Euler(...e, 'YXZ')), one); cam.matrixWorld.multiplyMatrices(g.matrixWorld, local); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); R.setRenderTarget(rt); R.render(E.scene, cam); R.readRenderTargetPixels(rt, 0, 0, N, N, px);
      const seen = new Uint8Array(N * N), hole = (i) => px[i * 4] < 128 && !seen[i];
      for (let i0 = 0; i0 < N * N; i0++) { if (!hole(i0)) continue; const st = [i0]; seen[i0] = 1; let k = 0, sx = 0, sy = 0; while (st.length) { const i = st.pop(), x = i % N, yy = (i / N) | 0; k++; sx += x; sy += yy; for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = yy + c, j = Y * N + X; if (X >= 0 && X < N && Y >= 0 && Y < N && hole(j)) { seen[j] = 1; st.push(j); } } } if (k < 5) continue;
        const u = (sx / k + 0.5) / N * 2 - 1, v = (sy / k + 0.5) / N * 2 - 1, d = new T.Vector3(u, v, -1).applyQuaternion(q), ends = f === 1 ? [-3.3, -1] : [-4.3, 4.3], t = Math.min(d.x ? 1.2 / Math.abs(d.x) : 1e9, d.y > 0 ? (3.45 - y) / d.y : d.y < 0 ? (y - 1.05) / -d.y : 1e9, d.z > 0 ? (ends[1] - z) / d.z : d.z < 0 ? (ends[0] - z) / d.z : 1e9); out.push({ f, z: +z.toFixed(1), y, n, k, at: [d.x * t, y + d.y * t, z + d.z * t].map((x) => +x.toFixed(2)), cm2: Math.round(k * (2 * t / N) ** 2 * 1e4) }); }
    }
    for (const [o, m, c] of own) { o.material = m; o.frustumCulled = c; } for (const o of hid) o.visible = true; E.scene.background = back; E.scene.fog = fog; R.autoClear = ac; R.setClearColor(info, a0); R.setRenderTarget(was); rt.dispose(); return out;
  });
  // Одну дыру видно с нескольких мест: складываем по точке на стене, 12 см.
  writeFileSync('out/holes.json', JSON.stringify(found)); const spots = []; for (const h of found) { if (h.f > 1 && Math.abs(h.z) > 4.2) continue; const q = spots.find((w) => w.f === h.f && Math.hypot(...w.at.map((x, i) => x - h.at[i])) < 0.12); if (q) { q.n++; if (h.cm2 > q.cm2) q.cm2 = h.cm2; } else spots.push({ f: h.f, at: h.at, cm2: h.cm2, n: 1, from: `z ${h.z}, y ${h.y}, ${h.n}` }); }
  console.log(`сквозных мест: ${spots.length}`); for (const w of spots.filter((w) => w.n > 1).sort((a, b) => a.f - b.f || b.n - a.n).slice(0, 60)) console.log(`  вагон ${w.f}: точка ${w.at.join(' ')}, до ${w.cm2} см², видно с ${w.n} мест, первый взгляд ${w.from}`);
}
for (const e of p.errors) err.add(e); console.log(`глава ${ch}:`, [...err].join(' | ').slice(0, 400) || 'без ошибок', 'моделей нет:', [...p.missing].join(', ') || 'все на месте'); await b.close(); srv.close(); process.exit(0);
