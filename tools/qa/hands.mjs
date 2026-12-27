// Руки в настоящей игре: каждая вещь и каждое движение от первого лица, лист на экран и сгиб запястья числом.
//   tools/qa/gpu.sh hands --run 'node tools/qa/hands.mjs'          всё на двух экранах: out/hands/*.png, листы out/hands-1194x834.jpg и out/hands-912x420.jpg
//   … hands.mjs --only axe,ticket_left,axe-chop   --size 912x420
// Код 1: сгиб больше 25°, ошибка в консоли, вещь не пришла.
import { mkdirSync, readFileSync } from 'node:fs';
import { POINTS, goto, launch, openFrozen, serve } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, only = flag('only')?.split(','), t0 = Date.now(), out = flag('out', 'out');
const page = 'index.html?auto=1&fake=1&calm=1&spot=forest', wood = { page, at: { ...POINTS.torch.at, held: undefined } }, wagon = { page: 'index.html?auto=1&fake=1&calm=1&spot=wagon&speed=12', at: { ...POINTS.wagon.at, held: undefined } }, cab = { page: wagon.page, at: { ...POINTS.cab.at } };
const ITEMS = ['axe', 'flashlight', 'ticket_left', 'ticket_right', 'wood', 'bandage', 'crowbar', 'saw', 'lantern', 'tin', 'flare', 'coal'];
/** anim и t — движение и секунда от его начала; move — идём: [вперёд, бег, секунды]. */
const SHOTS = [
  ...ITEMS.map((i) => ({ name: i, where: 'wood', item: i })), { name: 'empty', where: 'wood', item: '' },
  ...[0.15, 0.27, 0.42].map((t) => ({ name: `axe-chop-${t}`, where: 'wood', item: 'axe', anim: 3, t })), ...[0.15, 0.27, 0.42].map((t) => ({ name: `axe-hit-${t}`, where: 'wood', item: 'axe', anim: 4, t })),
  { name: 'fist-0.2', where: 'wood', item: '', anim: 4, t: 0.2 }, { name: 'torch-hit-0.2', where: 'wood', item: 'flashlight', anim: 4, t: 0.2 },
  ...['axe', 'flashlight'].flatMap((i) => [{ name: `${i}-walk-a`, where: 'wood', item: i, move: [1, false, 0.9] }, { name: `${i}-walk-b`, where: 'wood', item: i, move: [1, false, 1.25] }, { name: `${i}-run-a`, where: 'wood', item: i, move: [1, true, 1.1] }, { name: `${i}-run-b`, where: 'wood', item: i, move: [1, true, 1.35] }]),
  { name: 'wagon-ticket', where: 'wagon', item: 'ticket_left' }, { name: 'wagon-flashlight', where: 'wagon', item: 'flashlight' },
  { name: 'cab-empty', where: 'cab', item: '' }, { name: 'cab-throttle-0.2', where: 'cab', item: '', use: 'throttle', t: 0.2 }, { name: 'cab-throttle-0.6', where: 'cab', item: '', use: 'throttle', t: 0.6 }, { name: 'cab-stoke-0.25', where: 'cab', item: 'wood', anim: 26, t: 0.25 },
].filter((s) => !only || only.some((o) => s.name === o || s.name.startsWith(`${o}-`)));
const PLACE = { wood, wagon, cab }, SIZES = flag('size') ? [flag('size')] : ['1194x834', '912x420'], bad = [];
mkdirSync(`${out}/hands`, { recursive: true });
const srv = await serve(), told = {};

/** Вещь догружается настоящим временем, а часы страницы стоят: сначала берём, ждём файл, потом снимаем. */
const take = (p, item) => p.evaluate(([item]) => {
  const a = globalThis.karpaty, st = a.net.state, me = st.entities.get(st.me), id = item ? st.items.indexOf(item) : 0; if (item && id < 0) return; for (const e of [...st.entities.values()]) if (e.kind === 2) { e.x = e.z = 9999; } else if (e.kind === 1 && e !== me) { const h = a.game.hero; e.frame = h.frame; e.x = h.x - Math.sin(h.yaw) * 3; e.z = h.z - Math.cos(h.yaw) * 3; } a.net.update = () => {};
  me.state = (me.state & 254) | 1 | id << 8; a.game.hero.play(0, 0); globalThis.karpatyStep(40);
}, [item]);
const pose = (p, s) => p.evaluate(([s]) => {
  const a = globalThis.karpaty, g = a.game, st = a.net.state, step = globalThis.karpatyStep, me = st.entities.get(st.me), id = s.item ? st.items.indexOf(s.item) : 0; document.getElementById('ui').style.visibility = '';
  if (s.item && id < 0) return { none: true };
  me.state = (me.state & 254) | 1 | id << 8; g.hero.play(0, 0); step(50); const T = Math.max(1, Math.round((s.t ?? 0) * 60));
  if (s.anim) { g.hero.play(s.anim, 0.62, 0.7); step(T); }
  if (s.use) { const f = [...st.entities.values()].find((e) => e.typeName === s.use && e.frame === g.hero.frame); g.reach.deed = s.use; if (f) g.reach.seen = g.beings.map.get(f.id) ?? null; g.hero.play(27, 0.35, 0.8); step(T); }
  if (s.move) { const it = g.q.input, up = it.update, h = g.hero, x = h.x, z = h.z; it.update = (dt) => { up.call(it, dt); it.intents.moveY = s.move[0]; it.intents.sprint = s.move[1]; }; step(Math.round(s.move[2] * 60)); it.update = up; const seen = h.speed; s.back = [x, z]; s.speed = +seen.toFixed(1); }
  // Сгиб: кисть (сустав → основание среднего пальца) против предплечья. Кость среднего чуть в стороне от оси, поэтому ±3°.
  const root = g.hands.view.root, V = root.position.constructor, bone = (n) => { const o = root.getObjectByName(n); return o ? o.getWorldPosition(new V()) : null; }, bend = {};
  for (const d of ['l', 'r']) { const e = bone(`upper_${d}`) ?? bone(`forearm_${d}`), w = bone(`hand_${d}`), m = bone(`middle_01_${d}`); if (e && w && m) { const f = root.getObjectByName(`hand_${d}`), c = w.clone().project(a.engine.camera); void f; bend[d] = Math.round(m.sub(w).angleTo(w.clone().sub(e)) * 57.29578); void c; } }
  let mesh = 0; const held = root.getObjectByName(s.item || '-'); held?.traverse((o) => { if (o.isMesh) mesh++; }); const stub = !root.getObjectByName('hand_r');
  if (s.back) { g.hero.x = s.back[0]; g.hero.z = s.back[1]; }
  return { bend, mesh, stub, speed: s.speed, item: g.hands.item };
}, [s]);

await Promise.all(SIZES.flatMap((size) => Object.keys(PLACE).map(async (where) => {
  const list = SHOTS.filter((s) => s.where === where); if (!list.length) return; const b = await launch(), dpr = size === '912x420' ? 1.75 : 1;
  try {
    const p = await openFrozen(b, srv.url, PLACE[where], { size, dpr, touch: true }); await goto(p, PLACE[where]); await p.waitForLoadState('networkidle');
    for (const s of list) {
      await take(p, s.item); await p.waitForLoadState('networkidle'); await new Promise((r) => setTimeout(r, 250));
      const r = await pose(p, { ...s }); await p.waitForLoadState('networkidle'); told[`${size} ${s.name}`] = r; if (r.none) { bad.push(`${s.name}: такой вещи в игре нет`); continue; }
      if (r.stub) bad.push(`${s.name}: вместо рук болванки`); if (s.item && !r.mesh) bad.push(`${s.name}: модели вещи нет`);
      await p.screenshot({ path: `${out}/hands/${size}-${s.name}.png`, animations: 'disabled' });
    }
    for (const e of new Set(p.errors)) bad.push(`${size} ${where}: консоль: ${e.slice(0, 200)}`);
  } catch (e) { bad.push(`${size} ${where}: ${String(e).split('\n')[0].slice(0, 240)}`); }
  await b.close();
})));
const b = await launch();
for (const size of SIZES) {
  const w = size === '912x420' ? 3 : 4, p = await b.newPage({ viewport: { width: 1800, height: 900 } }), cells = SHOTS.flatMap((s) => { try { const r = told[`${size} ${s.name}`]; return [`<div><img src="data:image/png;base64,${readFileSync(`${out}/hands/${size}-${s.name}.png`).toString('base64')}">${s.name} · сгиб л ${r.bend.l ?? '—'}° п ${r.bend.r ?? '—'}°</div>`]; } catch { return []; } });
  await p.setContent(`<style>body{margin:0;background:#111;color:#ddd;font:14px system-ui;display:grid;grid-template-columns:repeat(${w},1fr);gap:6px;padding:6px}img{width:100%;display:block}</style>${cells.join('')}`); await p.screenshot({ path: `${out}/hands-${size}.jpg`, fullPage: true, quality: 84 }); await p.close();
}
await b.close(); srv.close();
for (const s of SHOTS) { const r = told[`${SIZES[0]} ${s.name}`]; if (r?.bend) console.log(`${s.name.padEnd(18)} сгиб л ${r.bend.l} п ${r.bend.r}${r.speed ? `, скорость ${r.speed}` : ''}`); }
console.log(`снято за ${((Date.now() - t0) / 1000).toFixed(0)} с`); if (bad.length) { console.error(`Беды: ${bad.length}\n${[...new Set(bad)].sort().join('\n')}`); process.exit(1); }
