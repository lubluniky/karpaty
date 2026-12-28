// Руки в настоящей игре: каждая вещь и каждое движение от первого лица, лист на экран и сгиб запястья числом.
//   tools/qa/gpu.sh hands --run 'node tools/qa/hands.mjs'          всё на двух экранах: out/hands/*.png, листы out/hands-1194x834.jpg и out/hands-912x420.jpg
//   … hands.mjs --only axe,ticket_left,axe-chop   --size 912x420
// Код 1: сгиб больше 25°, ошибка в консоли, вещь не пришла.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { POINTS, goto, launch, openFrozen, serve } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, only = flag('only')?.split(','), t0 = Date.now(), out = flag('out', 'out');
const more = flag('query', ''), page = 'index.html?auto=1&fake=1&calm=1&spot=forest' + more, wood = { page, at: { ...POINTS.torch.at, held: undefined } }, wagon = { page: 'index.html?auto=1&fake=1&calm=1&spot=wagon&speed=12' + more, at: { ...POINTS.wagon.at, held: undefined } }, cab = { page: wagon.page, at: { ...POINTS.cab.at } };
const ITEMS = ['axe', 'flashlight', 'ticket_left', 'ticket_right', 'wood', 'bandage', 'crowbar', 'saw', 'lantern', 'tin', 'flare', 'coal', 'nailgun'];
/** anim и t — движение и секунда от его начала; hop — лезем (climb, descend, board); move — идём: [вперёд, бег, секунды]. */
const SHOTS = [
  ...ITEMS.map((i) => ({ name: i, where: 'wood', item: i })), { name: 'empty', where: 'wood', item: '' },
  ...[0.15, 0.27, 0.42].map((t) => ({ name: `axe-chop-${t}`, where: 'wood', item: 'axe', anim: 3, t })), ...[0.15, 0.27, 0.42].map((t) => ({ name: `axe-hit-${t}`, where: 'wood', item: 'axe', anim: 4, t })),
  ...[0.89, 1.02, 1.16].map((t) => ({ name: `sawing-${t}`, where: 'wood', item: 'saw', keep: 27, t })), { name: 'fist-0.2', where: 'wood', item: '', anim: 4, t: 0.2 }, { name: 'fist-0.27', where: 'wood', item: '', anim: 4, t: 0.27 }, { name: 'crowbar-hit-0.27', where: 'wood', item: 'crowbar', anim: 4, t: 0.27 }, { name: 'saw-chop-0.27', where: 'wood', item: 'saw', anim: 3, t: 0.27 }, { name: 'torch-hit-0.2', where: 'wood', item: 'flashlight', anim: 4, t: 0.2 },  { name: 'nailgun-hit-0.1', where: 'wood', item: 'nailgun', anim: 4, t: 0.1 }, { name: 'nailgun-hit-0.2', where: 'wood', item: 'nailgun', anim: 4, t: 0.2 },
  ...['axe', 'flashlight'].flatMap((i) => [{ name: `${i}-walk-a`, where: 'wood', item: i, move: [1, false, 0.9] }, { name: `${i}-walk-b`, where: 'wood', item: i, move: [1, false, 1.25] }, { name: `${i}-run-a`, where: 'wood', item: i, move: [1, true, 1.1] }, { name: `${i}-run-b`, where: 'wood', item: i, move: [1, true, 1.35] }]),
  { name: 'wagon-ticket', where: 'wagon', item: 'ticket_left' }, { name: 'wagon-flashlight', where: 'wagon', item: 'flashlight' }, ...[0.25, 0.5, 0.75, 1].map((t) => ({ name: `climb-${t}`, where: 'wagon', item: 'axe', hop: 'climb', t })), ...[0.3, 0.7].map((t) => ({ name: `descend-${t}`, where: 'wagon', item: 'axe', hop: 'descend', t })), ...[0.12, 0.25, 0.4].map((t) => ({ name: `board-${t}`, where: 'wagon', item: 'axe', hop: 'board', t })),
  { name: 'cab-empty', where: 'cab', item: '' }, ...[0.12, 0.17, 0.22, 0.27, 0.32, 0.36, 0.4, 0.44, 0.48, 0.52].map((t) => ({ name: `fire-${t}`, where: 'cab', item: 'axe', look: 'firebox', anim: 26, t })), ...[0.05, 0.2, 0.35, 0.5, 0.7, 1.1, 1.4].map((t) => ({ name: `plank-${t}`, where: 'wagon', item: 'axe', anim: 16, job: 'plank', t })), ...[0.2, 0.4, 0.6, 0.7, 1.2, 1.5, 1.8].map((t) => ({ name: `nail-${t}`, where: 'wagon', item: 'axe', anim: 16, job: 'build', t })), ...[0.02, 0.05, 0.12, 0.17, 0.22, 0.27, 0.32, 1.05, 1.15, 1.3].map((t) => ({ name: `tuck-stoke-${t}`, where: 'cab', item: 'axe', anim: 26, t })), ...[0.02, 0.05, 0.12, 0.17, 0.25, 0.4, 0.7, 0.9, 1, 1.15].map((t) => ({ name: `tuck-lever-${t}`, where: 'cab', item: 'axe', use: 'throttle', t })), { name: 'cab-throttle-0.2', where: 'cab', item: '', use: 'throttle', t: 0.2 }, { name: 'cab-brake-0.2', where: 'cab', item: '', use: 'brake', t: 0.2 }, { name: 'cab-whistle-0.2', where: 'cab', item: '', use: 'whistle', t: 0.2 }, { name: 'cab-throttle-0.4', where: 'cab', item: '', use: 'throttle', t: 0.4 }, { name: 'cab-stoke-0.25', where: 'cab', item: 'wood', anim: 26, t: 0.25 },
  ...['throttle', 'brake', 'whistle'].map((u) => ({ name: `cab-near-${u}`, where: 'cab', item: '', use: u, t: 0.25, near: true })), { name: 'cab-near-empty', where: 'cab', item: '', near: true }, { name: 'cab-torch', where: 'cab', item: 'flashlight' }, ...[0.45, 0.56, 0.64, 0.7, 0.76, 0.84, 0.92, 1, 1.1, 1.26, 1.32, 1.4, 1.48, 1.54, 1.62, 1.8].map((t) => ({ name: `again-${t}`, where: 'cab', item: 'axe', look: 'firebox', again: [0, 0.61, 1.22], t })), // три полена подряд, как жмёт игрок ...['throttle', 'brake'].map((u) => ({ name: `bare-${u}`, where: 'cab', item: '', use: u, t: 0.01 })),
  // Дело целиком, как в игре: рука едет к настоящей цели, лист пишет, сколько долей экрана осталось до неё.
  ...[0.1, 0.2, 0.34, 0.6, 0.9, 1.1, 1.24, 1.4, 1.7, 3.05].map((t) => ({ name: `bench-${t}`, where: 'shop', item: 'axe', deed: 'plank', on: 'workbench', t })), ...[0.15, 0.3, 0.5, 0.68, 1, 1.3, 1.5].map((t) => ({ name: `board-up-${t}`, where: 'wagon', item: 'axe', deed: 'build', on: 'window', t })),
  ...['axe', 'nails'].flatMap((w) => [0.1, 0.17, 0.22, 0.28, 0.34, 0.42, 0.5, 0.75].map((t) => ({ name: `swap-${w}-${t}`, where: 'wagon', item: 'flashlight', deed: 'pick', put: w, got: w, t }))), // с фонарём в руке: сервер отдал вещь раньше, чем рука её унесла
  ...['axe', 'ticket_left', 'nails'].flatMap((w) => [0.1, 0.17, 0.22, 0.28, 0.34, 0.42, 0.5].map((t) => ({ name: `grab-${w}-${t}`, where: 'wagon', item: '', deed: 'pick', put: w, t }))),
  ...[['throttle', 'cab'], ['brake', 'cab'], ['whistle', 'cab'], ['handbrake', 'tail'], ['door', 'wagon']].flatMap(([u, w]) => [[0, 0], [0, 12], [10, 0], [-10, 5]].map(([dy, dp], i) => ({ name: `lay-${w}-${u}-${i}`, where: w, item: '', deed: u === 'handbrake' ? 'brake' : u, on: u, t: 0.26, off: [dy, dp] }))),
].filter((s) => !only || only.some((o) => s.name === o || s.name.startsWith(`${o}-`)));
const PLACE = { wood, wagon, cab, shop: { page: wagon.page, at: { s: 620, v: 12, frame: 3, x: -0.05, z: 1.5, yaw: 90, pitch: -45 } }, tail: { page: wagon.page, at: { s: 620, v: 12, frame: 3, x: 0.3, z: -4.4, yaw: 180, pitch: -20 } } }, SIZES = flag('size') ? [flag('size')] : ['1194x834', '912x420'], bad = [];
mkdirSync(`${out}/hands`, { recursive: true });
const srv = await serve(), told = {};

/** Вещь догружается настоящим временем, а часы страницы стоят: сначала берём, ждём файл, потом снимаем. */
const take = (p, item) => p.evaluate(([item]) => {
  const a = globalThis.karpaty, st = a.net.state, me = st.entities.get(st.me), id = item ? st.items.indexOf(item) : 0; if (item && id < 0) return; for (const e of [...st.entities.values()]) if (e.kind === 2) { e.x = e.z = 9999; } else if (e.kind === 1 && e !== me) { const h = a.game.hero; e.frame = h.frame; e.x = h.x - Math.sin(h.yaw) * 3; e.z = h.z - Math.cos(h.yaw) * 3; } a.net.update = () => {};
  me.state = (me.state & 254) | 1 | id << 8; a.game.hero.play(0, 0); globalThis.karpatyStep(40);
}, [item]);
const pose = (p, s) => p.evaluate(async ([s]) => {
  const a = globalThis.karpaty, g = a.game, st = a.net.state, one = globalThis.karpatyStep, me = st.entities.get(st.me), id = s.item ? st.items.indexOf(s.item) : 0; document.getElementById('ui').style.visibility = '';
  // Между кадрами даём доехать обещаниям: вещь, сменённая по ходу движения, приходит через них.
  const step = async (n) => { for (let i = 0; i < n; i++) { one(1); for (let j = 0; j < 12; j++) await null; } };
  if (s.item && id < 0) return { none: true };
  me.state = (me.state & 254) | 1 | id << 8; g.hero.play(0, 0); await step(50); const T = Math.max(1, Math.round((s.t ?? 0) * 60));
  if (s.keep) for (let i = 0; i < T; i++) { g.hero.keep(s.keep, 0.2); await step(1); }
  if (s.look) { const f = [...st.entities.values()].find((e) => e.typeName === s.look && e.frame === g.hero.frame), h = g.hero, dx = f.x - h.x, dz = f.z - h.z; h.yaw = Math.atan2(dx, dz); h.pitch = Math.atan2(f.y - h.y - 1.62, Math.hypot(dx, dz)); await step(30); }
  if (s.again) { for (let i = 0; i < T; i++) { for (const q of s.again) if (i === Math.round(q * 60)) g.hero.play(26, 0.6, 0.5); await step(1); } }
  else if (s.job) { g.reach.touch.deed = s.job; g.reach.rest = s.anim === 16 ? 1.6 : 0; g.hero.play(16, s.job === 'plank' ? 0.8 : 1.6, 0.3); await step(T); }
  else if (s.anim) { g.hero.play(s.anim, 0.62, 0.7); await step(T); }
  if (s.hop) { const h = g.hero; for (const k of ['x', 'y', 'z']) h.from[k] = h.goal[k] = h[k]; h.goal.y += s.hop === 'descend' ? -1.9 : s.hop === 'climb' ? 1.9 : 0.9; Object.assign(h, { hop: 0, hopKind: s.hop, hopTime: s.hop === 'board' ? 0.52 : 1.15, goalRoof: false, was: h.frame }); h.beat++; await step(T); }
  if (s.near) { const it = g.q.input, up = it.update, h = g.hero; s.back = [h.x, h.z]; it.update = (dt) => { up.call(it, dt); it.intents.moveY = 1; }; await step(60); it.update = up; await step(20); s.stood = [+h.x.toFixed(2), +h.z.toFixed(2)]; } // вплотную к котлу, насколько пустят стены
  if (s.use) { const f = [...st.entities.values()].find((e) => e.typeName === s.use && e.frame === g.hero.frame), h = g.hero, dx = f.x - h.x, dz = f.z - h.z; h.yaw = Math.atan2(dx, dz); h.pitch = Math.atan2(f.y - h.y - 1.62, Math.hypot(dx, dz)); await step(40); s.deed = g.reach.deed; h.play(27, 0.35, 0.8); await step(T); }
  if (s.on || s.put) {
    const h = g.hero, R = g.reach, map = g.beings.map; let e = null;
    if (s.put) { const id = 900000 + (globalThis.karpatyPut = (globalThis.karpatyPut ?? 0) + 1); e = Object.assign(Object.create(Object.getPrototypeOf(me)), me, { id, kind: 4, typeName: s.put, state: 0, value: 1, anim: 0, yaw: 0.6 }); e.frame = h.frame; e.x = h.x + Math.sin(h.yaw) * 0.95 + 0.1; e.z = h.z + Math.cos(h.yaw) * 0.95; e.y = h.y + 0.75; st.entities.set(id, e); g.beings.add(e); await new Promise((r) => setTimeout(r, 700)); }
    else e = [...st.entities.values()].filter((q) => q.typeName === s.on && q.frame === h.frame).sort((p, q) => Math.hypot(p.x - h.x, p.z - h.z) - Math.hypot(q.x - h.x, q.z - h.z))[0]; if (!e) return { none: true };
    await step(3); const dx = e.x - h.x, dz = e.z - h.z; h.yaw = Math.atan2(dx, dz) + (s.off?.[0] ?? 0) / 57.3; h.pitch = Math.atan2(e.y - h.y - 1.62, Math.hypot(dx, dz)) + (s.off?.[1] ?? 0) / 57.3; await step(40); s.sees = R.deed; const v = map.get(e.id), k = R.touch; Object.assign(k, { deed: s.deed, seen: v, obj: -1 }); k.pos.set(v.x, v.y, v.z);
    if (s.deed === 'plank') { R.onSaw(v); R.rest = 1.5; h.play(16, 1.45, 0.3); } else if (s.deed === 'build') { R.rest = 1.6; h.play(16, 1.6, 0.3); g.roll.window(e.frame, e.x, e.z, false, false, 0); g.roll.window(e.frame, e.x, e.z, false, true, 0); } else if (s.deed === 'pick') ; else h.play(s.deed === 'door' ? 5 : 27, 0.35, 0.8);
    if (s.deed === 'pick') { h.play(5, 0.4, 0.5); for (let i = 1; i <= T; i++) { await step(1); if (i === 9) R.onTouch(k); if (i === 13) { st.entities.delete(e.id); g.beings.leave(e.id); const n = st.items.indexOf(s.got ?? ''); if (n > 0 && s.got === 'axe') me.state = (me.state & 255) | n << 8; } } } else await step(T);
    // Сколько от точки руки до цели, в долях высоты экрана.
    const V3 = g.hands.view.root.position.constructor, c = a.engine.camera, name = s.deed === 'pick' || s.deed === 'door' ? null : 'grip', q = new V3(); if (name) { g.hands.view.root.getObjectByName(name).getWorldPosition(q).applyMatrix4(c.matrixWorldInverse); const z = -q.z * Math.tan(25 * Math.PI / 180); q.set(q.x / z, q.y / z, 0); } else { g.hands.fist(q); q.x *= c.aspect; }
    const goal = g.hands.grab; if (goal) { const w = new V3().copy(goal).applyQuaternion(c.quaternion.clone().invert()), z = -w.z * Math.tan(c.fov * Math.PI / 360); s.aim = `${s.sees} ${s.deed} мимо ${Math.hypot(w.x / z - q.x, w.y / z - q.y).toFixed(2)}${g.hands.miss ? ' не достать' : ''} цель ${(w.x / z).toFixed(2)},${(w.y / z).toFixed(2)}`; }
  }
  if (s.move) { const it = g.q.input, up = it.update, h = g.hero, x = h.x, z = h.z; it.update = (dt) => { up.call(it, dt); it.intents.moveY = s.move[0]; it.intents.sprint = s.move[1]; }; await step(Math.round(s.move[2] * 60)); it.update = up; const seen = h.speed; s.back = [x, z]; s.speed = +seen.toFixed(1); }
  // Сгиб: кисть (сустав → основание среднего пальца) против предплечья. Кость среднего чуть в стороне от оси, поэтому ±3°.
  const root = g.hands.view.root, V = root.position.constructor, bone = (n) => { const o = root.getObjectByName(n); return o ? o.getWorldPosition(new V()) : null; }, bend = {};
  for (const d of ['l', 'r']) { const e = bone(`upper_${d}`) ?? bone(`forearm_${d}`), w = bone(`hand_${d}`), m = bone(`middle_01_${d}`); if (e && w && m) { const f = root.getObjectByName(`hand_${d}`), c = w.clone().project(a.engine.camera); void f; bend[d] = Math.round(m.sub(w).angleTo(w.clone().sub(e)) * 57.29578); void c; } }
  // Место на экране в долях: руки рисуются углом 50°, поэтому своя проекция. grip — предплечье к длинной оси вещи.
  root.updateWorldMatrix(true, true); const cam = a.engine.camera, t = Math.tan(25 * Math.PI / 180), v = new V(), W = innerWidth, H = innerHeight, pads = [...document.querySelectorAll('#ui button, #ui .pad')].map((e) => ({ n: e.className, r: e.getBoundingClientRect() })).filter((e) => e.r.width > 20 && e.r.width < 120 && e.r.top > H * 0.3), under = {}, box = (o) => {
    const b = [9, 9, -9, -9]; let n = 0; o?.traverse((m) => { if (!m.isMesh || !m.visible) return; const c = m.geometry.attributes.position.count, st = Math.max(1, c >> 11); for (let i = 0; i < c; i += st) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).applyMatrix4(cam.matrixWorldInverse); if (v.z > -0.02) continue; const x = 0.5 + v.x / -v.z / t / cam.aspect / 2, y = 0.5 - v.y / -v.z / t / 2; if (x < 0 || x > 1 || y < 0 || y > 1) continue; n++; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); for (const q of pads) if (Math.hypot(x * W - q.r.x - q.r.width / 2, y * H - q.r.y - q.r.height / 2) < q.r.width / 2) under[q.n] = 1; } }); return n ? b.map((x) => +x.toFixed(2)) : null; };
  const thing = root.getObjectByName(s.item || '-'), spot = { item: box(thing), all: box(root), under: Object.keys(under).map((n) => n.replace(/.*pad-(\w+).*/, '$1')) }; let grip = null, far = 0;
  if (thing) { const lo = new V(9, 9, 9), hi = new V(-9, -9, -9), inv = thing.matrixWorld.clone().invert(); thing.traverse((m) => { if (m.isMesh) for (let i = 0; i < m.geometry.attributes.position.count; i += 3) { v.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv); lo.min(v); hi.max(v); } }); hi.sub(lo); const ax = hi.x > hi.y && hi.x > hi.z ? new V(1, 0, 0) : hi.y > hi.z ? new V(0, 1, 0) : new V(0, 0, 1); ax.transformDirection(thing.matrixWorld); const mid = lo.clone().add(hi.clone().multiplyScalar(0.5)).applyMatrix4(thing.matrixWorld); for (const d of ['l', 'r']) { const h = bone(`hand_${d}`), e = bone(`upper_${d}`) ?? bone(`forearm_${d}`), q = h.clone().sub(mid), al = q.dot(ax), off = Math.sqrt(Math.max(0, q.lengthSq() - al * al)); if (off > 0.13 || Math.abs(al) > hi.length() / 2 + 0.05) continue; const g = Math.round(ax.angleTo(h.sub(e)) * 57.29578); grip = `${grip ? `${grip} ` : ''}${d}${Math.min(g, 180 - g)}`; far = +bone(`hand_${d}`).applyMatrix4(cam.matrixWorldInverse).z.toFixed(2); } }
  if (s.put) for (const q of [...st.entities.values()]) if (q.id >= 900000) { st.entities.delete(q.id); g.beings.leave(q.id); }
  let mesh = 0; const held = root.getObjectByName(s.item || '-'); held?.traverse((o) => { if (o.isMesh) mesh++; }); const stub = !root.getObjectByName('hand_r');
  if (s.back) { g.hero.x = s.back[0]; g.hero.z = s.back[1]; }
  return { aim: s.aim, due: g.hands.shown === s.item, stood: s.stood, deed: s.deed, bend, spot, grip, far, mesh, stub, speed: s.speed, item: g.hands.item };
}, [s]);

await Promise.all(SIZES.flatMap((size) => ['wood', 'wood+', 'wood++', 'wagon', 'wagon+', 'cab', 'shop', 'tail'].map(async (part) => {
  const where = part.replace(/\+/g, ''), all = SHOTS.filter((s) => s.where === where), n = part.length - where.length, of = { wood: 3, wagon: 2 }[where] ?? 1, list = all.filter((_, i) => i % of === n); if (!list.length) return; const b = await launch(), dpr = size === '912x420' ? 1.75 : 1;
  try {
    const p = await openFrozen(b, srv.url, PLACE[where], { size, dpr, touch: true }); await goto(p, PLACE[where]); await p.waitForLoadState('networkidle');
    for (const s of list) {
      await take(p, s.item); await p.waitForLoadState('networkidle'); await new Promise((r) => setTimeout(r, 250));
      const r = await pose(p, { ...s }); await p.waitForLoadState('networkidle'); told[`${size} ${s.name}`] = r; if (r.none) { bad.push(`${s.name}: такой вещи в игре нет`); continue; }
      if (Math.max(r.bend.l ?? 0, r.bend.r ?? 0) > 25) bad.push(`${s.name}: сгиб запястья ${r.bend.l}/${r.bend.r}°`); if (s.use && r.deed !== s.use) bad.push(`${s.name}: смотрим на рычаг, а игра видит ${r.deed}`); if (r.stub) bad.push(`${s.name}: вместо рук болванки`); if (s.item && r.due && !r.mesh) bad.push(`${s.name}: модели вещи нет`);
      await p.screenshot({ path: `${out}/hands/${size}-${s.name}.png`, animations: 'disabled' });
    }
    for (const e of new Set(p.errors.filter((x) => !x.endsWith('/stats')))) bad.push(`${size} ${where}: консоль: ${e.slice(0, 200)}`);
  } catch (e) { bad.push(`${size} ${part}: ${String(e).split('\n')[0].slice(0, 240)}`); }
  await b.close();
})));
const b = await launch();
for (const size of SIZES) {
  const w = size === '912x420' ? 3 : 4, p = await b.newPage({ viewport: { width: 1800, height: 900 } }), cells = SHOTS.flatMap((s) => { const r = told[`${size} ${s.name}`]; if (!r?.bend) return []; return [`<div><img src="${size}-${s.name}.png">${s.name} · сгиб л ${r.bend.l ?? '—'}° п ${r.bend.r ?? '—'}°</div>`]; });
  const file = resolve(out, 'hands', `sheet-${size}.html`); writeFileSync(file, `<style>body{margin:0;background:#111;color:#ddd;font:14px system-ui;display:grid;grid-template-columns:repeat(${w},1fr);gap:6px;padding:6px}img{width:100%;display:block}</style>${cells.join('')}`); await p.goto(`file://${file}`, { timeout: 90000 }); await p.screenshot({ path: `${out}/hands-${size}.jpg`, fullPage: true, quality: 84 }); await p.close();
}
await b.close(); srv.close();
for (const s of SHOTS) { for (const z of SIZES) { const r = told[`${z} ${s.name}`]; if (r?.bend) console.log(`${z.padEnd(9)}${s.name.padEnd(18)} сгиб л ${r.bend.l} п ${r.bend.r}${r.grip ? ` хват ${r.grip}° z ${r.far}` : ''} вещь ${r.spot.item} всё ${r.spot.all}${r.stood ? ` стоит ${r.stood}` : ''}${r.spot.under.length ? ` под кнопками: ${r.spot.under}` : ''}${r.speed ? ` скорость ${r.speed}` : ''}${r.aim ? ` ${r.aim}` : ''}`); } }
console.log(`снято за ${((Date.now() - t0) / 1000).toFixed(0)} с`); if (bad.length) { console.error(`Беды: ${bad.length}\n${[...new Set(bad)].sort().join('\n')}`); process.exit(1); }
