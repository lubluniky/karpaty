import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Group, PerspectiveCamera, Scene, Vector3, type WebGLRenderer } from 'three';
import { density, deviceOf } from './level.ts';
import { Lighting } from './light.ts';
import { near, Picker, rank, type Lit } from './lights.ts';
import { Governor } from './governor.ts';
import type { Light } from './types.ts';

const lit = (x: number, more: Partial<Light> = {}): Lit => { const pos = new Vector3(x, 0, 0); return { l: { kind: 'point', pos, color: 0xffffff, intensity: 10, range: 10, ...more }, pos, dir: new Vector3(0, 0, 1), s: 0 }; };
const on = (p: Picker) => p.slots.filter((s) => s.src && s.fade > 0.99).map((s) => s.src!.pos.x).sort((a, b) => a - b);
const run = (p: Picker, list: Lit[], at: Vector3, sec: number, skip: Lit | null = null) => { for (let t = 0; t < sec; t += 1 / 60) p.update(1 / 60, list, at, t, skip); };
const row = (n: number, step = 10) => Array.from({ length: n }, (_, i) => lit(i * step));

test('горят три ближайших из двадцати', () => {
  const p = new Picker(3, 'point', near); run(p, row(20), new Vector3(), 2);
  assert.deepEqual(on(p), [0, 10, 20]);
});
test('идём мимо огней: яркость меняется плавно, ламп всегда поровну', () => {
  const p = new Picker(3, 'point', near), at = new Vector3(), list = row(20); run(p, list, at, 2);
  const was = p.slots.map((s) => s.power);
  for (let t = 0; t < 40; t += 1 / 60) {
    at.x = t * 4.5; p.update(1 / 60, list, at, t, null);
    p.slots.forEach((s, i) => { assert.ok(Math.abs(s.power - was[i]!) < 1, `скачок ${was[i]} → ${s.power}`); was[i] = s.power; });
    assert.equal(p.slots.length, 3);
  }
  assert.ok(on(p).includes(180), String(on(p)));
});
test('на границе двух огней не мигает', () => {
  const p = new Picker(3, 'point', near), at = new Vector3(), list = [lit(-1, { intensity: 50 }), lit(1, { intensity: 50 }), lit(-20), lit(20)];
  run(p, list, at, 2); const held = p.slots.map((s) => s.src);
  for (let i = 0; i < 600; i++) { at.x = Math.sin(i * 0.3) * 0.8; p.update(1 / 60, list, at, i / 60, null); }
  assert.deepEqual(p.slots.map((s) => s.src), held);
});
test('погашенный огонь угасает, а не пропадает', () => {
  const p = new Picker(3, 'point', near), a = lit(3, { intensity: 60 }), at = new Vector3(); run(p, [a], at, 2);
  p.drop(a); p.update(1 / 60, [], at, 2, null);
  assert.ok(p.slots.some((s) => s.power > 20), 'погас мгновенно');
  run(p, [], at, 1); assert.ok(p.slots.every((s) => s.power === 0));
});
test('в кабине тень переходит к прожектору, фонарь не гаснет', () => {
  const key = new Picker(1, 'spot', rank), rest = new Picker(2, 'spot', near), at = new Vector3();
  const mine = lit(0, { kind: 'spot', key: 1 }), train = lit(1, { kind: 'spot', key: 0, intensity: 90 }), mate = lit(4, { kind: 'spot' }), list = [mine, train, mate];
  let low = 1e9;
  const step = (sec: number) => { for (let t = 0; t < sec; t += 1 / 60) { key.update(1 / 60, list, at, t, null); rest.update(1 / 60, list, at, t, key.best && key.slots[0]!.src === key.best ? key.best : null); low = Math.min(low, [...key.slots, ...rest.slots].filter((s) => s.src === mine).reduce((a, s) => a + s.power, 0)); } };
  step(2); assert.equal(key.slots[0]!.src, mine); assert.deepEqual(new Set(rest.slots.map((s) => s.src)), new Set([train, mate]));
  low = 1e9; train.l.key = 2; step(2);
  assert.equal(key.slots[0]!.src, train); assert.deepEqual(new Set(rest.slots.map((s) => s.src)), new Set([mine, mate]));
});

/** Железо, которому нужно load секунд на кадр полного разрешения; экран показывает кадр только по удару 60 Гц. */
function play(g: Governor, load: (t: number) => number, sec: number, js = 0.002) {
  const log: { t: number; scale: number; wish: string }[] = []; let t = 0;
  while (t < sec) { const need = Math.max(js, load(t) * g.scale * g.scale), dt = Math.ceil(need * 60 - 0.02) / 60; t += dt; const wish = g.push(dt, js); if (wish !== 'none') log.push({ t, scale: g.scale, wish }); }
  return log;
}
test('запас есть: поднимается до полного и просит качество выше', () => {
  const g = new Governor(), log = play(g, () => 0.008, 60);
  assert.equal(g.scale, 1); assert.ok(log.some((l) => l.wish === 'higher')); assert.ok(!log.some((l) => l.wish === 'lower'));
});
test('перегруз: за две с половиной секунды находит посильную долю', () => {
  const g = new Governor(); g.scale = 1; play(g, () => 0.028, 2.5);
  assert.ok(0.028 * g.scale ** 2 < 0.0172, `доля ${g.scale}`);
});
test('на пределе не дёргается: за десять минут смен всё меньше', () => {
  const g = new Governor(), log = play(g, () => 0.021, 600).filter((l) => l.wish === 'scale'), late = log.filter((l) => l.t > 300).length;
  assert.ok(late <= 8, `во второй половине ${late} смен, всего ${log.length}`);
});
test('тормозит скрипт: ни плотность, ни качество не падают', () => {
  const log = play(new Governor(), () => 0.005, 60, 0.02);
  assert.deepEqual(log, []);
});
/** То же, но с замером видеокарты; hold — чем ещё занят кадр: загрузка, соседняя вкладка, экономия. */
function clocked(g: Governor, gpu: (t: number) => number, sec: number, hold: (t: number) => number = () => 0, js = 0.004) {
  const log: { t: number; scale: number; wish: string }[] = []; let t = 0, i = 0;
  while (t < sec) {
    const need = gpu(t) * g.scale * g.scale, dt = Math.ceil(Math.max(js, need, hold(t)) * 60 - 0.02) / 60; t += dt;
    if (++i % 5 === 0) { const late = Math.max(0.0005, need - 0.002); g.gpu(Math.floor(late / 0.002) * 0.002, Math.ceil(late / 0.002) * 0.002 + 0.001); }
    const wish = g.push(dt, js); if (wish !== 'none') log.push({ t, scale: g.scale, wish });
  }
  return log;
}
test('заминка 150 мс раз в десять секунд: плотность полная', () => {
  let next = 10; const g = new Governor(), log = clocked(g, () => 0.006, 180, (t) => { if (t < next) return 0; next += 10; return 0.15; });
  assert.equal(g.scale, 1); assert.ok(log.every((l) => l.wish !== 'lower') && log.filter((l) => l.wish === 'scale').length <= 2, JSON.stringify(log));
});
test('видеокарта свободна, кадры держит чужое: скрипт 25 мс, экономия 30 кадров', () => {
  for (const [hold, js] of [[0, 0.025], [1 / 30, 0.004]] as const) { const g = new Governor(); clocked(g, () => 0.006, 20, () => hold, js); assert.equal(g.scale, 1, `${hold} ${js}`); }
});
test('тяжёлая сцена прошла: плотность вернулась за десять секунд', () => {
  const g = new Governor(), low: number[] = []; clocked(g, (t) => (t < 30 ? 0.03 : 0.006), 30); low.push(g.scale); clocked(g, () => 0.006, 10);
  assert.ok(low[0]! < 0.78, `в тяжёлой ${low[0]}`); assert.equal(g.scale, 1);
});
test('видеокарта на пределе: с замером тоже не дёргается', () => {
  for (const load of [0.017, 0.019, 0.021, 0.024]) {
    const g = new Governor(), log = clocked(g, () => load, 600).filter((l) => l.wish === 'scale'), late = log.filter((l) => l.t > 300).length;
    assert.ok(late <= 8, `${load}: во второй половине ${late}, всего ${log.length}`); assert.ok(load * g.scale ** 2 < 0.0195, `${load}: доля ${g.scale}`);
  }
});
test('дно: просит качество ниже', () => {
  const g = new Governor(), log = play(g, () => 0.09, 6);
  assert.ok(log.some((l) => l.wish === 'lower')); assert.ok(g.scale >= g.floor - 1e-9);
});
test('одиночная заминка ничего не меняет', () => {
  const g = new Governor(); g.scale = 1;
  for (let i = 0; i < 300; i++) assert.equal(g.push(i % 100 === 50 ? 0.4 : 1 / 60, 0.002), 'none');
});

test('в кабине топка и лампа горят всегда: вагон и огни станции их места не отбирают', () => {
  const scene = new Scene(), cam = new PerspectiveCamera(), cab = new Group(), car = new Group(), L = new Lighting({ shadowMap: {} } as WebGLRenderer, scene); car.position.z = -9; scene.add(cam, cab, car);
  const c = () => new Color(1, 1, 1), mood = { sky: c(), ground: c(), ambient: 1, moon: c(), moonPower: 1, fogLow: 0, fogAll: 0, fogHeight: 1, beams: 1, exposure: 1 };
  L.addRoom({ object: cab, min: new Vector3(-1.2, 0.9, -3.4), max: new Vector3(1.2, 3.5, -0.9), sky: c(), ground: c(), power: 1 });
  const own = [new Vector3(0, 3.15, -2), new Vector3(0, 1.64, -1.05)]; L.add({ kind: 'point', pos: own[0]!, color: 1, intensity: 4, range: 6, parent: cab }); L.add({ kind: 'point', pos: own[1]!, color: 2, intensity: 2.4, range: 5, parent: cab });
  for (const z of [2, -2]) L.add({ kind: 'point', pos: new Vector3(0, 3.2, z), color: 3, intensity: 4, range: 6, parent: car });
  for (const x of [4, -4, 6]) L.add({ kind: 'point', pos: new Vector3(x, 3, 8), color: 4, intensity: 8, range: 24 });
  cam.position.set(0.6, 2.67, -1.86); cam.updateMatrixWorld(); scene.updateMatrixWorld(true); for (let i = 0; i < 180; i++) L.update(1 / 60, cam, new Vector3(), i / 60, mood);
  const lit = scene.children.filter((o) => (o as { isPointLight?: boolean }).isPointLight).map((o) => (o as unknown as { color: Color }).color.getHex()); assert.ok(lit.includes(1) && lit.includes(2), `горят ${lit.join(' ')}`);
});

// Остаток — дробные числа, которые V8 сам кладёт в кучу; новых объектов нет.
test('мусора в кадре нет: 24 огня и 5 помещений', () => {
  const scene = new Scene(), cam = new PerspectiveCamera(), car = new Group(), at = new Vector3(), L = new Lighting({ shadowMap: {} } as WebGLRenderer, scene);
  scene.add(cam, car);
  const g = L.glow('car1'), c = () => new Color(1, 1, 1);
  for (let i = 0; i < 24; i++) L.add({ kind: i % 3 ? 'point' : 'spot', pos: new Vector3(i * 4, 2, 0), dir: new Vector3(0, 0, 1), color: 0xffaa66, intensity: 10, range: 12, key: i === 0 ? 1 : 0, glow: g, flicker: 0.3, ...(i % 2 ? { parent: car } : {}) });
  for (let i = 0; i < 5; i++) L.addRoom({ object: car, min: new Vector3(i * 9, 0, 0), max: new Vector3(i * 9 + 8, 3, 3), sky: c(), ground: c(), power: 1, glow: g });
  const mood = { sky: c(), ground: c(), ambient: 1, moon: c(), moonPower: 1, fogLow: 0, fogAll: 0, fogHeight: 1, beams: 1, exposure: 1 };
  const step = (n: number) => { for (let i = 0; i < n; i++) { cam.position.x = (i * 0.05) % 90; cam.updateMatrixWorld(); L.update(1 / 60, cam, at, i / 60, mood); } };
  step(20000); let least = 1e9;
  // Сборщик может вмешаться, поэтому берём лучший из нескольких прогонов.
  for (let k = 0; k < 6; k++) { const a = process.memoryUsage().heapUsed; step(2000); const b = process.memoryUsage().heapUsed; if (b >= a) least = Math.min(least, (b - a) / 2000); }
  assert.ok(least < 400, `${least.toFixed(0)} байт на кадр`); console.log(`мусор света: ${least.toFixed(1)} байт на кадр`);
});

test('плотность high: iPad 1,7, MacBook 2,0, iPhone 1,75; mid и low на iPad и MacBook прежние', () => {
  const pad = deviceOf(834, true), desk = deviceOf(900, false), phone = deviceOf(420, true);
  assert.deepEqual([pad, desk, phone].map((d) => density('high', d)), [1.7, 2, 1.75]);
  assert.deepEqual([pad, desk, phone].map((d) => density('mid', d)), [1.6, 1.6, 1.5]);
  assert.deepEqual([pad, desk, phone].map((d) => density('low', d)), [1.3, 1.3, 1.25]);
});
test('лампа с key в руке обходит плафоны и светит через четверть секунды, а место возвращает без скачка', () => {
  const p = new Picker(3, 'point', near), at = new Vector3(), list = [lit(-1, { intensity: 15 }), lit(1, { intensity: 15 }), lit(2, { intensity: 15 })]; run(p, list, at, 2);
  const gift = lit(0.5, { intensity: 4, key: 4 }), was = p.slots.map((s) => s.power); let jump = 0; const step = (sec: number) => { for (let t = 0; t < sec; t += 1 / 60) { p.update(1 / 60, list, at, t, null); p.slots.forEach((s, i) => { jump = Math.max(jump, Math.abs(s.power - was[i]!)); was[i] = s.power; }); } };
  list.push(gift); step(0.27); assert.ok(p.slots.some((s) => s.src === gift && s.fade > 0.95), 'вещь не дождалась места'); assert.ok(jump < 4, `скачок ${jump}`);
  list.pop(); step(1); assert.equal(on(p).length, 3); assert.ok(!p.slots.some((s) => s.src === gift));
});
