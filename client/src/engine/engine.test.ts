import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { LightPicker } from './lights.ts';
import { Governor } from './governor.ts';
import type { PointLight } from './types.ts';

const lamp = (x: number, intensity = 10, range = 10, flicker?: number): PointLight => ({ pos: new Vector3(x, 0, 0), color: 0xffffff, intensity, range, flicker });
const lit = (p: LightPicker) => p.slots.filter((s) => s.src && s.fade > 0.99).map((s) => s.src!.pos.x).sort((a, b) => a - b);
const run = (p: LightPicker, at: Vector3, sec: number, seen?: (p: LightPicker) => void) => { for (let t = 0; t < sec; t += 1 / 60) { p.update(1 / 60, at, t); seen?.(p); } };

test('горят четыре ближайших из двадцати', () => {
  const p = new LightPicker();
  for (let i = 0; i < 20; i++) p.add(lamp(i * 10));
  run(p, new Vector3(0, 0, 0), 2);
  assert.deepEqual(lit(p), [0, 10, 20, 30]);
});

test('идём мимо огней: яркость меняется плавно, ламп всегда четыре, под ногами свет есть', () => {
  const p = new LightPicker(), at = new Vector3(0, 0, 0), was = [0, 0, 0, 0];
  for (let i = 0; i < 20; i++) p.add(lamp(i * 10));
  run(p, at, 2, () => {}); p.slots.forEach((s, i) => { was[i] = s.power; });
  for (let t = 0; t < 40; t += 1 / 60) {
    at.x = t * 4.5; p.update(1 / 60, at, t);
    p.slots.forEach((s, i) => { assert.ok(Math.abs(s.power - was[i]!) < 1, `скачок ${was[i]} → ${s.power}`); was[i] = s.power; });
    assert.equal(p.slots.length, 4);
  }
  assert.ok(lit(p).includes(180), String(lit(p)));
});

test('на границе двух огней не мигает', () => {
  const p = new LightPicker(), at = new Vector3(0, 0, 0);
  for (const x of [-1, 1, 2]) p.add(lamp(x, 50));
  p.add(lamp(-20)); p.add(lamp(20));
  run(p, at, 2);
  const held = p.slots.map((s) => s.src);
  for (let i = 0; i < 600; i++) { at.x = Math.sin(i * 0.3) * 0.8; p.update(1 / 60, at, i / 60); }
  assert.deepEqual(p.slots.map((s) => s.src), held);
});

test('погашенный огонь угасает, туман остывает вместе с ним', () => {
  const p = new LightPicker(), l = lamp(3, 60, 19, 0.8), at = new Vector3();
  p.add(l); run(p, at, 2);
  assert.ok(p.fire.range > 18 && p.fire.pos.x === 3);
  p.remove(l); p.update(1 / 60, at, 2);
  assert.ok(p.slots.some((s) => s.power > 20), 'погас мгновенно');
  run(p, at, 1);
  assert.ok(p.slots.every((s) => s.power === 0)); assert.equal(p.fire.range, 0);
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
test('перегруз: за две секунды находит посильную долю', () => {
  const g = new Governor(); g.scale = 1;
  play(g, () => 0.028, 2.5);
  assert.ok(0.028 * g.scale ** 2 < 0.0172, `доля ${g.scale}`);
});
test('на пределе не дёргается: за десять минут смен всё меньше', () => {
  const g = new Governor(), log = play(g, () => 0.021, 600).filter((l) => l.wish === 'scale');
  const late = log.filter((l) => l.t > 300).length;
  assert.ok(late <= 8, `во второй половине ${late} смен, всего ${log.length}`);
});
test('тормозит скрипт: разрешение не трогает, просит качество ниже', () => {
  const g = new Governor(), log = play(g, () => 0.005, 4, 0.02);
  assert.ok(log.length && log.every((l) => l.wish === 'lower'), JSON.stringify(log));
});
test('дно: просит качество ниже', () => {
  const g = new Governor(), log = play(g, () => 0.09, 6);
  assert.ok(log.some((l) => l.wish === 'lower')); assert.ok(g.scale >= g.floor - 1e-9);
});
test('одиночная заминка ничего не меняет', () => {
  const g = new Governor(); g.scale = 1; let i = 0;
  for (; i < 300; i++) assert.equal(g.push(i % 100 === 50 ? 0.4 : 1 / 60, 0.002), 'none');
});
