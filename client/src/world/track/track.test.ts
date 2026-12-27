import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Group, InstancedMesh, Mesh, PerspectiveCamera, type BufferGeometry, type InstancedBufferAttribute } from 'three';
import type { Engine } from '../../engine/types.ts';
import { fakeWorld, parseWorld, railAt, railLength, type RailPose, type WorldData, type WorldFile } from '../data.ts';
import { createTrack } from './index.ts';
import { MAKE, STAND } from './kit.ts';
import { away, lever, through } from './siding.ts';

// Цифры пикетов рисуются на canvas: в node хватает пустышки.
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => undefined, set: () => true }) }) };
globalThis.fetch = () => new Promise(() => { /* текстур в node нет */ });

const CALLS = 12, TRIS = 40_000, file = (n: number, e: string) => new URL(`../../../../assets/world/ch${n}.${e}`, import.meta.url);
const real = (n: number): WorldData => { const b = readFileSync(file(n, 'bin')); return parseWorld(JSON.parse(readFileSync(file(n, 'json'), 'utf8')) as WorldFile, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const chapters = [1, 2, 3, 4, 5].filter((n) => existsSync(file(n, 'json')) && existsSync(file(n, 'bin')));

function setup(d: WorldData) {
  const track = createTrack(d), world = new Group(), camera = new PerspectiveCamera(60, 1194 / 834, 0.05, 400), pose: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 };
  world.add(track.root); camera.rotation.order = 'YXZ'; const e = { camera, renderer: { domElement: { height: 1668 } } } as unknown as Engine;
  /** Кадр: место, вбок, вверх, поворот от хода, наклон. */
  const look = (s: number, x: number, up: number, yaw: number, pitch: number, dt = 1 / 60) => { railAt(d.rail, s, pose); camera.position.set(pose.x + Math.cos(pose.yaw) * x, pose.y + up, pose.z - Math.sin(pose.yaw) * x); camera.rotation.set(pitch, pose.yaw + yaw + Math.PI, 0); track.update!(dt, e); };
  return { track, look };
}
/** Всё, что могло бы завестись на ходу: объекты сцены, геометрия, массивы на видеокарту. */
function things(root: Group): unknown[] {
  const all: unknown[] = []; root.traverse((o) => { all.push(o); const m = o as Mesh; if (!m.isMesh) return; const g = m.geometry as BufferGeometry; all.push(g, m.material, g.index?.array); for (const a of Object.values(g.attributes)) all.push(a, (a as InstancedBufferAttribute).array); if (o instanceof InstancedMesh) all.push(o.instanceMatrix.array); });
  return all;
}

for (const n of chapters) {
  test(`глава ${n}: весь путь укладывается в ${CALLS} вызовов и ${TRIS} треугольников`, (t) => {
    const d = real(n), { track, look } = setup(d), L = railLength(d.rail), top = { calls: 0, tris: 0, at: '' };
    for (let s = 2; s < L - 2; s += 3) for (const [x, up, yaw, pitch] of [[0.1, 1.73, 0, -0.23], [0.1, 1.73, Math.PI, -0.23], [-0.62, 2.67, 0, -0.14], [4.2, 0.9, -1.08, -0.09]] as const) {
      look(s, x, up, yaw, pitch); const { calls, tris } = track.stats; if (tris > top.tris) { top.tris = tris; top.at = `s=${s} x=${x} yaw=${yaw.toFixed(1)}`; } top.calls = Math.max(top.calls, calls);
    }
    t.diagnostic(`худшее: ${top.calls} вызовов, ${top.tris} треугольников (${top.at})`); assert.ok(top.calls <= CALLS && top.tris <= TRIS, JSON.stringify(top));
  });
  test(`глава ${n}: проезд 600 м на 14 м/с не заводит ни одного объекта`, (t) => {
    const d = real(n), { track, look } = setup(d), from = Math.min(400, railLength(d.rail) - 610), run = (a: number, b: number) => { let worst = 0; for (let s = a; s < b; s += 14 / 60) { const q = performance.now(); look(s, -0.62, 2.67, 0, -0.14); worst = Math.max(worst, performance.now() - q); } return worst; };
    run(from, from + 60); const before = things(track.root), time = performance.now(), worst = run(from, from + 600), mean = (performance.now() - time) / (600 * 60 / 14), after = things(track.root);
    assert.equal(after.length, before.length); for (let i = 0; i < before.length; i++) assert.ok(before[i] === after[i], `подменён объект ${i}`);
    t.diagnostic(`update в среднем ${mean.toFixed(3)} мс, худший кадр ${worst.toFixed(2)} мс`); assert.ok(mean < 1, `медленно: ${mean} мс`);
  });
}

test('стрелка и семафор переходят за секунду и меняют цвет огня', () => {
  const d = fakeWorld(), at = (s: number, x: number) => { const p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }; railAt(d.rail, s, p); return { x: p.x + Math.cos(p.yaw) * x, z: p.z - Math.sin(p.yaw) * x, yaw: p.yaw, r: 2, s }; };
  d.points['switch1'] = at(40, 1); d.points['semaphore1'] = at(60, 0); const { track, look } = setup(d), lights: { color: number }[] = [];
  void Promise.resolve(track.init!({ world: new Group(), light: (l: { color: number }) => lights.push(l), renderer: { capabilities: { getMaxAnisotropy: () => 1 } } } as unknown as Engine)).catch(() => { /* текстур в node нет */ });
  const red = () => lights.map((l) => l.color === 0xff1c0a); assert.deepEqual(red(), [true, false, true]); // семафор закрыт, стрелка прямо, упор
  track.setSwitch('switch1', 1); track.setSignal('semaphore1', true); for (let i = 0; i < 60; i++) look(20, 0, 1.7, 0, 0); assert.deepEqual(red(), [false, true, true]);
  track.setSwitch('switch1', 0.3); for (let i = 0; i < 60; i++) look(20, 0, 1.7, 0, 0); assert.deepEqual(red(), [false, true, true]); // рукоять не довели
  track.setSwitch('switch1', 0); for (let i = 0; i < 60; i++) look(20, 0, 1.7, 0, 0); assert.deepEqual(red(), [false, false, true]);
});

test('устройства у пути стоят вне габарита поезда', () => {
  // Полуширина вагона 1,25 м, борта в модели шире; берём 1,6 м от шпал до крыши. Второе число — где предмет стоит от оси.
  for (const [kind, off] of [['stand', 0], ['dwarf', 0], ['semaphore', -2.35], ['picket', -1.95], ['crossing', 0]] as const) for (const state of [0, 0.5, 1]) {
    const g = MAKE[kind](), p = g.getAttribute('position'), a = g.getAttribute('aPart');
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i); if (a.getX(i) > 2.5) { const t = a.getW(i) * state, u = x - a.getY(i), v = y - a.getZ(i); x = a.getY(i) + u * Math.cos(t) - v * Math.sin(t); y = a.getZ(i) + u * Math.sin(t) + v * Math.cos(t); }
      assert.ok(Math.abs(x + off) >= 1.6 || y < 0.05 || y > 3.7, `${kind}, ход ${state}: x=${(x + off).toFixed(2)} y=${y.toFixed(2)}`);
    }
  }
  assert.ok(STAND.x >= 1.9);
});

test('остряки идут за рукоятью: State вещи switch', () => {
  assert.deepEqual([0, 1, 1 | 40 << 8, 1 | 100 << 8, 2].map(lever), [0, 1, 0.6, 0, 0]);
});

test('ветвь гладкая, проходит через свои точки и отходит от нуля', () => {
  const o = through([[0, 0], [14, 1.2], [28, 4.6], [46, 10.5, 0.331]]); for (const [u, w] of [[0, 0], [14, 1.2], [28, 4.6], [46, 10.5]] as const) assert.ok(Math.abs(o(u) - w) < 1e-6);
  for (const f of [o, away]) for (let u = 0.5; u < 60; u += 0.5) { assert.ok(f(u) >= f(u - 0.5) - 1e-9); assert.ok(Math.abs(f(u + 0.5) - 2 * f(u) + f(u - 0.5)) < 0.25 / 40, `излом на ${u}`); }
});
