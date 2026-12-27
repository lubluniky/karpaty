/** Погода: туман слоями у земли, дождь, снег, метель, пыль в луче, листья, молния. Частицы двигает шейдер. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, NormalBlending, ShaderMaterial, Vector2, Vector3 } from 'three';
import type { Engine, System } from '../../engine/types.ts';
import { shared } from '../../engine/shared.ts';
import { Weather as Kind } from '../../net/proto.gen.ts';
import { GLSL, GroundWindow, shelter, sky, uniforms } from '../sky/common.ts';
import type { Ground } from '../sky/common.ts';

export interface Amounts { mist: number; rain: number; snow: number; blizzard: number; motes: number; leaves: number; cover: number; wind: number }
export interface WeatherSystem extends System {
  /** Погода из net.state.world.weather. seconds — за сколько она сменится. */
  set(kind: Kind, power?: number, seconds?: number): void;
  /** Куда идём: любую силу 0–1 можно поправить руками. */
  readonly want: Amounts;
  /** Что в воздухе сейчас. */
  readonly now: Amounts;
  /** Глава со снегом: дождь и буря становятся снегом и метелью. */
  snowy: boolean;
  /** Паровоз и вагоны, i = 0..2: матрица кузова в мире и половины размеров. Внутри сухо и без тумана. Звать каждый кадр, если едем. */
  shelter(i: number, matrixWorld: Matrix4, half: Vector3): void;
  /** Подгрузили новую землю рядом с камерой: перечитать высоты. */
  moved(): void;
  /** Вспышка молнии. Гром играет тот, кто позвал. */
  lightning(power?: number): void;
}

const RINGS = [4.5, 8, 13, 20, 31, 48], SEG = 40;
const MIST_V = /* glsl */ `
#include <common>
uniform sampler2D tGround; uniform float uTall;
varying vec3 vP; varying float vR;
void main(){
  /* кольца вокруг камеры стоят на земле; рисунок тумана привязан к миру, поэтому сами кольца не видны */
  float r = position.y; vec2 at = cameraPosition.xz + vec2(sin(position.x), cos(position.x)) * r;
  vP = vec3(at.x, texture2D(tGround, at / 128.).r - .25 + position.z * uTall, at.y); vR = r;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`;
const MIST_F = /* glsl */ `
${GLSL}
uniform sampler2D tGround; uniform float uTall; uniform vec2 uDrift;
varying vec3 vP; varying float vR;
void main(){
  vec2 p = vP.xz; float h = vP.y - texture2D(tGround, p / 128.).r;
  float big = texture2D(tNoise, p * .013 - uDrift * .013).r, wisp = texture2D(tNoise, p * .05 + vec2(vP.y * .03, vP.y * -.05) - uDrift * .06).r;
  float top = uTall * (.3 + .62 * big * wisp * 1.5 + .25 * uRains.z);
  float a = smoothstep(-.05, .55, h) * smoothstep(top, top * .12, h) * smoothstep(.2, .72, big * .55 + wisp * .45 + uRains.w * .22);
  a *= uRains.w * mix(.2, .34, smoothstep(4., 40., vR)) * smoothstep(2.5, 6., vR + .5);
  if (a < .004) discard;
  a *= outside(vP);
  vec3 d = normalize(vP - cameraPosition);
  float m = pow(max(dot(d, uMoon.xyz), 0.), 4.);
  vec3 c = uFogA * mix(1.75, 1.35, uNight) + uMoonColor * uMoon.w * (.022 + .09 * m) + vec3(.5, .7, .8) * uFlash * .25;
  vec3 q = vP - uFire.xyz; float f = uFire.w > 0. ? exp(-dot(q, q) / (uFire.w * uFire.w * .16)) : 0.;
  c += uFireColor * f * .38;
  c += beamAt(vP) * .3;
  if (uDawn.w > .001) c += uDawnHigh * uDawn.w * .22 * pow(dot(normalize(d.xz), uDawn.xz) * .5 + .5, 5.);
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/* Дождь и снег: коробка частиц едет с камерой, каждая капля заворачивается по модулю. */
const FALL_V = /* glsl */ `
${GLSL}
attribute vec4 aR;
uniform sampler2D tGround; uniform float uSnow, uAmount, uPx; uniform vec3 uBox, uShift, uVel;
varying vec2 vQ; varying vec4 vC; varying float vSplash;
void main(){
  vec3 r = aR.xyz; float splash = (1. - uSnow) * step(.72, aR.w); vSplash = splash;
  float t = uTime * 2.2 + aR.w * 17., cyc = floor(t), ph = fract(t);
  if (splash > .5) r.xz = fract(r.xz + vec2(fract(cyc * .618), fract(cyc * .755)));
  vec3 base = r * uBox + (splash > .5 ? vec3(0.) : uShift * (uSnow > .5 ? .7 + .6 * fract(aR.w * 7.) : 1.));
  if (uSnow > .5) base.xz += vec2(sin(uTime * .9 + aR.w * 40.), cos(uTime * .7 + aR.w * 23.)) * .5 * (1. - uRains.z * .8);
  vec3 c = cameraPosition - vec3(0., uBox.y * .12, 0.), p = c + mod(base - c, uBox) - .5 * uBox;
  vec2 g = texture2D(tGround, p.xz / 128.).rg;
  vec3 to = cameraPosition - p; float dist = length(to); to /= dist;
  float a = smoothstep(.6, 2., dist) * smoothstep(.5, .36, length((p.xz - c.xz) / uBox.xz));
  vec3 side, along;
  if (splash > .5) {
    p.y = g.r + .03; float s = (.03 + .1 * ph); side = normalize(vec3(to.z, 0., -to.x)) * s; along = vec3(0., s * .75, 0.); p.y += s * .6; a *= (1. - ph) * .8 * (g.g > 0. ? .4 : 1.);
  } else if (uSnow < .5) {
    side = normalize(cross(uVel, to)) * max(.0045, dist * uPx * .55); along = uVel * mix(.011, .02, aR.w); a *= .42;
  } else {
    float s = mix(.011, .03, aR.w * aR.w); s = max(s, dist * uPx * .8);
    vec3 v = uVel - to * dot(uVel, to); float sp = length(v); v = sp > .01 ? v / sp : vec3(0., 1., 0.);
    side = normalize(cross(v, to)) * s; along = v * (s + sp * .006 * uRains.z); a *= .9;
  }
  if (splash < .5 && p.y < g.r) a = 0.;
  vQ = position.xy * 2.; vec3 w = p + side * vQ.x + along * vQ.y;
  vec3 view = -to; float m = pow(max(dot(view, uMoon.xyz), 0.), 3.);
  vec3 lit = uFogA * (uSnow > .5 ? 3.2 : 2.6) + uMoonColor * uMoon.w * (uSnow > .5 ? .2 + .35 * m : .12 + .5 * m) + uFireColor * fireAt(p) * (uSnow > .5 ? 1.7 : 1.3) + vec3(.6, .8, .9) * uFlash + beamAt(p) * (uSnow > .5 ? .8 : .55);
  if (a > .004) a *= outside(p);
  vC = vec4(lit, a);
  gl_Position = a < .004 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(w, 1.);
}`;
const FALL_F = /* glsl */ `
uniform float uSnow; varying vec2 vQ; varying vec4 vC; varying float vSplash;
void main(){
  float a, r2 = dot(vQ, vQ);
  if (vSplash > .5) { float r = sqrt(r2); a = smoothstep(.35, .8, r) * smoothstep(1., .85, r) * step(-.35, vQ.y); }
  else if (uSnow > .5) a = max(0., 1. - r2); else a = (1. - abs(vQ.x)) * (1. - vQ.y * vQ.y);
  gl_FragColor = vec4(vC.rgb, vC.a * a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/* Пыль в луче и листья живут у земли, одна программа на обоих. */
const DRIFT_V = /* glsl */ `
${GLSL}
attribute vec4 aR;
uniform sampler2D tGround; uniform float uLeaf, uPx; uniform vec3 uBox, uShift;
varying vec2 vQ; varying vec4 vC; varying float vTurn;
void main(){
  float w = aR.w, t = uTime * (.25 + .3 * w);
  vec3 c = cameraPosition, r = aR.xyz * uBox;
  if (uLeaf > .5) { r.xz += uShift.xz * (.6 + .8 * w); r.y -= uShift.y * (.7 + .6 * fract(w * 9.)); r.xz += vec2(sin(uTime * 1.3 + w * 50.), cos(uTime * 1.1 + w * 31.)) * .6; }
  else r.xz += vec2(sin(t * 1.7 + w * 60.) + .5 * sin(t * 3.1 + w * 17.), cos(t * 1.3 + w * 37.) + .5 * cos(t * 2.7 + w * 91.)) * .5 + uShift.xz;
  vec2 xz = c.xz + mod(r.xz - c.xz, uBox.xz) - .5 * uBox.xz; vec2 g = texture2D(tGround, xz / 128.).rg;
  float y = uLeaf > .5 ? mod(r.y, uBox.y) : .1 + aR.y * uBox.y + .3 * sin(t * 2.3 + w * 20.);
  vec3 p = vec3(xz.x, g.r + y, xz.y), to = c - p; float dist = length(to); to /= dist;
  float a = smoothstep(.8, 2.2, dist) * smoothstep(.5, .38, length((xz - c.xz) / uBox.xz)), s;
  vec3 x = normalize(vec3(to.z, 0., -to.x)), u = cross(to, x), col;
  vQ = position.xy * 2.;
  if (uLeaf > .5) {
    float k = uTime * (2. + 4. * fract(w * 5.)) + w * 40.; vec3 ax = normalize(vec3(sin(w * 70.), .6, cos(w * 45.)));
    x = normalize(cross(ax, vec3(cos(k), sin(k), .3))); u = cross(ax, x); vec3 nn = cross(x, u); vTurn = abs(dot(nn, to));
    s = mix(.035, .065, fract(w * 3.)); u *= .72; a *= smoothstep(0., .4, y) * smoothstep(uBox.y, uBox.y - 1., y);
    vec3 tint = mix(vec3(.30, .24, .15), vec3(.16, .13, .10), fract(w * 11.));
    col = tint * (uFogA * 5. + uMoonColor * uMoon.w * .3 + uFireColor * fireAt(p) * 3. + beamAt(p) * 1.2 + uFlash * .5);
  } else {
    /* пылинку видно, только когда на неё светят */
    col = beamAt(p) * 1.4 + uFireColor * fireAt(p) * .6; a *= smoothstep(.01, .08, max(col.r, col.g)) * (.35 + .65 * w);
    s = max(mix(.004, .011, w * w), dist * uPx * .9);
  }
  if (a > .01) a *= outside(p);
  vC = vec4(col, a);
  gl_Position = a < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p + (x * vQ.x + u * vQ.y) * s, 1.);
}`;
const DRIFT_F = /* glsl */ `
uniform float uLeaf; varying vec2 vQ; varying vec4 vC; varying float vTurn;
void main(){
  float r2 = dot(vQ, vQ);
  if (uLeaf > .5) {
    float w = (1. - vQ.x * vQ.x) * (.85 - .25 * vQ.x); if (abs(vQ.y) > w || vC.a < .1) discard;
    float vein = 1. - .35 * smoothstep(.12, .0, abs(vQ.y));
    gl_FragColor = vec4(vC.rgb * vein * (.65 + .6 * vTurn), vC.a);
  } else { float g = max(0., 1. - r2); gl_FragColor = vec4(vC.rgb * g, vC.a); }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const PRESET: Record<Kind, Amounts> = {
  [Kind.clear]: { mist: 0.55, rain: 0, snow: 0, blizzard: 0, motes: 0.7, leaves: 0.05, cover: 0.5, wind: 0.25 },
  [Kind.fog]: { mist: 1, rain: 0, snow: 0, blizzard: 0, motes: 1, leaves: 0, cover: 0.62, wind: 0.1 },
  [Kind.rain]: { mist: 0.6, rain: 0.8, snow: 0, blizzard: 0, motes: 0.1, leaves: 0.08, cover: 0.85, wind: 0.4 },
  [Kind.snow]: { mist: 0.4, rain: 0, snow: 0.7, blizzard: 0, motes: 0.1, leaves: 0, cover: 0.65, wind: 0.2 },
  [Kind.storm]: { mist: 0.65, rain: 1, snow: 0, blizzard: 0, motes: 0, leaves: 0.6, cover: 1, wind: 0.95 },
  [Kind.wind]: { mist: 0.25, rain: 0, snow: 0, blizzard: 0, motes: 0.3, leaves: 1, cover: 0.5, wind: 0.85 },
};

/** ground — World или любая пара height/water; без него земля плоская, y = 0. */
export function createWeather(ground?: Ground): WeatherSystem {
  const land = new GroundWindow(ground), tGround = { value: land.tex }, uPx = { value: 0.001 }, was = new Vector3(NaN, 0, 0), ride = new Vector3(), tmp = new Vector3();
  const want: Amounts = { ...PRESET[Kind.clear] }, now: Amounts = { ...want }, keys = Object.keys(want) as (keyof Amounts)[];
  let speed = 0.25, bolt = 0, boltT = 9, next = 6, stormy = false, seed = 5;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

  // туман: дальние кольца первыми, чтобы ближние легли поверх
  const mp: number[] = [], mi: number[] = [];
  const order = [...RINGS].reverse(), low = [48, 20, 8];
  for (const r of [...order, ...low]) { const o = mp.length / 3; for (let i = 0; i <= SEG; i++) mp.push(i / SEG * Math.PI * 2, r, 0, i / SEG * Math.PI * 2, r, 1); for (let i = 0; i < SEG; i++) { const k = o + i * 2; mi.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } }
  const mg = new BufferGeometry(); mg.setAttribute('position', new BufferAttribute(new Float32Array(mp), 3)); mg.setIndex(mi);
  const uTall = { value: 2.6 }, uDrift = { value: new Vector2() };
  const mist = new Mesh(mg, new ShaderMaterial({ name: 'mist', uniforms: uniforms({ tGround, uTall, uDrift }), vertexShader: MIST_V, fragmentShader: MIST_F, transparent: true, depthWrite: false, side: DoubleSide }));

  const quads = (count: number) => {
    const g = new InstancedBufferGeometry(), r = new Float32Array(count * 4); for (let i = 0; i < r.length; i++) r[i] = rnd();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('aR', new InstancedBufferAttribute(r, 4)); g.instanceCount = count; return g;
  };
  const cloud = (name: string, count: number, box: [number, number, number], vs: string, fs: string, own: Record<string, { value: unknown }>, glow = false) => {
    const u = { uBox: { value: new Vector3(...box) }, uShift: { value: new Vector3() }, uVel: { value: new Vector3() } };
    const m = new Mesh(quads(count), new ShaderMaterial({ name, uniforms: uniforms({ tGround, uPx, ...u, ...own }), vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, side: DoubleSide, blending: glow ? AdditiveBlending : NormalBlending }));
    return { m, u, count, name };
  };
  const rain = cloud('rain', 1700, [22, 13, 22], FALL_V, FALL_F, { uSnow: { value: 0 } }), snow = cloud('snow', 2000, [22, 11, 22], FALL_V, FALL_F, { uSnow: { value: 1 } });
  const motes = cloud('firemotes', 90, [46, 1.7, 46], DRIFT_V, DRIFT_F, { uLeaf: { value: 0 } }, true), leaves = cloud('leaves', 160, [26, 7, 26], DRIFT_V, DRIFT_F, { uLeaf: { value: 1 } });
  const parts = [rain, snow, motes, leaves], meshes = [mist, ...parts.map((p) => p.m)];
  meshes.forEach((m, i) => { m.frustumCulled = false; m.renderOrder = 50 + i; m.name = i ? parts[i - 1]!.name : 'mist'; m.visible = false; });
  /** едем и заворачиваем: коробка целиком, чтобы числа не росли и не было скачка */
  const move = (p: typeof rain, x: number, y: number, z: number, dt: number) => { p.u.uVel.value.set(x - ride.x, y - ride.y, z - ride.z); p.u.uShift.value.x += x * dt; p.u.uShift.value.y += y * dt; p.u.uShift.value.z += z * dt; };
  const show = (p: typeof rain, a: number, q: number) => { const n = Math.round(p.count * a * q); p.m.visible = n > 0; (p.m.geometry as InstancedBufferGeometry).instanceCount = n; };

  const self: WeatherSystem = {
    want, now, snowy: false,
    shelter(i, m, half) { shelter.uHalf.value[i]!.copy(half); shelter.uBox.value[i]!.copy(m).invert(); },
    moved() { land.reset(); },
    set(kind, power = 1, seconds = 6) {
      const p = PRESET[kind], c = PRESET[Kind.clear], k = kind === Kind.clear ? 1 : power;
      for (const a of keys) want[a] = c[a] + (p[a] - c[a]) * k;
      if (self.snowy) { want.motes = 0; want.leaves = 0; if (kind === Kind.storm || kind === Kind.rain) { want.snow = Math.max(0.5, k); want.rain = 0; want.blizzard = kind === Kind.storm ? k : 0.3 * k; want.mist = 0.4 + 0.6 * want.blizzard; } }
      stormy = kind === Kind.storm && !self.snowy; next = 2 + rnd() * 5; speed = 1 / Math.max(0.01, seconds);
      if (seconds <= 0) Object.assign(now, want);
    },
    lightning(power = 1) { bolt = power; boltT = 0; },
    init(e) { for (const m of meshes) e.scene.add(m); },
    update(dt, e) {
      for (const a of keys) { const v = want[a] - now[a], s = dt * speed; now[a] += Math.abs(v) < s ? v : Math.sign(v) * s; }
      if (stormy && (next -= dt) < 0) { next = 5 + rnd() * 12; self.lightning(0.5 + rnd() * 0.5); }
      boltT += dt; shared.uFlash.value = boltT < 1.2 ? bolt * Math.max(Math.exp(-boltT * 14), boltT > 0.13 ? 0.8 * Math.exp(-(boltT - 0.13) * 6) : 0) : 0;
      sky.uCover.value = now.cover; sky.uRains.value.set(now.rain, now.snow, now.blizzard, now.mist);
      e.fog = Math.min(1, Math.max(now.mist * 0.8, now.rain * 0.55, now.blizzard));
      const w = shared.uWind.value, q = e.quality === 'low' ? 0.45 : e.quality === 'mid' ? 0.75 : 1, len = Math.hypot(w.x, w.y) || 1, wx = w.x / len, wz = w.y / len;
      w.z = now.wind;
      uPx.value = 2 * Math.tan(e.camera.fov * Math.PI / 360) / Math.max(1, innerHeight * e.stats.dpr);
      // едем в поезде: капли косят навстречу
      const cam = e.camera.position; land.update(cam.x, cam.z); tmp.subVectors(cam, was).divideScalar(Math.max(dt, 0.001)); was.copy(cam);
      if (tmp.lengthSq() < 900) ride.lerp(tmp, Math.min(1, dt * 4));
      const blow = 0.35 + 2.4 * now.wind + 5 * now.blizzard; uDrift.value.x += wx * blow * dt; uDrift.value.y += wz * blow * dt;
      uTall.value = 2.6 + 2.6 * now.blizzard;
      const few = e.quality === 'low'; mg.setDrawRange(few ? SEG * 6 * RINGS.length : 0, SEG * 6 * (few ? low.length : RINGS.length)); mist.visible = now.mist > 0.01;
      const rw = 1 + 5 * now.wind; move(rain, wx * rw, -15, wz * rw, dt); { const v = rain.u.uShift.value; v.x %= 22; v.y %= 13; v.z %= 22; } show(rain, now.rain, q);
      const sw = 0.4 + 2 * now.wind + 9 * now.blizzard; move(snow, wx * sw, -1.1 - 1.6 * now.blizzard, wz * sw, dt); show(snow, Math.max(now.snow, now.blizzard), q);
      const lw = 0.6 + 6 * now.wind; move(leaves, wx * lw, 0.6 + now.wind * 0.5, wz * lw, dt); show(leaves, now.leaves, q);
      move(motes, wx * 0.25, 0, wz * 0.25, dt); show(motes, now.motes, q);
    },
    dispose() { land.tex.dispose(); for (const m of meshes) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } },
  };
  return self;
}
