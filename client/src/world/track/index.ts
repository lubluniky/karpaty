/**
 * Узкоколейка 0,76: насыпь, шпалы, рельсы, стыки, щебень. Звено 4 м одно на весь путь, вершинный шейдер гнёт его по кривой railAt,
 * поэтому грузить на ходу нечего: каждый кадр собирается список видимых звеньев. Договор: createTrack(d) → Track.
 */
import { DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, Matrix4, Mesh, MeshStandardMaterial, Sphere, Vector3, type InstancedBufferGeometry } from 'three';
import type { Engine, System } from '../../engine/types.ts';
import { nearestS, railAt, RAIL_STEP, TILE, type RailPose, type WorldData } from '../data.ts';
import { ground } from '../ground.ts';
import { FRAG, FRAG_MAP, FRAG_NORMAL, FRAG_WET, VERT, wetUniforms } from './glsl.ts';
import { link, rubble } from './shape.ts';

export { GAUGE } from './shape.ts';
export interface Track extends System { readonly root: Group; readonly material: MeshStandardMaterial; /** своё в прошлом кадре */ readonly stats: { calls: number; tris: number } }

/** До скольких метров какая подробность. Камни кончаются плавно, поэтому у них две границы. */
const NEAR = 5, MID = 26, FAR = 160, STONES = 6, BOULDERS = 13;

interface Batch { geo: InstancedBufferGeometry; m: Mesh; a: InstancedBufferAttribute[]; n: number }

export function createTrack(d: WorldData): Track {
  const root = new Group(), g = ground(), n = d.rail.length / 3 - 1; root.name = 'track';
  const A = new Float64Array((n + 1) * 5), pose: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, bare = new Uint8Array(n);
  for (let i = 0; i <= n; i++) { railAt(d.rail, i * RAIL_STEP, pose); A.set([pose.x, pose.y, pose.z, pose.yaw, pose.grade], i * 5); }
  // На мостиках щебня нет, шпалы лежат на балках.
  for (const [k, p] of Object.entries(d.points)) if (k.startsWith('bridge') && p.s !== undefined) for (let i = Math.max(0, Math.floor((p.s - p.r) / RAIL_STEP)); i < Math.min(n, (p.s + p.r) / RAIL_STEP); i++) bare[i] = 1;

  const uniforms = { tGround: g.color, tGroundN: g.normal, kEye: { value: new Vector3() }, kPix: { value: 0.0016 }, ...wetUniforms };
  const material = new MeshStandardMaterial({ color: 0xffffff });
  material.customProgramCacheKey = () => 'kintseva-track';
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float kTime, kPix;\n${VERT}`)
      .replace('#include <beginnormal_vertex>', 'vec3 bentN; vec3 transformed = bend(bentN); vec3 objectNormal = bentN;').replace('#include <begin_vertex>', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <map_fragment>', FRAG_MAP).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kMetal;')
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL).replace('#include <emissivemap_fragment>', FRAG_WET);
  };

  const batch = (name: string, geo: InstancedBufferGeometry, cap: number): Batch => {
    const a = ['aA', 'aB', 'aC', 'aD'].map((k) => { const q = new InstancedBufferAttribute(new Float32Array(cap * 4), 4); q.setUsage(DynamicDrawUsage); geo.setAttribute(k, q); return q; }), m = new Mesh(geo, material);
    m.name = name; m.frustumCulled = false; m.receiveShadow = true; root.add(m); geo.instanceCount = 0; return { geo, m, a, n: 0 };
  };
  const links = ([0, 1, 2] as const).map((l) => batch(`track-${l}`, link(l), Math.ceil(FAR * 2 / RAIL_STEP) + 4)), small = batch('track-stones', rubble(false), 40), large = batch('track-boulders', rubble(true), 80), all = [...links, small, large];
  const frustum = new Frustum(), vp = new Matrix4(), inv = new Matrix4(), eye = new Vector3(), ball = new Sphere(new Vector3(), 3.6);
  let bx = 0, bz = 0;
  /** Добавить звено i; для камней cell — метр внутри него, near…far — где они тают. */
  const put = (q: Batch, i: number, cell: number, near: number, far: number) => {
    const o = q.n++ * 4, j = i * 5, a = q.a[0]!.array, b = q.a[1]!.array, c = q.a[2]!.array, e = q.a[3]!.array;
    a[o] = A[j]! - bx; a[o + 1] = A[j + 1]!; a[o + 2] = A[j + 2]! - bz; a[o + 3] = A[j + 3]!;
    b[o] = A[j + 5]! - bx; b[o + 1] = A[j + 6]!; b[o + 2] = A[j + 7]! - bz; b[o + 3] = A[j + 8]!;
    c[o] = i; c[o + 1] = A[j + 4]!; c[o + 2] = A[j + 9]!; c[o + 3] = bare[i]!; e[o] = cell; e[o + 1] = near; e[o + 2] = far; e[o + 3] = 0;
  };
  const stats = { calls: 0, tris: 0 };
  return {
    root, material, stats,
    async init(e) { ((e as { world?: Group }).world ?? e.scene).add(root); await g.load(Math.min(8, e.renderer.capabilities.getMaxAnisotropy()), e.renderer); },
    update(_dt: number, e: Engine) {
      // Всё считаем в осях родителя: движок сдвигает мир, а песочница может его и повернуть.
      const c = e.camera, home = root.parent; if (!home) return;
      c.updateMatrixWorld(); home.updateWorldMatrix(true, false); inv.copy(home.matrixWorld).invert(); eye.setFromMatrixPosition(c.matrixWorld).applyMatrix4(inv);
      vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).multiply(home.matrixWorld); frustum.setFromProjectionMatrix(vp);
      bx = Math.round(eye.x / TILE) * TILE; bz = Math.round(eye.z / TILE) * TILE; root.position.set(bx, 0, bz); root.updateMatrixWorld(true);
      uniforms.kEye.value.set(eye.x - bx, eye.y, eye.z - bz); uniforms.kPix.value = 1.1 / (c.projectionMatrix.elements[5]! * Math.max(300, e.renderer.domElement.height) * 0.5);
      const s = nearestS(d.rail, eye.x, eye.z), i0 = Math.max(0, Math.floor((s - FAR) / RAIL_STEP)), i1 = Math.min(n - 1, Math.floor((s + FAR) / RAIL_STEP));
      for (const q of all) q.n = 0;
      for (let i = i0; i <= i1; i++) {
        const j = i * 5; ball.center.set((A[j]! + A[j + 5]!) / 2, A[j + 1]!, (A[j + 2]! + A[j + 7]!) / 2); if (!frustum.intersectsSphere(ball)) continue;
        const far = Math.max(0, Math.hypot(ball.center.x - eye.x, ball.center.y - eye.y, ball.center.z - eye.z) - 2);
        put(links[far < NEAR ? 0 : far < MID ? 1 : 2]!, i, 0, 0, 0);
        if (far < BOULDERS) for (let k = 0; k < 4; k++) {
          const t = (k + 0.5) / 4, x = A[j]! + (A[j + 5]! - A[j]!) * t - eye.x, y = A[j + 1]! - eye.y, z = A[j + 2]! + (A[j + 7]! - A[j + 2]!) * t - eye.z, m = Math.sqrt(x * x + y * y + z * z);
          if (m < STONES + 0.6) put(small, i, k, STONES - 2.5, STONES + 1); else if (m < BOULDERS) put(large, i, k, BOULDERS - 6, BOULDERS + 1);
        }
      }
      stats.calls = stats.tris = 0;
      for (const q of all) { if (q.n) { stats.calls++; stats.tris += q.n * q.geo.index!.count / 3; } q.geo.instanceCount = q.n; q.m.visible = q.n > 0; if (q.n) for (let k = 0; k < 4; k++) q.a[k]!.needsUpdate = true; }
    },
    dispose() { root.removeFromParent(); for (const q of all) q.geo.dispose(); material.dispose(); },
  };
}
