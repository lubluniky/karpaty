/** Мелочь под ногами: шишки, веточки, буковый лист. Глазу нужен знакомый размер, иначе земля — просто пятно. Клетки 4 м вокруг глаз, три вызова. */
import { BufferAttribute, DynamicDrawUsage, Frustum, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, MeshLambertMaterial, ShaderChunk, Sphere, Vector3 } from 'three';
import { shared } from '../engine/shared.ts';
import type { Engine, Quality, System } from '../engine/types.ts';
import { moonlit, type Canopy } from './canopy.ts';
import { EDGE, heightAt, NAV, cellAt, TILE, tileAt, type WorldData } from './data.ts';

const CELL = 4, RING = 7, STRIDE = 8, NEAR = 8.5, FAR = 11.5;
/** С вагона шишку не разглядеть: выше LOW мелочь тает, от HIGH не рисуется вовсе. Глаза на земле 1,6 м, на полу вагона 2,7. */
const LOW = 2.35, HIGH = 2.6;
/** n — сколько пробуем на клетку; w — охотнее всего лежит на [мох, хвоя, грязь, щебень]; размер от и до. */
const KINDS = [
  { make: cone, n: 9, w: [0.7, 1, 0.5, 0.06], s: [0.75, 1.15] }, { make: twig, n: 30, w: [0.6, 1, 0.7, 0.12], s: [0.5, 1.5] }, { make: leaf, n: 26, w: [0.55, 0.8, 0.9, 0.16], s: [0.75, 1.25] },
];
const DENSE: Record<Quality, number> = { low: 0.45, mid: 0.75, high: 1 };

/** Какую долю мелочи накрыл снег у мировой z: поверх остаётся одна из двенадцати. */
const white = (z: number) => { const v = shared.uSnowy.value; if (v.z + v.w <= 0) return 0; const t = Math.min(1, Math.max(0, (z - v.x) / (v.y - v.x))); return (v.z + (v.w - v.z) * t * t * (3 - 2 * t)) * 0.92; };

export function createLitter(d: WorldData, canopy: Canopy): System {
  const root = new Group(), uEye = { value: new Vector3() }, material = new MeshLambertMaterial({ vertexColors: true, side: 2 }); root.name = 'litter';
  material.customProgramCacheKey = () => 'kintseva-litter';
  material.onBeforeCompile = (s) => {
    s.uniforms['uEye'] = uEye;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <beginnormal_vertex>', 'mat3 lay = layDown(); vec3 objectNormal = lay * normal;')
      .replace('#include <begin_vertex>', `float gone = uEye.z * (1. - smoothstep(${NEAR.toFixed(1)}, ${FAR.toFixed(1)}, distance(iA.xz, uEye.xy))); vMoon = iB.w; vec3 transformed = iA.xyz + lay * position * (iA.w * gone);`)
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= .6 + .7 * fract(iA.w * 91.7);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMoon;').replace('#include <lights_fragment_begin>', moonlit(ShaderChunk.lights_fragment_begin, 'vMoon'));
  };
  const lists = KINDS.map((k) => {
    const geo = k.make(), arr = new Float32Array(k.n * RING * RING * STRIDE), buf = new InstancedInterleavedBuffer(arr, STRIDE); buf.setUsage(DynamicDrawUsage);
    geo.setAttribute('iA', new InterleavedBufferAttribute(buf, 4, 0)); geo.setAttribute('iB', new InterleavedBufferAttribute(buf, 4, 4)); geo.instanceCount = 0;
    const m = new Mesh(geo, material); m.frustumCulled = false; m.receiveShadow = true; m.visible = false; m.name = `litter-${k.make.name}`; root.add(m); return { geo, arr, buf, m, n: 0 };
  });
  const slots = Array.from({ length: RING * RING }, () => ({ x: NaN, z: NaN, y: 0, n: new Uint16Array(KINDS.length), data: KINDS.map((k) => new Float32Array(k.n * STRIDE)) }));
  const frustum = new Frustum(), vp = new Matrix4(), ball = new Sphere(), one = new Sphere(new Vector3(), 0.45); let quality: Quality | null = null;

  /** Одно и то же место всегда выглядит одинаково. Координаты от угла клетки. */
  function sow(s: (typeof slots)[number], cx: number, cz: number, dense: number): void {
    let q = (Math.imul(cx, 73856093) ^ Math.imul(cz, 83492791)) >>> 0; const r = () => { q = (q + 0x6d2b79f5) >>> 0; let t = Math.imul(q ^ (q >>> 15), q | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    s.x = cx; s.z = cz; s.y = heightAt(d, (cx + 0.5) * CELL, (cz + 0.5) * CELL);
    KINDS.forEach((k, u) => {
      const out = s.data[u]!; let n = 0;
      // Мелочь лежит кучками: половина ложится рядом с предыдущей.
      let px = r(), pz = r();
      for (let i = 0; i < k.n; i++) {
        const near = r() < 0.5, a = near ? px + (r() - 0.5) * 0.16 : r(), b = near ? pz + (r() - 0.5) * 0.16 : r(), keep = r(), size = r(), yaw = r(), thin = r(); px = a; pz = b;
        const x = (cx + a) * CELL, z = (cz + b) * CELL, t = tileAt(d, x, z); if (t < 0 || thin > dense || cellAt(d, d.nav, x, z) & (NAV.water | NAV.deep) || thin < white(z)) continue;
        const o = (t * EDGE * EDGE + Math.round(z - d.tileZ[t]!) * EDGE + Math.round(x - d.tileX[t]!)) * 4, w = (d.splat[o]! * k.w[0]! + d.splat[o + 1]! * k.w[1]! + d.splat[o + 2]! * k.w[2]! + d.splat[o + 3]! * k.w[3]!) / 255; if (keep > w) continue;
        const y = heightAt(d, x, z), e = n++ * STRIDE; out[e] = x - cx * CELL; out[e + 1] = y; out[e + 2] = z - cz * CELL; out[e + 3] = k.s[0]! + (k.s[1]! - k.s[0]!) * size;
        out[e + 4] = yaw * 6.283; out[e + 5] = (heightAt(d, x + 0.5, z) - y) * 2; out[e + 6] = (heightAt(d, x, z + 0.5) - y) * 2; out[e + 7] = canopy.moon(x, z);
      }
      s.n[u] = n;
    });
  }

  return {
    init(e) { e.world.add(root); },
    update(_dt: number, e: Engine) {
      const c = e.camera, o = e.origin; c.updateWorldMatrix(true, false);
      const ex = c.matrixWorld.elements[12]! + o.x, ez = c.matrixWorld.elements[14]! + o.z, bx = Math.round(ex / TILE) * TILE, bz = Math.round(ez / TILE) * TILE;
      if (quality !== e.quality) { quality = e.quality; for (const s of slots) s.x = NaN; }
      root.position.set(bx, 0, bz); const up = c.matrixWorld.elements[13]! + o.y - heightAt(d, ex, ez), near = Math.min(1, Math.max(0, (HIGH - up) / (HIGH - LOW))); uEye.value.set(ex - bx, ez - bz, near); vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); frustum.setFromProjectionMatrix(vp);
      for (const l of lists) l.n = 0;
      if (!near) { for (const l of lists) l.m.visible = false; return; }
      const x0 = Math.floor(ex / CELL) - (RING >> 1), z0 = Math.floor(ez / CELL) - (RING >> 1); let fresh = 0;
      for (let j = z0; j < z0 + RING; j++) for (let i = x0; i < x0 + RING; i++) {
        const s = slots[((j % RING) + RING) % RING * RING + ((i % RING) + RING) % RING]!;
        // Не больше четырёх новых клеток за кадр: край в 12 м и так ещё не виден.
        if (s.x !== i || s.z !== j) { if (fresh >= 4 && s.x === s.x) continue; fresh++; sow(s, i, j, DENSE[quality]); }
        ball.center.set((i + 0.5) * CELL - o.x, s.y, (j + 0.5) * CELL - o.z); ball.radius = 3.6; if (!frustum.intersectsSphere(ball)) continue; ball.radius = -3.6; const whole = frustum.intersectsSphere(ball); /* клетка в кадре целиком */
        const ax = i * CELL - bx, az = j * CELL - bz, dax = i * CELL - ex, daz = j * CELL - ez;
        for (let u = 0; u < lists.length; u++) {
          const l = lists[u]!, src = s.data[u]!, to = l.arr; let w = l.n * STRIDE;
          for (let k = 0, end = s.n[u]! * STRIDE; k < end; k += STRIDE) {
            // Дальше FAR шейдер сожмёт её в точку: на карту не отправляем.
            const dx = src[k]! + dax, dz = src[k + 2]! + daz; if (dx * dx + dz * dz >= FAR * FAR) continue;
            if (!whole) { one.center.set(i * CELL + src[k]! - o.x, src[k + 1]!, j * CELL + src[k + 2]! - o.z); if (!frustum.intersectsSphere(one)) continue; }
            to[w] = src[k]! + ax; to[w + 1] = src[k + 1]!; to[w + 2] = src[k + 2]! + az; for (let v = 3; v < STRIDE; v++) to[w + v] = src[k + v]!;
            w += STRIDE;
          }
          l.n = w / STRIDE;
        }
      }
      for (const l of lists) { l.geo.instanceCount = l.n; l.m.visible = l.n > 0; if (l.n) l.buf.needsUpdate = true; }
    },
    dispose() { root.removeFromParent(); for (const l of lists) l.geo.dispose(); material.dispose(); },
  };
}

const VERT = /* glsl */`
attribute vec4 iA, iB; uniform vec3 uEye; varying float vMoon;
// Кладём на склон: поворот вокруг своей оси, потом наклон вместе с землёй.
mat3 layDown() {
  float c = cos(iB.x), s = sin(iB.x); vec3 up = normalize(vec3(-iB.y, 1., -iB.z)), x = normalize(vec3(c, dot(vec2(c, -s), iB.yz), -s));
  return mat3(x, up, cross(x, up));
}`;

function build(p: number[], c: number[], idx: number[]): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** Еловая шишка, 13 см, лежит на боку: чешуи — зубцы по кольцам. */
function cone(): InstancedBufferGeometry {
  const p: number[] = [], c: number[] = [], idx: number[] = [], A = 8, R = [0.004, 0.015, 0.012, 0.019, 0.015, 0.02, 0.016, 0.018, 0.012, 0.012, 0.003], N = R.length;
  R.forEach((r, i) => { for (let a = 0; a < A; a++) { const w = (a + (i >> 1) * 0.5) / A * 6.283, out = i % 2; p.push((i / (N - 1) - 0.5) * 0.13, 0.016 + Math.sin(w) * r, Math.cos(w) * r); c.push(...(out ? [0.13, 0.08, 0.045] : [0.045, 0.024, 0.013])); } });
  for (let i = 0; i < N - 1; i++) for (let a = 0; a < A; a++) { const q = i * A + a, w = i * A + (a + 1) % A; idx.push(q, w, q + A, w, w + A, q + A); }
  return build(p, c, idx);
}
/** Веточка с отростком, 40 см. */
function twig(): InstancedBufferGeometry {
  const p: number[] = [], c: number[] = [], idx: number[] = [];
  const rod = (pts: number[][]) => { const o = p.length / 3; pts.forEach(([x, y, z, r], i) => { for (let a = 0; a < 3; a++) { const w = a * 2.094 + 0.5; p.push(x!, y! + Math.sin(w) * r!, z! + Math.cos(w) * r!); const k = 0.75 + 0.25 * i; c.push(0.115 * k, 0.088 * k, 0.066 * k); } if (i) for (let a = 0; a < 3; a++) { const q = o + (i - 1) * 3 + a, w = o + (i - 1) * 3 + (a + 1) % 3; idx.push(q, w, q + 3, w, w + 3, q + 3); } }); };
  rod([[-0.2, 0.007, 0, 0.0055], [-0.03, 0.016, 0.022, 0.0046], [0.09, 0.011, 0.006, 0.0036], [0.21, 0.02, 0.03, 0.0015]]); rod([[-0.02, 0.015, 0.02, 0.0034], [0.05, 0.022, 0.075, 0.0025], [0.12, 0.012, 0.1, 0.001]]);
  return build(p, c, idx);
}
/** Буковый лист, 8 см: лодочка с загнутым краем. */
function leaf(): InstancedBufferGeometry {
  const p: number[] = [], c: number[] = [], idx: number[] = [], W = [0.002, 0.02, 0.026, 0.017, 0.001];
  W.forEach((w, i) => { const x = (i / 4 - 0.5) * 0.08, lift = 0.006 + 0.014 * (i / 4 - 0.4) ** 2 * 4; for (const s of [-1, 0, 1]) { p.push(x, lift + (s ? 0.009 : 0), s * w); const k = s ? 1 : 0.55; c.push(0.115 * k, 0.058 * k, 0.026 * k); } });
  for (let i = 0; i < 4; i++) for (let a = 0; a < 2; a++) { const q = i * 3 + a; idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); }
  return build(p, c, idx);
}
