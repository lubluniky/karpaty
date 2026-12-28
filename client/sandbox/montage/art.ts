/**
 * Модель из assets/models в настоящем движке, со своим запечённым светом.
 * ?m=loco-cab,loco-ext — что грузить; ?eye=0.3,2.67,-2.1&at=0,2.4,2&fov=68 — откуда и куда; ?lamp=1&sky=1&fire=1 — каналы света; ?torch=1 — фонарь в руке;
 * ?train=1&v=8&doors=1&lever=0.6 — весь поезд как в игре: колёса, рычаги, стрелки, двери, топка;
 * ?actor=faceless&anim=21&t=0.4 — живой с клипом (&state=4&look=1,1.2,0 — биты State и куда смотрит, в осях фигуры); ?actor=navy&hold=saw&anim=27 — вещь в руке напарника; ?actor=mavka-navy&gift=1 — вещь персонажа 1–6 на поясе (жест: tools/qa/gift3.mjs); ?hands=axe&anim=3 — руки (раскадровка всех движений: tools/qa/handstrip.mjs); ?item=axe — вещь; ?dark=1 — без лампы неба.
 */
import { Color, Object3D, Vector3 } from 'three';
import { createEngine, shared } from '../../src/engine/index.ts';
import { createHands, createMavka, createMonster, createPartner, createProp, createTrain, initArt, model, preloadArt, updateArt, type MonsterView } from '../../src/art/index.ts';
import { doubleModel, humanModel } from '../../src/art/who.ts';

const ask = new URLSearchParams(location.search), num = (k: string, d: number) => Number(ask.get(k) ?? d), vec = (k: string, d: string) => new Vector3(...(ask.get(k) ?? d).split(',').map(Number) as [number, number, number]);
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { world, camera } = engine, say = document.getElementById('say')!;
initArt({ renderer: engine.renderer, scene: engine.scene, base: new URL('../assets/', location.href).href, quality: engine.quality });
const eye = vec('eye', '0.3,2.67,-2.1'), at = vec('at', '0,2.4,2'), glow = engine.glow('test'), missing: string[] = [];
camera.position.copy(eye); camera.fov = num('fov', 66); camera.near = 0.03; camera.updateProjectionMatrix(); camera.lookAt(at);
shared.uBake.value.set(num('lamp', 1), num('sky', 1), num('fire', 1));
const stage = new Object3D(); world.add(stage);
for (const id of (ask.get('m') ?? '').split(',').filter(Boolean)) {
  const m = await model(id); if (!m) { missing.push(id); continue; } stage.add(m.root); glow.add(m.root);
  for (const l of m.info.lights ?? []) if (/^lamp|^fire/.test(l.name)) engine.light({ kind: 'point', pos: new Vector3(...l.pos), color: l.name.startsWith('fire') ? 0xff7a2e : 0xffb46a, intensity: l.w / 12, range: 6, parent: stage, baked: true, glow });
}
const train = ask.has('train') ? createTrain() : null;
if (train) {
  missing.push(...await preloadArt(['train'])); await new Promise((r) => setTimeout(r, 300)); const back = [0, -9.4, -20.4], k = num('lever', 0.6);
  train.units.forEach((u, i) => { u.position.z = back[i]!; stage.add(u); glow.add(u); }); train.setFire(num('fire', 1)); train.setSpeed(num('v', 0)); train.setHeadlight(1);
  for (const l of ['throttle', 'brake', 'whistle', 'handbrake', 'reverser']) train.lever(l, k); for (const g of ['pressure', 'speed', 'brakes', 'water']) train.gauge(g, k);
  for (const d of ['fire', 'front', 'back', 'left', 'right', 'l', 'r']) for (const u of [0, 1, 2]) train.setDoor(u, d, num('doors', 0));
}
engine.reflects(stage);
if (stage.children.length) engine.room({ object: stage, min: new Vector3(-1.3, 0.9, -4.4), max: new Vector3(1.3, 3.7, 4.4), sky: new Color('#6a4628'), ground: new Color('#2c1a10'), power: 1, glow, env: engine.capture(new Vector3(eye.x, eye.y, eye.z)) });
const anim = num('anim', 0), T = num('t', 1), who = ask.get('actor'), hands = ask.get('hands'), item = ask.get('item'), live: { update(dt: number, lod: 0): void }[] = []; let hand: ReturnType<typeof createHands> | null = null, body: unknown = null;
if (who) { if (!/^(mustard|navy|mavka-(mustard|navy)|controller|switchman)$/.test(who)) { if (!await model(who)) missing.push(who); } else missing.push(...await preloadArt([who.split('-')[0]!])); const as = ask.has('as') ? num('as', 0) : undefined; if (as) await (who.startsWith('mavka-') ? doubleModel : humanModel)(who.split('-').pop() as 'navy', as); const a = who === 'mustard' || who === 'navy' ? createPartner(who, as) : who.startsWith('mavka-') ? createMavka(who.slice(6) as 'navy', as) : createMonster(who); a.root.position.copy(vec('stand', '0,0,0')); a.root.rotation.y = num('yaw', 0); world.add(a.root); engine.reflects(a.root); await new Promise((r) => setTimeout(r, 50)); const hold = ask.get('hold'); if (hold && 'setItem' in a) { missing.push(...await preloadArt([hold])); a.setItem(hold); } a.setState(anim, num('v', 0)); if (ask.has('gift') && 'hero' in a) a.hero?.(num('gift', 1)); body = a; (a as MonsterView).mark?.(num('state', 0), num('value', 0)); const see = ask.get('look'); if (see && !('setItem' in a && /^(mustard|navy)$/.test(who))) (a as MonsterView).look(vec('look', see)); live.push(a); }
if (hands !== null) { const list = hands.split(',').filter(Boolean); missing.push(...await preloadArt(['hands', ...list])); const h = createHands((ask.get('jacket') ?? undefined) as 'navy' | undefined); h.setItem(list[0] ?? null); engine.hold(h.root); hand = h; await new Promise((r) => setTimeout(r, 50)); h.setState(anim, 0); live.push(h); }
if (item) { missing.push(...await preloadArt([item])); const p = createProp(item); if (ask.has('level')) p.setLevel(num('level', 1)); if (ask.has('hurt')) p.setDamage(1); if (ask.has('state')) p.setState?.(num('state', 0)); p.root.position.copy(vec('stand', '0,0,0')); p.root.rotation.y = num('yaw', 0); world.add(p.root); engine.reflects(p.root); }
if (ask.has('torch')) engine.light({ kind: 'spot', pos: new Vector3(-0.22, -0.18, -0.1), dir: new Vector3(0.03, -0.02, -1), parent: camera, color: 0xfff0d2, intensity: 40, range: 30, angle: 0.44, soft: 0.6, key: 1 });
let left = T; engine.add({ update(dt) { const d = ask.has('live') ? dt : Math.min(left, 1 / 30); left -= d; train?.update(d); for (const a of live) a.update(d, 0); updateArt(dt, camera); } });
(globalThis as Record<string, unknown>).karpaty = { engine, hand, body }; await engine.start();
if (ask.has('exp')) engine.mood.exposure = num('exp', 1);
const s = engine.stats; setTimeout(() => { if (missing.length || !ask.has('still')) say.textContent = `${missing.length ? `нет файлов: ${missing.join(', ')}\n` : ''}вызовов ${s.calls}, ${(s.tris / 1000).toFixed(1)} тыс., ${s.mb.toFixed(0)} МБ`; document.documentElement.dataset.ready = '1'; }, 900);
