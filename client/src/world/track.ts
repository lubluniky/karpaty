/**
 * Узкоколейка: щебень, шпалы, рельсы, костыли и накладки. Звено 4 м одно на весь путь, вершинный шейдер гнёт его по кривой.
 * Два вызова отрисовки: вблизи со всеми мелочами, дальше упрощённо. y = 0 у звена — верх рельса.
 */
import { BufferAttribute, DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshStandardMaterial, Sphere, Vector2, Vector3 } from 'three';
import type { Engine, System } from '../engine/types.ts';
import { nearestS, railAt, RAIL_STEP, TILE, type RailPose, type WorldData } from './data.ts';
import { ground, REPEAT } from './ground.ts';

export const GAUGE = 0.76;
/** Центр рельса от оси. */
const RAIL_X = GAUGE / 2 + 0.025, SLEEPERS = 7, NEAR = 36, FAR = 260;
const M = { stone: 0, wood: 1, steel: 2, plate: 3 };
export interface Track extends System { readonly root: Group; readonly material: MeshStandardMaterial }

export function createTrack(d: WorldData): Track {
  const root = new Group(), g = ground(), n = d.rail.length / 3 - 1, base = new Vector2(); root.name = 'track';
  const A = new Float64Array((n + 1) * 5), pose: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, bare = new Uint8Array(n);
  for (let i = 0; i <= n; i++) { railAt(d.rail, i * RAIL_STEP, pose); A.set([pose.x, pose.y, pose.z, pose.yaw, pose.grade], i * 5); }
  // На мостиках щебня нет, шпалы лежат на балках.
  for (const [k, p] of Object.entries(d.points)) if (k.startsWith('bridge') && p.s !== undefined) for (let i = Math.max(0, Math.floor((p.s - p.r) / RAIL_STEP)); i < Math.min(n, (p.s + p.r) / RAIL_STEP); i++) bare[i] = 1;

  const uniforms = { tGround: g.color, tGroundN: g.normal, uBase: { value: base } };
  const material = new MeshStandardMaterial({ color: 0xffffff });
  material.customProgramCacheKey = () => 'kintseva-track';
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <beginnormal_vertex>', 'vec3 bentN; vec3 transformed = bend(bentN); vec3 objectNormal = bentN;').replace('#include <begin_vertex>', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <map_fragment>', FRAG_MAP).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kMetal;')
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL);
  };

  const sets = [true, false].map((near) => {
    const geo = link(near), cap = Math.ceil(FAR * 2 / RAIL_STEP) + 4, mk = (name: string) => { const a = new InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(DynamicDrawUsage); geo.setAttribute(name, a); return a; };
    const a = mk('aA'), b = mk('aB'), c = mk('aC'), m = new Mesh(geo, material);
    m.name = near ? 'track-near' : 'track-far'; m.frustumCulled = false; m.receiveShadow = true; root.add(m); geo.instanceCount = 0;
    return { geo, m, a, b, c, n: 0 };
  });
  const frustum = new Frustum(), vp = new Matrix4(), ball = new Sphere(new Vector3(), 3.4);
  const put = (a: InstancedBufferAttribute, k: number, i: number) => { const q = a.array, o = k * 4, j = i * 5; q[o] = A[j]! - base.x; q[o + 1] = A[j + 1]!; q[o + 2] = A[j + 2]! - base.y; q[o + 3] = A[j + 3]!; };
  return {
    root, material,
    async init(e) { e.world.add(root); await g.load(Math.min(8, e.renderer.capabilities.getMaxAnisotropy())); },
    update(_dt: number, e: Engine) {
      const c = e.camera; c.updateWorldMatrix(true, false); vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); frustum.setFromProjectionMatrix(vp);
      const o = e.origin, ex = c.matrixWorld.elements[12]! + o.x, ez = c.matrixWorld.elements[14]! + o.z;
      base.set(Math.round(ex / TILE) * TILE, Math.round(ez / TILE) * TILE); root.position.set(base.x, 0, base.y);
      const s = nearestS(d.rail, ex, ez), i0 = Math.max(0, Math.floor((s - FAR) / RAIL_STEP)), i1 = Math.min(n - 1, Math.floor((s + FAR) / RAIL_STEP));
      sets[0]!.n = sets[1]!.n = 0;
      for (let i = i0; i <= i1; i++) {
        const j = i * 5; const mx = (A[j]! + A[j + 5]!) / 2, mz = (A[j + 2]! + A[j + 7]!) / 2; ball.center.set(mx - o.x, A[j + 1]!, mz - o.z); if (!frustum.intersectsSphere(ball)) continue;
        const q = sets[Math.hypot(mx - ex, mz - ez) < NEAR ? 0 : 1]!, k = q.n++;
        put(q.a, k, i); put(q.b, k, i + 1); const w = q.c.array, h = k * 4; w[h] = i; w[h + 1] = A[j + 4]!; w[h + 2] = A[j + 9]!; w[h + 3] = bare[i]!;
      }
      for (const q of sets) { q.geo.instanceCount = q.n; q.m.visible = q.n > 0; if (q.n) { q.a.needsUpdate = q.b.needsUpdate = q.c.needsUpdate = true; } }
    },
    dispose() { root.removeFromParent(); for (const q of sets) q.geo.dispose(); material.dispose(); },
  };
}

/** Звено: x поперёк, y вверх, z вдоль 0…4. info: материал, середина шпалы по z, номер шпалы. */
function link(near: boolean): InstancedBufferGeometry {
  const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [], X: number[] = [];
  const quad = (a: number[], b: number[], c: number[], e: number[], n: number[], uv: number[][], info: number[]) => {
    const k = P.length / 3; for (const [i, v] of [a, b, c, e].entries()) { P.push(...v); N.push(...n); U.push(...uv[i]!); I.push(...info); }
    X.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  /** Полоса вдоль пути по профилю [x, y][]: нормаль каждой грани своя, обход слева направо. */
  const strip = (prof: number[][], cuts: number, mat: number, smooth = false) => {
    let run = 0; const nr = prof.slice(1).map((b, i) => { const a = prof[i]!, dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, l = Math.hypot(dx, dy); return [-dy / l, dx / l]; });
    for (let i = 0; i < prof.length - 1; i++) {
      const a = prof[i]!, b = prof[i + 1]!, w = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!), n = nr[i]!;
      for (let j = 0; j < cuts; j++) {
        const z0 = RAIL_STEP * j / cuts, z1 = RAIL_STEP * (j + 1) / cuts, k = P.length / 3;
        quad([a[0]!, a[1]!, z0], [a[0]!, a[1]!, z1], [b[0]!, b[1]!, z1], [b[0]!, b[1]!, z0], [n[0]!, n[1]!, 0], [[run, z0], [run, z1], [run + w, z1], [run + w, z0]], [mat, 0, 0]);
        if (smooth) for (const [v, m] of [[0, nr[i - 1]], [1, nr[i - 1]], [2, nr[i + 1]], [3, nr[i + 1]]] as const) if (m) { const x = n[0]! + m[0]!, y = n[1]! + m[1]!, l = Math.hypot(x, y); N[(k + v) * 3] = x / l; N[(k + v) * 3 + 1] = y / l; }
      }
      run += w;
    }
  };
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, cut: number, info: number[]) => {
    const c = cut, t = y1 - c, X0 = x0 + c, X1 = x1 - c, Z0 = z0 + c, Z1 = z1 - c, q = Math.SQRT1_2;
    quad([X0, y1, Z0], [X0, y1, Z1], [X1, y1, Z1], [X1, y1, Z0], [0, 1, 0], [[Z0, X0], [Z1, X0], [Z1, X1], [Z0, X1]], info);
    quad([x0, y0, z1], [x1, y0, z1], [x1, t, z1], [x0, t, z1], [0, 0, 1], [[y0, x0], [y0, x1], [t, x1], [t, x0]], info);
    quad([x1, y0, z0], [x0, y0, z0], [x0, t, z0], [x1, t, z0], [0, 0, -1], [[y0, x1], [y0, x0], [t, x0], [t, x1]], info);
    quad([x1, y0, z1], [x1, y0, z0], [x1, t, z0], [x1, t, z1], [1, 0, 0], [[z1, y0], [z0, y0], [z0, t], [z1, t]], info);
    quad([x0, y0, z0], [x0, y0, z1], [x0, t, z1], [x0, t, z0], [-1, 0, 0], [[z0, y0], [z1, y0], [z1, t], [z0, t]], info);
    if (!c) return;
    quad([x0, t, z1], [x1, t, z1], [X1, y1, Z1], [X0, y1, Z1], [0, q, q], [[t, x0], [t, x1], [y1, X1], [y1, X0]], info);
    quad([x1, t, z0], [x0, t, z0], [X0, y1, Z0], [X1, y1, Z0], [0, q, -q], [[t, x1], [t, x0], [y1, X0], [y1, X1]], info);
    quad([x1, t, z1], [x1, t, z0], [X1, y1, Z0], [X1, y1, Z1], [q, q, 0], [[z1, t], [z0, t], [Z0, y1], [Z1, y1]], info);
    quad([x0, t, z0], [x0, t, z1], [X0, y1, Z1], [X0, y1, Z0], [-q, q, 0], [[z0, t], [z1, t], [Z1, y1], [Z0, y1]], info);
  };
  strip(near ? [[-2.3, -0.95], [-1.75, -0.56], [-1.32, -0.3], [-1.02, -0.19], [-0.7, -0.165], [-0.36, -0.185], [0, -0.17], [0.36, -0.185], [0.7, -0.165], [1.02, -0.19], [1.32, -0.3], [1.75, -0.56], [2.3, -0.95]] : [[-2.3, -0.95], [-1.32, -0.3], [-0.9, -0.17], [0.9, -0.17], [1.32, -0.3], [2.3, -0.95]], near ? 10 : 2, M.stone, true);
  for (let i = 0; i < SLEEPERS; i++) { const z = (i + 0.5) * RAIL_STEP / SLEEPERS, info = [M.wood, z, i + 1]; box(-0.76, 0.76, -0.26, -0.108, z - 0.105, z + 0.105, near ? 0.016 : 0, info); }
  const side = [[-0.045, -0.107], [-0.04, -0.094], [-0.007, -0.08], [-0.007, -0.032], [-0.025, -0.024], [-0.025, -0.005], [-0.018, 0]], flip = side.map(([x, y]) => [-x!, y!]).reverse();
  for (const s of [-1, 1]) {
    const at = (p: number[][]) => p.map(([x, y]) => [x! + s * RAIL_X, y!]);
    if (near) strip(at([...side, ...flip]), 4, M.steel, false); else strip(at([[-0.03, -0.107], [-0.024, 0], [0.024, 0], [0.03, -0.107]]), 1, M.steel);
    if (!near) continue;
    for (const o of [-1, 1]) {
      const c = s * RAIL_X + o * 0.013; box(c - 0.008, c + 0.008, -0.084, -0.034, -0.21, 0.21, 0, [M.plate, 0, 0]);
      for (let i = 0; i < SLEEPERS; i++) { const z = (i + 0.5) * RAIL_STEP / SLEEPERS, x = s * RAIL_X + o * 0.056, zz = z + o * s * 0.045; box(x - 0.014, x + 0.014, -0.11, -0.082, zz - 0.011, zz + 0.011, 0, [M.steel, z, i + 1]); }
    }
  }
  const g = new InstancedBufferGeometry(), f = (k: string, a: number[], c: number) => g.setAttribute(k, new BufferAttribute(new Float32Array(a), c));
  f('position', P, 3); f('normal', N, 3); f('uv', U, 2); f('info', I, 3); g.setIndex(X); return g;
}

const VERT = /* glsl */`
attribute vec3 info; attribute vec4 aA, aB, aC;
uniform vec2 uBase; varying vec3 vK, vKW; varying vec2 vKuv; flat varying vec3 vKi;
float kHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec3 bend(out vec3 nrm) {
  vec3 p = position, n = normal; float seg = aC.x, id = seg * 7. + info.z;
  if (info.x < .5 && aC.w > .5) p.y -= 60.;                       // мостик: щебня нет
  if (info.x > 2.5 && mod(seg, 2.) > .5) p.y -= 60.;               // накладки на каждом втором стыке
  if (info.z > .5) {                                              // шпала и её костыли: каждая лежит по-своему
    float r = kHash(id), q = kHash(id + 91.7), a = (r - .5) * .075; vec2 o = vec2(p.x, p.z - info.y);
    if (info.x > 1.5) a = 0.;
    p.xz = vec2(o.x * cos(a) + o.y * sin(a), o.y * cos(a) - o.x * sin(a) + info.y); n.xz = vec2(n.x * cos(a) + n.z * sin(a), n.z * cos(a) - n.x * sin(a));
    p.x += (q - .5) * .07 * step(info.x, 1.5); if (info.x < 1.5) { p.x *= 1. + (r - .5) * .05; p.y -= q * .012; }
  }
  if (info.x < .5) p.y += (sin(p.x * 9. + seg * 2.1) * sin((p.z + seg * 4.) * 5.3) * .012 + sin((p.z + seg * 4.) * 1.7 + p.x) * .018) * step(abs(p.x), 2.);
  float t = clamp(p.z / 4., 0., 1.), over = p.z - t * 4., t2 = t * t, t3 = t2 * t;
  vec3 ta = vec3(sin(aA.w), aC.y, cos(aA.w)) * 4., tb = vec3(sin(aB.w), aC.z, cos(aB.w)) * 4.;
  vec3 c = aA.xyz * (2. * t3 - 3. * t2 + 1.) + ta * (t3 - 2. * t2 + t) + aB.xyz * (3. * t2 - 2. * t3) + tb * (t3 - t2);
  float y = mix(aA.w, aB.w, t), cy = cos(y), sy = sin(y); c += vec3(sy, 0., cy) * over;
  nrm = vec3(n.x * cy + n.z * sy, n.y, n.z * cy - n.x * sy);
  vK = p; vKuv = uv; vKi = vec3(info.x, id, seg);
  vec3 w = vec3(c.x + p.x * cy, c.y + p.y, c.z - p.x * sy); vKW = w; return w;
}`;

const FRAG = /* glsl */`
uniform highp sampler2DArray tGround, tGroundN; uniform vec2 uBase;
varying vec3 vK, vKW; varying vec2 vKuv; flat varying vec3 vKi;
float kH(float n) { return fract(sin(n * 12.9898) * 43758.5453); }`;

const FRAG_MAP = /* glsl */`
float kRough = 1., kMetal = 0.; vec3 kTilt = vec3(0.);
{
  float dist = length(vViewPosition), fade = 1. - .7 * smoothstep(12., 45., dist);
  float big = texture(tGround, vec3((vKW.zx + uBase.yx) * .083, 1.)).a;
  if (vKi.x < .5) {
    vec2 q = vKW.xz * ${(REPEAT[3]! / 64).toFixed(5)}; vec4 c = texture(tGround, vec3(q, 3.)); vec2 t = texture(tGroundN, vec3(q, 3.)).xy * 2. - 1.004;
    vec4 e = texture(tGround, vec3(vKW.xz * ${(REPEAT[1]! / 64).toFixed(5)}, 1.));
    // Мазут и ржавая пыль у рельсов, хвоя и земля ближе к краю.
    float ax = abs(vK.x), oil = 1. - smoothstep(.1, .42, ax + (big - .5) * .3), rust = 1. - smoothstep(.02, .2, abs(ax - ${RAIL_X.toFixed(3)}));
    c.rgb *= mix(vec3(1.), vec3(.55, .5, .45), oil * .8); c.rgb = mix(c.rgb, c.rgb * vec3(1.15, .72, .5), rust * .6);
    float dirt = smoothstep(.1, .5, smoothstep(1.2, 2.2, ax) * .75 + big * .6 - c.a * .75); c.rgb = mix(c.rgb, e.rgb, dirt);
    kTilt = vec3(t.x, 0., t.y) * fade; kRough = mix(.46, .8, dirt) + (c.a - .5) * .2; diffuseColor.rgb *= c.rgb * (.55 + .6 * c.a);
  } else if (vKi.x < 1.5) {
    vec2 q = vKuv * vec2(1., 1.) + vec2(kH(vKi.y + 3.), kH(vKi.y + 7.)); vec4 c = texture(tGround, vec3(q, 4.)); vec2 t = texture(tGroundN, vec3(q, 4.)).xy * 2. - 1.004;
    float tint = .7 + .55 * kH(vKi.y + 11.), low = smoothstep(-.12, -.2, vK.y); c.rgb *= tint * mix(vec3(1.), vec3(.9, .95, .8), kH(vKi.y)); c.rgb *= 1. - low * .55;
    vec4 m = texture(tGround, vec3(vKW.xz * ${(REPEAT[0]! / 64).toFixed(5)}, 0.)); float moss = smoothstep(.55, .75, big + smoothstep(.45, .8, abs(vK.x)) * .25 - .12 + (m.a - .5) * .3) * smoothstep(-.135, -.115, vK.y); c.rgb = mix(c.rgb, m.rgb * 1.1, moss);
    kTilt = vec3(t.y, 0., t.x) * fade * 1.1; kRough = mix(.5, .9, moss) + (c.a - .5) * .25; diffuseColor.rgb *= c.rgb;
  } else {
    vec2 q = vec2(vKuv.x * 2., (vKW.x + vKW.z) * .5); vec4 c = texture(tGround, vec3(q, 5.));
    float head = smoothstep(.0215, .0165, abs(abs(vK.x) - ${RAIL_X.toFixed(3)})) * smoothstep(-.004, -.0015, vK.y) * step(vKi.x, 2.5);
    float worn = texture(tGround, vec3(vKW.xz * vec2(3.1, .37), 5.)).a, shine = head * smoothstep(.12, .3, worn + .12);
    diffuseColor.rgb *= mix(c.rgb * (.6 + big * .5), vec3(.5, .51, .52), shine); kMetal = mix(.25, 1., shine); kRough = mix(.62, .2 + worn * .14, shine);
  }
}`;

const FRAG_NORMAL = /* glsl */`
normal = normalize(normal + (viewMatrix * vec4(kTilt, 0.)).xyz * .9);`;
