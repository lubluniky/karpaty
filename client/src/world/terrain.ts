/**
 * Рельеф ленты. Кусок 32 м, четыре уровня подробности, на уровень один вызов отрисовки.
 * Высоту берёт вершинный шейдер из текстуры, вершины плавно сползают к более грубой сетке, поэтому щелей между кусками нет.
 * Вид земли — четыре слоя по splat, на стыке выигрывает тот, чья фактура выше; в низинах грязи стоят лужи.
 */
import {
  BufferAttribute, DataArrayTexture, DynamicDrawUsage, FloatType, Frustum, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter,
  Matrix4, Mesh, MeshStandardMaterial, NearestFilter, NoColorSpace, RedFormat, RGBAFormat, ShaderChunk, Sphere, UnsignedByteType, Vector2,
} from 'three';
import type { Engine, System } from '../engine/types.ts';
import { shared } from '../engine/shared.ts';
import { createCanopy, moonlit, type Canopy } from './canopy.ts';
import { EDGE, heightAt, TILE, type WorldData } from './data.ts';
import { ground, REPEAT } from './ground.ts';
import { uRainWet } from './wet/knob.ts';

const CHUNK = 32, LODS = 4;
/** Ближе этого расстояния — уровень i. Разница соседних не меньше 45 м (диагональ куска) плюс переход, иначе пойдут щели. */
const RANGE = [38, 96, 160, 1e6], MORPH = [12, 12, 16, 1], SEE = 330;

export interface Terrain extends System { readonly root: Group; readonly material: MeshStandardMaterial; readonly canopy: Canopy; tris: number }

export function createTerrain(d: WorldData): Terrain {
  const root = new Group(), g = ground(); root.name = 'terrain';
  const array = (data: Float32Array | Uint8Array, one: boolean) => {
    const t = new DataArrayTexture(data as Uint8Array<ArrayBuffer>, EDGE, EDGE, d.tiles);
    t.format = one ? RedFormat : RGBAFormat; t.type = one ? FloatType : UnsignedByteType; t.colorSpace = NoColorSpace; t.unpackAlignment = 1;
    t.magFilter = t.minFilter = one ? NearestFilter : LinearFilter; t.needsUpdate = true; return t;
  };
  const hTex = array(d.heights, true), aux = array(bakeAux(d), false), splat = array(d.splat, false), base = new Vector2(), canopy = createCanopy(d);
  const uniforms = {
    tHeight: { value: hTex }, tAux: { value: aux }, tSplat: { value: splat }, tCanopy: { value: canopy.tex }, tGround: g.color, tGroundN: g.normal,
    uEye: { value: new Vector2() }, uBase: { value: base }, uLod: { value: RANGE.map((r, i) => new Vector2(r - MORPH[i]!, 1 / MORPH[i]!)) }, uTime: shared.uTime, uSnowy: shared.uSnowy, uRainWet,
  };
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  material.customProgramCacheKey = () => 'kintseva-terrain';
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);')
      .replace('#include <begin_vertex>', 'vec3 transformed = land(); vLand = transformed; vTile = aChunk.w; vLp = landLocal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <map_fragment>', FRAG_MAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = lRough;')
      .replace('#include <normal_fragment_begin>', FRAG_NORMAL)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= lSpec; material.specularColorBlended *= lSpec; material.specularF90 *= lSpec;')
      .replace('#include <lights_fragment_begin>', moonlit(ShaderChunk.lights_fragment_begin, 'lMoon'));
  };

  const total = d.tiles * 4, cx = new Float32Array(total), cz = new Float32Array(total), cy = new Float32Array(total), cr = new Float32Array(total);
  for (let t = 0; t < d.tiles; t++) for (let q = 0; q < 4; q++) {
    const k = t * 4 + q, i0 = (q & 1) * CHUNK, j0 = (q >> 1) * CHUNK; let lo = 1e9, hi = -1e9;
    for (let j = j0; j <= j0 + CHUNK; j++) for (let i = i0; i <= i0 + CHUNK; i++) { const h = d.heights[(t * EDGE + j) * EDGE + i]!; if (h < lo) lo = h; if (h > hi) hi = h; }
    cx[k] = d.tileX[t]! + i0; cz[k] = d.tileZ[t]! + j0; cy[k] = (lo + hi) / 2; cr[k] = Math.hypot(CHUNK * 0.7072, (hi - lo) / 2) + 0.1;
  }
  const lods = Array.from({ length: LODS }, (_, l) => {
    const geo = grid(CHUNK >> l), a = new InstancedBufferAttribute(new Float32Array(Math.min(total, 1024) * 4), 4);
    a.setUsage(DynamicDrawUsage); geo.setAttribute('aChunk', a); geo.instanceCount = 0;
    const m = new Mesh(geo, material);
    m.name = `terrain-${l}`; m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = l; root.add(m);
    return { m, geo, a, arr: a.array as Float32Array, n: 0, tris: 2 * (CHUNK >> l) ** 2 };
  });

  const frustum = new Frustum(), vp = new Matrix4(), ball = new Sphere();
  const self: Terrain = {
    root, material, canopy, tris: 0,
    async init(e) { canopy.sync(); e.world.add(root); await g.load(Math.min(8, e.renderer.capabilities.getMaxAnisotropy()), e.renderer); },
    update(_dt: number, e: Engine) {
      canopy.sync(); const c = e.camera, o = e.origin; c.updateWorldMatrix(true, false);
      vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); frustum.setFromProjectionMatrix(vp);
      const ex = c.matrixWorld.elements[12]! + o.x, ez = c.matrixWorld.elements[14]! + o.z;
      // Рисуем от ближней плитки: в трёх километрах от нуля точности float в шейдере уже не хватает.
      base.set(Math.round(ex / TILE) * TILE, Math.round(ez / TILE) * TILE); root.position.set(base.x, 0, base.y);
      uniforms.uEye.value.set(ex - base.x, ez - base.y);
      for (const l of lods) l.n = 0;
      const r0 = Math.max(0, Math.floor((ez - SEE) / TILE) - d.z0), r1 = Math.min(d.rows - 1, Math.floor((ez + SEE) / TILE) - d.z0);
      if (r0 <= r1) for (let k = d.first[r0]! * 4, end = d.first[r1 + 1]! * 4; k < end; k++) {
        const x = cx[k]!, z = cz[k]!;
        ball.center.set(x + CHUNK / 2 - o.x, cy[k]!, z + CHUNK / 2 - o.z); ball.radius = cr[k]!;
        if (!frustum.intersectsSphere(ball)) continue;
        const dx = Math.max(x - ex, 0, ex - x - CHUNK), dz = Math.max(z - ez, 0, ez - z - CHUNK), dist = Math.sqrt(dx * dx + dz * dz);
        const l = dist < RANGE[0]! ? 0 : dist < RANGE[1]! ? 1 : dist < RANGE[2]! ? 2 : 3, q = lods[l]!, at = q.n++ * 4;
        q.arr[at] = x - base.x; q.arr[at + 1] = z - base.y; q.arr[at + 2] = l; q.arr[at + 3] = k >> 2;
      }
      self.tris = 0;
      for (const l of lods) { l.m.visible = l.n > 0; l.geo.instanceCount = l.n; self.tris += l.n * l.tris; if (l.n) l.a.needsUpdate = true; }
    },
    dispose() { root.removeFromParent(); for (const l of lods) l.geo.dispose(); material.dispose(); hTex.dispose(); aux.dispose(); splat.dispose(); canopy.tex.dispose(); },
  };
  return self;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

function grid(c: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry(), p = new Float32Array((c + 1) ** 2 * 3), idx = new Uint16Array(c * c * 6);
  for (let j = 0, k = 0; j <= c; j++) for (let i = 0; i <= c; i++) { p[k++] = i; p[k++] = 0; p[k++] = j; }
  for (let j = 0, k = 0; j < c; j++) for (let i = 0; i < c; i++) {
    const a = j * (c + 1) + i, b = a + c + 1;
    idx[k++] = a; idx[k++] = b; idx[k++] = a + 1; idx[k++] = a + 1; idx[k++] = b; idx[k++] = b + 1;
  }
  g.setAttribute('position', new BufferAttribute(p, 3)); g.setIndex(new BufferAttribute(idx, 1));
  return g;
}

/** rg — наклон, b — затенение в низинах, a — высота над ближайшей водой: −2…6 м. */
function bakeAux(d: WorldData): Uint8Array {
  const out = new Uint8Array(d.tiles * EDGE * EDGE * 4), P = 10, W = EDGE + P * 2, h = new Float32Array(W * W), level = new Float32Array(W * W), dist = new Float32Array(W * W);
  for (let t = 0; t < d.tiles; t++) {
    const X = d.tileX[t]! - P, Z = d.tileZ[t]! - P; let wet = false;
    // Внутри плитки читаем напрямую, поле вокруг — через соседей: иначе на стыке будет видно шов.
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const a = i - P, b = j - P, k = j * W + i, own = a >= 0 && b >= 0 && a < EDGE && b < EDGE; h[k] = own ? d.heights[(t * EDGE + b) * EDGE + a]! : heightAt(d, X + i, Z + j); dist[k] = 1e6;
    }
    if (d.depth) for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) {
      const v = depthAt(d, X + i, Z + j); if (!v) continue; const k = j * W + i; dist[k] = 0; level[k] = (h[k]! + h[k + 1]! + h[k + W]! + h[k + W + 1]!) / 4 + v / 20; wet = true;
    }
    if (wet) for (let pass = 0; pass < P; pass++) for (let j = 1; j < W - 1; j++) for (let i = 1; i < W - 1; i++) {
      const k = j * W + i; for (const m of [k - 1, k + 1, k - W, k + W]) if (dist[m]! + 1 < dist[k]!) { dist[k] = dist[m]! + 1; level[k] = level[m]!; }
    }
    for (let j = 0; j < EDGE; j++) for (let i = 0; i < EDGE; i++) {
      const k = (j + P) * W + i + P, o = ((t * EDGE + j) * EDGE + i) * 4, gx = (h[k - 1]! - h[k + 1]!) / 2, gz = (h[k - W]! - h[k + W]!) / 2, l = 1 / Math.hypot(gx, 1, gz);
      let near = 0, far = 0; for (let q = 0; q < 8; q++) { near += h[k + RING2[q * 2 + 1]! * W + RING2[q * 2]!]!; far += h[k + RING2[q * 2 + 1]! * 4 * W + RING2[q * 2]! * 4]!; }
      const ao = 1 - clamp((near / 8 - h[k]!) * 0.8, -0.1, 0.35) - clamp((far / 8 - h[k]!) * 0.14, -0.08, 0.35);
      out[o] = Math.round((gx * l * 0.5 + 0.5) * 255); out[o + 1] = Math.round((gz * l * 0.5 + 0.5) * 255); out[o + 2] = Math.round(clamp(ao, 0.3, 1.2) / 1.2 * 255);
      out[o + 3] = dist[k]! > P ? 255 : Math.round(clamp((h[k]! - level[k]! + 2) / 8, 0, 1) * 255);
    }
  }
  return out;
}
const RING2 = [2, 0, 1, 1, 0, 2, -1, 1, -2, 0, -1, -1, 0, -2, 1, -1];
function depthAt(d: WorldData, x: number, z: number): number {
  const r = Math.floor(z / TILE) - d.z0; if (r < 0 || r >= d.rows) return 0; const c = Math.floor(x / TILE) - d.x0[r]!; if (c < 0 || c >= d.nx[r]!) return 0;
  const t = d.first[r]! + c; return d.depth![(t * TILE + z - d.tileZ[t]!) * TILE + x - d.tileX[t]!]!;
}

const VERT = /* glsl */`
attribute vec4 aChunk;
uniform highp sampler2DArray tHeight; uniform vec2 uEye, uBase; uniform vec2 uLod[${LODS}];
varying vec3 vLand; varying vec2 vLp; flat varying float vTile; vec2 landLocal;
float landH(vec2 g) {
  g = clamp(g, vec2(0.), vec2(${TILE - 0.001})); ivec3 i = ivec3(ivec2(g), int(aChunk.w)); vec2 f = g - vec2(i.xy);
  return mix(mix(texelFetch(tHeight, i, 0).r, texelFetch(tHeight, i + ivec3(1, 0, 0), 0).r, f.x),
             mix(texelFetch(tHeight, i + ivec3(0, 1, 0), 0).r, texelFetch(tHeight, i + ivec3(1, 1, 0), 0).r, f.x), f.y);
}
vec3 land() {
  float s = exp2(aChunk.z); vec2 g = position.xz, w = aChunk.xy + g * s, l = uLod[int(aChunk.z)];
  float k = clamp((distance(w, uEye) - l.x) * l.y, 0., 1.);
  w -= fract(g * .5) * 2. * s * k;
  vec2 t = floor((aChunk.xy + .5) / ${TILE}.) * ${TILE}.;
  landLocal = w - t; return vec3(w.x, landH(landLocal), w.y);
}`;

const FRAG = /* glsl */`
uniform highp sampler2DArray tGround, tGroundN; uniform mediump sampler2DArray tAux, tSplat, tCanopy; uniform vec2 uBase; uniform float uTime, uRainWet; uniform vec4 uSnowy;
varying vec3 vLand; varying vec2 vLp; flat varying float vTile;
// Сколько наклона в фактуре слоя и на каком мипе он пропадает: посчитано по самим сканам.
const vec4 TILT = vec4(.145, .188, .17, .26), FLAT = vec4(4.2, 5.5, 7., 9.);
const float REP_CLIFF = ${(REPEAT[6]! / 64).toFixed(6)};
const vec4 REP = vec4(${REPEAT.slice(0, 4).map((r) => r.toFixed(1)).join(', ')}) / 64.;`;

const FRAG_MAP = /* glsl */`
vec2 lp = vLp;
vec4 lAux = texture(tAux, vec3((lp + .5) / 65., vTile));
vec3 lN = vec3(lAux.x * 2. - 1.004, 0., lAux.y * 2. - 1.004); lN.y = sqrt(max(.05, 1. - lN.x * lN.x - lN.z * lN.z));
float lAbove = lAux.w * 8. - 2., lDist = length(vViewPosition), lRough = 1., lPuddle = 0., lSpec = 1.; vec3 lWood = texture(tCanopy, vec3((lp + .5) / 65., vTile)).rgb; vec2 lSky = lWood.rg; float lMoon = lSky.x; vec3 lTilt = vec3(0.);
{
  vec2 p = vLand.xz, P = p + uBase;
  // Крупные пятна из тех же фактур, растянутых в десятки раз: рвут повтор и край splat.
  float big = texture(tGround, vec3(P * .0137 + .37, 2.)).a, mid = texture(tGround, vec3(P.yx * .083, 1.)).a;
  vec2 rim = min(lp, 64. - lp); float loose = smoothstep(0., 1.5, min(rim.x, rim.y));
  vec4 w = texture(tSplat, vec3((lp + (vec2(mid, big) - .5) * 1.1 * loose + .5) / 65., vTile));
  // Колея: две канавки в 1,44 м друг от друга, между ними грива с хвоей. Дрожит вместе с землёй и местами заплывает.
  float road = (lWood.b * 255. - 1.) / 253. * 8. - 4., rutAt = abs(road + (mid - .5) * .34) - .72, rut = 0.; vec2 rutTilt = vec2(0.), rg = vec2(dFdx(road), dFdy(road)), gx = dFdx(p), gy = dFdy(p);
  if (abs(road) < 3.4) {
    float deep = smoothstep(.2, .55, big * .6 + mid * .5); rut = exp(-rutAt * rutAt * 34.) * deep;
    float det = gx.x * gy.y - gx.y * gy.x;
    if (abs(det) > 1e-9) rutTilt = -rut * rutAt * 5.5 * sign(road) * clamp(vec2(rg.x * gy.y - rg.y * gx.y, rg.y * gx.x - rg.x * gy.x) / det, -1.2, 1.2); w = mix(w, vec4(0., 0., 1., 0.), rut * .9); float mane = exp(-road * road * 9.) * .75; w = mix(w, vec4(.45, .55, 0., 0.), mane);
  }
  float steep = smoothstep(.84, .66, lN.y); w[3] = max(w[3], steep);
  float far = .22 + .5 * smoothstep(8., 30., lDist);
  vec2 q2 = mat2(7., 9., -9., 7.) / 64. * p; vec2 vx = dFdx(q2), vy = dFdy(q2), px = dFdx(p), py = dFdy(p); float dyx = dFdx(vLand.y), dyy = dFdy(vLand.y);
  vec4 col[4]; vec3 nr[4]; vec4 score = vec4(-1.);
  for (int i = 0; i < 4; i++) {
    col[i] = vec4(0.); nr[i] = vec3(0.);
    if (w[i] < .02) continue;
    float l = float(i), r = REP[i];
    vec4 c = textureGrad(tGround, vec3(p * r, l), px * r, py * r), c2 = textureGrad(tGround, vec3(q2, l), vx, vy);
    vec2 tn = textureGrad(tGroundN, vec3(p * r, l), px * r, py * r).xy * 2. - 1.004; nr[i] = vec3(tn.x, 0., tn.y);
    col[i] = mix(c, c2, far * smoothstep(.3, .7, mid + (c2.a - c.a) * .5));
    if (i == 3 && steep > .02) { // скала: рисунок ложится сбоку, слои лежат горизонтально
      vec3 q = vec3(p.x, -vLand.y, p.y) * REP_CLIFF, qx = vec3(px.x, -dyx, px.y) * REP_CLIFF, qy = vec3(py.x, -dyy, py.y) * REP_CLIFF; float k = smoothstep(.35, .65, abs(lN.x) / (abs(lN.x) + abs(lN.z)));
      vec4 cs = mix(textureGrad(tGround, vec3(q.xy, 6.), qx.xy, qy.xy), textureGrad(tGround, vec3(q.zy, 6.), qx.zy, qy.zy), k);
      vec2 ta = textureGrad(tGroundN, vec3(q.xy, 6.), qx.xy, qy.xy).xy * 2. - 1.004, tb = textureGrad(tGroundN, vec3(q.zy, 6.), qx.zy, qy.zy).xy * 2. - 1.004;
      col[i] = mix(col[i], cs, steep); nr[i] = mix(nr[i], mix(vec3(ta.x, -ta.y, 0.), vec3(0., -tb.y, tb.x), k) * 1.3, steep);
    }
    score[i] = w[i] * 1.5 + c.a * .8 * min(1., w[i] * 6.);
  }
  float top = max(max(score.x, score.y), max(score.z, score.w)) - .16;
  vec4 b = max(score - top, 0.); b /= dot(b, vec4(1.));
  vec4 c = col[0] * b.x + col[1] * b.y + col[2] * b.z + col[3] * b.w;
  lTilt = (nr[0] * b.x + nr[1] * b.y + nr[2] * b.z + nr[3] * b.w) * (1. - .7 * smoothstep(12., 45., lDist)); lTilt.xz += rutTilt;
  // Лужи: ровные места, грязь, низ фактуры. Вода гладкая и тёмная, в ней отражается свет.
  float flatland = smoothstep(.985, .998, lN.y);
  float dip = texture(tGround, vec3(P * .031 + .11, 3.)).a;
  lPuddle = smoothstep(.56, .66, big * .42 + dip * .5 + b.z * .22 + rut * .16 + clamp((1. - lAux.z * 1.2) * 1.2, -.05, .16) - c.a * .3 + uRainWet * .07) * flatland * (b.z * .95 + b.y * .06) * smoothstep(-.02, .12, lAbove);
  // Просвет в кронах — это рваные пятна, а не мягкая клякса.
  lMoon *= smoothstep(.12, .75, lMoon * .75 + (mid - .5) * .7 + (big - .5) * .3);
  lMoon = max(lMoon, .14);
  float wet = max(1. - smoothstep(0., .5 + mid * .3, lAbove + (c.a - .5) * .15), lPuddle);
  // Сканы сведены темнее настоящей подстилки; под ровным светом ночи фактуру держат высота и щели, а не блеск.
  c.rgb *= (1.5 + big * 1.1) * mix(.5, 1.3, smoothstep(.15, .8, c.a));
  c.rgb *= 1. - .3 * rut;
  c.rgb *= mix(1., .5, wet) * mix(vec3(1.), vec3(.4, .55, .5), clamp(-lAbove, 0., 1.));
  lTilt *= 1. - lPuddle * .96;
  // Блестит вода, а не лес: хвоя и мох матовые, грязь и щебень сырые, вода стоит в ямках фактуры.
  float seep = b.z * smoothstep(.42, .2, c.a) * flatland * .8; wet = max(wet, seep);
  // Дождь: лужи растут, грязь и тропа темнеют и блестят, хвоя и мох только темнеют.
  float soak = uRainWet * (.35 + .65 * (b.z + b.w)) * smoothstep(-.02, .1, lAbove); c.rgb *= 1. - .3 * soak * (1. - lPuddle); wet = max(wet, soak * .7 * (1. - .6 * c.a));
  lRough = mix(dot(b, vec4(1., .96, .74, .6)) + (c.a - .5) * .12, .3, wet * .8); lRough = mix(lRough, .06, lPuddle);
  lSpec = mix(dot(b, vec4(.12, .18, .5, .7)) * (.55 + .9 * c.a), 1., wet);
  // Снег: ложится на пологое, гасит лужи и блеск. Сила идёт вдоль мировой z, под горой его нет.
  if (uSnowy.z + uSnowy.w > 0.) {
    float s = mix(uSnowy.z, uSnowy.w, smoothstep(uSnowy.x, uSnowy.y, P.y)) * (1. - step(.01, karpatyCave(vFogWorld)));
    s *= smoothstep(.5, .74, lN.y + (big - .5) * .3 + (mid - .5) * .22 - (c.a - .5) * .16);
    c.rgb = mix(c.rgb, vec3(.5, .54, .585) * (.84 + .3 * mid), s); lTilt *= 1. - .82 * s; lRough = mix(lRough, .82, s); lSpec = mix(lSpec, .3, s); lPuddle *= 1. - s;
  }
  // Рельеф, который съели мипы и расстояние, возвращаем шероховатостью: иначе вдали рябит.
  vec2 major = vec2(length(px), length(py)); float texel = max(min(major.x, major.y), max(major.x, major.y) / 8.) * 1024.;
  vec4 gone = clamp(log2(max(texel * REP, 1e-4)) / FLAT, 0., 1.); gone *= 2. - gone; float calm = 1. - .7 * smoothstep(12., 45., lDist);
  float a2 = lRough * lRough; lRough = sqrt(sqrt(a2 * a2 + dot(b, TILT * (1. - (1. - gone) * calm * calm)) * (1. - lPuddle)));
  diffuseColor.rgb *= c.rgb * lAux.z * 1.2 * mix(.55, 1., lSky.y) * mix(1., .45, lPuddle);
}`;

const FRAG_NORMAL = /* glsl */`
float faceDirection = 1.;
vec3 normal = normalize((viewMatrix * vec4(normalize(lN + lTilt), 0.)).xyz);
vec3 nonPerturbedNormal = normal;`;
