/** Лес forge-2-flora в кадре K1: ели, молодняк, папоротник, валежник на рельефе landY. Вызов: const forest = await createWoods(r, scene, cam, beam); в кадре — forest.update(1 / 60, время). */
import { Color, type PerspectiveCamera, type Scene, type SpotLight, type WebGLRenderer } from 'three';
import { shared } from '../../src/engine/shared.ts';
import type { Engine } from '../../src/engine/types.ts';
import { EDGE, fakeWorld, TILE, type WorldData } from '../../src/world/data.ts';
import { createFlora, EDGY } from '../../src/world/flora/index.ts';
import { tint } from '../../src/world/flora/material.ts';
import { rng } from './geo.ts';
import { landY, track } from './world.ts';

const TYPES = ['spruce', 'sapling', 'rock', 'log', 'stump', 'deadwood', 'fern'], ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function plan(): WorldData {
  const w = fakeWorld(3), r = rng(31), o: number[][] = [], side = (x: number, s: number) => Math.abs(x - track(s)), put = (t: number, x: number, s: number, k: number, v = (r() * 12) | 0) => o.push([t, v, x, -s, r() * 6.283, k]);
  const far = (x: number, s: number, d: number, t: number[]) => o.every((q) => !t.includes(q[0]!) || Math.hypot(q[2]! - x, -q[3]! - s) > d);
  // край просеки: у самых рельсов крона с шести метров (не лезет в луч), дальше ярусы почти от земли; каждая пятая остаётся голой, в глубине голые все
  const edge = (x: number, s: number) => { const v = (r() * 12) | 0, m = side(x, s); return m > 12 || r() < 0.18 ? v : EDGY + (m < 3.6 ? 1 : 0); };
  // первые стволы расставлены руками: они режут луч и держат края кадра
  for (const q of [[-2.75, 9.5], [2.9, 11.5], [-3.3, 16.5], [3.1, 19.5], [-2.9, 23.5], [2.75, 27.5], [-4.6, 13], [4.8, 15], [3.6, 33], [1.9, 38], [-3.6, 30], [4.4, 24.5], [0.9, 47], [3.2, 43]] as const) put(0, q[0], q[1], 0.78 + r() * 0.3, EDGY + (Math.abs(q[0]) < 3.6 ? 1 : 0));
  // дальше группами: старая ель, вокруг неё свои, между группами прогалины с молодняком
  for (let g = 0; g < 46; g++) {
    const s = 5 + r() * 100, x = track(s) + (r() < 0.5 ? -1 : 1) * (4.6 + r() ** 1.5 * 42), n = 3 + ((r() * 6) | 0);
    for (let k = 0; k < n; k++) { const a = r() * 6.28, d = r() * 4.6, X = x + Math.cos(a) * d, Z = s + Math.sin(a) * d; if (Z > 0 && side(X, Z) > 3.7 && far(X, Z, (side(X, Z) < 12 ? 2.3 : 1.15) + r() * 0.9, [0])) put(0, X, Z, 0.7 + r() * 0.5, edge(X, Z)); }
    for (let k = 0; k < 3; k++) { const a = r() * 6.28, d = 4 + r() * 3, X = x + Math.cos(a) * d, Z = s + Math.sin(a) * d; if (Z > 3 && side(X, Z) > 3.1 && far(X, Z, 1.3, [0, 1])) put(1, X, Z, 0.45 + r() * 0.8); }
  }
  for (let k = 0; k < 220; k++) { const s = 2 + r() * 60, x = track(s) + (r() < 0.5 ? -1 : 1) * (2.7 + r() * 18), t = [5, 5, 6, 6, 6, 2, 3, 4][(r() * 8) | 0]!; if (side(x, s) > (t === 3 ? 5.5 : 2.7) && far(x, s, t === 3 ? 3 : 0.9, [0, 1, 2, 3, 4])) put(t, x, s, t === 2 ? 0.25 + r() * 0.6 : 0.7 + r() * 0.5); }
  const z0 = -2, rows = 3, nx = 2, tiles = rows * nx; o.sort((a, b) => Math.floor(a[3]! / TILE) - Math.floor(b[3]! / TILE)); const n = o.length, E2 = EDGE * EDGE, f = (k: number) => Float32Array.from(o, (e) => e[k]!);
  Object.assign(w, { z0, rows, tiles, x0: new Int32Array(rows).fill(-1), nx: new Int32Array(rows).fill(nx), first: Int32Array.from({ length: rows + 1 }, (_, k) => k * nx), tileX: Int32Array.from({ length: tiles }, (_, t) => (t % nx - 1) * TILE), tileZ: Int32Array.from({ length: tiles }, (_, t) => (((t / nx) | 0) + z0) * TILE), heights: new Float32Array(tiles * E2), splat: new Uint8Array(tiles * E2 * 4), depth: null, nav: new Uint8Array(tiles * TILE * TILE),
    types: TYPES, radius: [0.3, 0, 0.8, 0.4, 0.4, 0, 0], count: n, objFirst: Int32Array.from({ length: rows + 1 }, (_, k) => o.filter((e) => e[3]! < (z0 + k) * TILE).length), type: Uint8Array.from(o, (e) => e[0]!), variant: Uint8Array.from(o, (e) => e[1]!), x: f(2), z: f(3), y: Float32Array.from(o, (e) => landY(e[2]!, e[3]!) - 0.04), yaw: f(4), scale: f(5), hp: new Uint32Array(n).fill(6) });
  for (let t = 0; t < tiles; t++) for (let j = 0; j < EDGE; j++) for (let i = 0; i < EDGE; i++) { const x = w.tileX[t]! + i, z = w.tileZ[t]! + j, k = t * E2 + j * EDGE + i, b = 1 - ss(2.3, 3.4, side(x, -z)), m = ss(-0.3, 0.6, Math.sin(x * 0.23 + 1) * Math.cos(z * 0.19)); w.heights[k] = landY(x, z); w.splat[k * 4] = m * (1 - b) * 255; w.splat[k * 4 + 1] = (1 - m) * (1 - b) * 255; w.splat[k * 4 + 3] = b * 255; }
  return w;
}
export async function createWoods(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, beam: SpotLight, quality = 'high') {
  const e = { renderer, scene, camera, quality } as unknown as Engine, flora = createFlora(plan()), dir = beam.target.position.clone().sub(beam.position).normalize();
  tint({ cap: new Color().setRGB(0.42, 0.38, 0.36), needle: new Color().setRGB(0.8, 0.8, 1) }); shared.uWind.value.z ||= 0.25;
  shared.uBeamPos.value[0]!.set(beam.position.x, beam.position.y, beam.position.z, 70); shared.uBeamDir.value[0]!.set(dir.x, dir.y, dir.z, Math.cos(beam.angle)); const k = beam.intensity * 0.18; shared.uBeamColor.value[0]!.set(beam.color.r * k, beam.color.g * k, beam.color.b * k, Math.cos(beam.angle * (1 - beam.penumbra))); shared.uTime.value = 5; await flora.init!(e);
  return { flora, update(dt: number, time: number) { shared.uTime.value = 5 + time; flora.update(dt, e); } };
}
