/** Погода: дождь, вода с крыш, снег, метель, пепел, пыль в луче, листья, молния. Частицы двигает шейдер. */
import { AdditiveBlending, BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, ShaderMaterial, Vector3 } from 'three';
import type { Engine, System } from '../../engine/types.ts';
import { shared } from '../../engine/shared.ts';
import { Weather as Kind } from '../../net/proto.gen.ts';
import { GLSL, GroundWindow, sky, uniforms } from '../sky/common.ts';
import type { Ground } from '../sky/common.ts';

export interface Amounts { mist: number; rain: number; snow: number; blizzard: number; motes: number; leaves: number; cover: number; wind: number; /** пепел у пожара и топки: set() его не трогает */ ash: number }
export interface WeatherSystem extends System {
  /** Погода из net.state.world.weather. seconds — за сколько она сменится. */
  set(kind: Kind, power?: number, seconds?: number): void;
  /** Куда идём: любую силу 0–1 можно поправить руками. */
  readonly want: Amounts;
  /** Что в воздухе сейчас. */
  readonly now: Amounts;
  /** Глава со снегом: дождь и буря становятся снегом и метелью. */
  snowy: boolean;
  /** Подгрузили новую землю рядом с камерой: перечитать высоты. */
  moved(): void;
  /** Вспышка молнии. Гром играет тот, кто позвал. */
  lightning(power?: number): void;
}

/* Дождь и снег: коробка частиц едет с камерой, каждая капля заворачивается по модулю. */
/* Под крышей сухо: в вагоне, в тамбуре (он длиннее комнаты) и под полом. Комнаты света и тумана короче, там outside(). */
const DRY = /* glsl */ `
float dry(vec3 p){
  float o = 1.; int n = int(uRoomInfo.x + .5);
  for (int i = 0; i < 3; i++) { if (i >= n) break; vec3 q = (uRoom[i] * vec4(p, 1.)).xyz; o *= smoothstep(.99, 1.04, max(max(abs(q.x), q.y), abs(q.z) / 1.215)); }
  return o;
}`;
const FALL_V = /* glsl */ `
${GLSL}${DRY}
attribute vec4 aR;
uniform float uSnow, uAsh, uPx; uniform vec3 uBox, uShift, uVel;
varying vec2 vQ; varying vec4 vC; varying float vSplash;
void main(){
  vec3 r = aR.xyz; float splash = (1. - uSnow) * step(.72, aR.w); vSplash = splash;
  float t = uTime * 2.2 + aR.w * 17., cyc = floor(t), ph = fract(t);
  if (splash > .5) r.xz = fract(r.xz + vec2(fract(cyc * .618), fract(cyc * .755)));
  vec3 base = r * uBox + (splash > .5 ? vec3(0.) : uShift * (uSnow > .5 ? .7 + .6 * fract(aR.w * 7.) : 1.));
  if (uSnow > .5) base.xz += vec2(sin(uTime * .9 + aR.w * 40.), cos(uTime * .7 + aR.w * 23.)) * .5 * (1. - uRains.z * .8);
  vec3 c = cameraPosition - vec3(0., uBox.y * .12, 0.), p = c + mod(base - c - uOrigin, uBox) - .5 * uBox;
  /* вода с крыши вагона: капает с края в одних и тех же местах */
  float fall = 0., drip = 0.;
  if (uSnow < .5 && aR.w > .62 && aR.w < .72) {
    mat4 room = uRoom[int(aR.y * 2.999)]; float size = abs(determinant(mat3(room)));
    if (size > 1e-4 && size < 1e3) {
      drip = 1.; float d = uTime * 1.15 + aR.w * 170., k = fract(aR.z * 7.); fall = fract(d) / 1.15;
      p = (inverse(room) * vec4(aR.z > .5 ? 1.07 : -1.07, 1.02, (floor(aR.x * 26.) + .5 + .1 * k) / 13. - 1., 1.)).xyz;
      p.y -= 4.9 * fall * fall; p.xz += uWind.xy * uWind.z * fall * fall * .4;
    }
  }
  vec2 g = groundAt(p.xz);
  vec3 to = cameraPosition - p; float dist = length(to); to /= dist;
  float a = smoothstep(.8 + uSnow * .6, 2.4 + uSnow, dist) * smoothstep(.5, .36, length((p.xz - c.xz) / uBox.xz));
  vec3 side, along; float ash = 1.;
  if (splash > .5) {
    p.y = g.r + .03; float s = (.012 + .035 * ph); side = normalize(vec3(to.z, 0., -to.x)) * s; along = normalize(vec3(to.x, 0., to.z)) * s; a *= (1. - ph) * .3 * (g.g > 0. ? .4 : 1.);
  } else if (drip > .5) {
    side = normalize(vec3(to.z, 0., -to.x)) * max(.0022, dist * uPx * .65); along = vec3(0., .012 + .011 * fall * 9.8, 0.); a = .5 * smoothstep(.6, 2.5, dist) * smoothstep(20., 7., dist);
  } else if (uSnow < .5) {
    /* ближе метра капли нет, вблизи она тонкая и прозрачная: иначе у глаз висит белая палка */
    side = normalize(cross(uVel, to)) * max(.0014, dist * uPx * .5); along = uVel * mix(.006, .012, aR.w); a *= .4 * smoothstep(1., 4.5, dist);
  } else {
    float s = mix(.006, .017, aR.w * aR.w); s = max(s, dist * uPx * .8);
    vec3 v = uVel - to * dot(uVel, to); float sp = length(v); v = sp > .01 ? v / sp : vec3(0., 1., 0.);
    side = normalize(cross(v, to)) * s; along = v * (s + sp * .006 * uRains.z); a *= .9;
    /* пепел крупнее, кувыркается и почти не светится */
    if (uAsh > aR.y) { side *= 2.2 * (.25 + .75 * abs(sin(uTime * (1.5 + 3. * aR.x) + aR.w * 50.))); along *= 1.9; ash = .3; }
  }
  if (splash < .5 && p.y < g.r) a = 0.;
  /* капля на ходу — полоса в полметра: сухими должны быть оба конца */
  if (a > .004 && drip < .5) a *= dry(p) * dry(p + along) * dry(p - along);
  if (a > .004) a *= 1. - step(.001, caveAt(p));
  if (a < .004) { vC = vec4(0.); gl_Position = vec4(2., 2., 2., 1.); return; }
  vQ = position.xy * 2.; vec3 w = p + side * vQ.x + along * vQ.y;
  vec3 view = -to; float m = pow(max(dot(view, uMoon.xyz), 0.), 3.);
  vec3 lit = uFogA * (uSnow > .5 ? 3.2 : 2.2) + uMoonColor * uMoon.w * (uSnow > .5 ? .2 + .35 * m : .12 + .5 * m) + vec3(.6, .8, .9) * uFlash + min(beamAt(p) * (uSnow > .5 ? .05 : .045), vec3(uSnow > .5 ? 1.6 : 1.1));
  if (drip > .5) lit *= 1.2;
  vC = vec4(lit * ash, a);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;
const FALL_F = /* glsl */ `
uniform float uSnow; varying vec2 vQ; varying vec4 vC; varying float vSplash;
void main(){
  float a, r2 = dot(vQ, vQ);
  if (vSplash > .5) { float r = sqrt(r2); a = smoothstep(.35, .8, r) * smoothstep(1., .85, r); }
  else if (uSnow > .5) a = max(0., 1. - r2); else a = (1. - abs(vQ.x)) * (1. - vQ.y * vQ.y);
  gl_FragColor = vec4(vC.rgb, vC.a * a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/* Пыль в луче и листья живут у земли, одна программа на обоих. */
const DRIFT_V = /* glsl */ `
${GLSL}
attribute vec4 aR;
uniform float uLeaf, uPx; uniform vec3 uBox, uShift;
varying vec2 vQ; varying vec4 vC; varying float vTurn;
void main(){
  float w = aR.w, t = uTime * (.25 + .3 * w);
  vec3 c = cameraPosition, r = aR.xyz * uBox;
  if (uLeaf > .5) { r.xz += uShift.xz * (.6 + .8 * w); r.y -= uShift.y * (.7 + .6 * fract(w * 9.)); r.xz += vec2(sin(uTime * 1.3 + w * 50.), cos(uTime * 1.1 + w * 31.)) * .6; }
  else r.xz += vec2(sin(t * 1.7 + w * 60.) + .5 * sin(t * 3.1 + w * 17.), cos(t * 1.3 + w * 37.) + .5 * cos(t * 2.7 + w * 91.)) * .5 + uShift.xz;
  vec2 xz = c.xz + mod(r.xz - c.xz - uOrigin.xz, uBox.xz) - .5 * uBox.xz; vec2 g = groundAt(xz);
  float y = uLeaf > .5 ? mod(r.y, uBox.y) : .1 + aR.y * uBox.y + .3 * sin(t * 2.3 + w * 20.);
  vec3 p = vec3(xz.x, g.r + y, xz.y), to = c - p; float dist = length(to); to /= dist;
  float a = smoothstep(.8, 2.2, dist) * smoothstep(.5, .38, length((xz - c.xz) / uBox.xz)), s;
  vec3 x = normalize(vec3(to.z, 0., -to.x)), u = cross(to, x), col;
  vQ = position.xy * 2.;
  if (uLeaf > .5) {
    a *= smoothstep(0., .4, y) * smoothstep(uBox.y, uBox.y - 1., y);
    if (a > .01) a *= openSky(p);
    if (a < .01) { vC = vec4(0.); vTurn = 0.; gl_Position = vec4(2., 2., 2., 1.); return; }
    float k = uTime * (2. + 4. * fract(w * 5.)) + w * 40.; vec3 ax = normalize(vec3(sin(w * 70.), .6, cos(w * 45.)));
    x = normalize(cross(ax, vec3(cos(k), sin(k), .3))); u = cross(ax, x); vec3 nn = cross(x, u); vTurn = abs(dot(nn, to));
    s = mix(.035, .065, fract(w * 3.)); u *= .72;
    vec3 tint = mix(vec3(.30, .24, .15), vec3(.16, .13, .10), fract(w * 11.));
    col = tint * (uFogA * 5. + uMoonColor * uMoon.w * .3 + beamAt(p) * .06 + uFlash * .5);
  } else {
    if (a > .01) a *= outside(p);
    if (a < .01) { vC = vec4(0.); gl_Position = vec4(2., 2., 2., 1.); return; }
    /* пылинку видно, только когда на неё светят */
    col = min(beamAt(p) * .05, .55); a *= smoothstep(.01, .08, max(col.r, col.g)) * (.35 + .65 * w);
    if (a < .01) { vC = vec4(0.); gl_Position = vec4(2., 2., 2., 1.); return; }
    s = max(mix(.003, .007, w * w), dist * uPx * .7);
  }
  vC = vec4(col, a);
  gl_Position = projectionMatrix * viewMatrix * vec4(p + (x * vQ.x + u * vQ.y) * s, 1.);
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

/* в тумане дождя нет, но с веток изредка капает */
const PRESET: Record<Kind, Omit<Amounts, 'ash'>> = {
  [Kind.clear]: { mist: 0.65, rain: 0, snow: 0, blizzard: 0, motes: 0.7, leaves: 0.05, cover: 0.5, wind: 0.25 },
  [Kind.fog]: { mist: 1, rain: 0.03, snow: 0, blizzard: 0, motes: 1, leaves: 0, cover: 0.62, wind: 0.1 },
  [Kind.rain]: { mist: 0.85, rain: 0.8, snow: 0, blizzard: 0, motes: 0.1, leaves: 0.08, cover: 0.85, wind: 0.4 },
  [Kind.snow]: { mist: 0.4, rain: 0, snow: 0.7, blizzard: 0, motes: 0.1, leaves: 0, cover: 0.65, wind: 0.2 },
  [Kind.storm]: { mist: 0.65, rain: 1, snow: 0, blizzard: 0, motes: 0, leaves: 0.6, cover: 1, wind: 0.95 },
  [Kind.wind]: { mist: 0.25, rain: 0, snow: 0, blizzard: 0, motes: 0.3, leaves: 1, cover: 0.5, wind: 0.85 },
};

/** ground — World или любая пара height/water; без него земля плоская, y = 0. */
export function createWeather(ground?: Ground): WeatherSystem {
  const land = new GroundWindow(ground), uPx = { value: 0.001 }, was = new Vector3(NaN, 0, 0), ride = new Vector3(), tmp = new Vector3(), cam0 = new Vector3(); sky.tGround.value = land.tex;
  const want: Amounts = { ...PRESET[Kind.clear], ash: 0 }, now: Amounts = { ...want }, keys = Object.keys(want) as (keyof Amounts)[], kinds = Object.keys(PRESET[Kind.clear]) as (keyof Omit<Amounts, 'ash'>)[], uAsh = { value: 0 };
  let speed = 0.25, bolt = 0, boltT = 9, next = 6, stormy = false, seed = 5, snowy = false, last: [Kind, number] | null = null;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

  const quads = (count: number) => {
    const g = new InstancedBufferGeometry(), r = new Float32Array(count * 4); for (let i = 0; i < r.length; i++) r[i] = rnd();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('aR', new InstancedBufferAttribute(r, 4)); g.instanceCount = count; return g;
  };
  const cloud = (name: string, count: number, box: [number, number, number], vs: string, fs: string, own: Record<string, { value: unknown }>, glow = false) => {
    const u = { uBox: { value: new Vector3(...box) }, uShift: { value: new Vector3() }, uVel: { value: new Vector3() } };
    const m = new Mesh(quads(count), new ShaderMaterial({ name, uniforms: uniforms({ uPx, ...u, ...own }), vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, side: DoubleSide, blending: glow ? AdditiveBlending : NormalBlending }));
    return { m, u, count, name };
  };
  const rain = cloud('rain', 2600, [18, 11, 18], FALL_V, FALL_F, { uSnow: { value: 0 }, uAsh: { value: 0 } }), snow = cloud('snow', 2800, [18, 9, 18], FALL_V, FALL_F, { uSnow: { value: 1 }, uAsh });
  const motes = cloud('motes', 700, [16, 4.5, 16], DRIFT_V, DRIFT_F, { uLeaf: { value: 0 } }, true), leaves = cloud('leaves', 160, [26, 7, 26], DRIFT_V, DRIFT_F, { uLeaf: { value: 1 } });
  const parts = [rain, snow, motes, leaves], meshes = parts.map((p) => p.m);
  meshes.forEach((m, i) => { m.frustumCulled = false; m.renderOrder = 50 + i; m.name = parts[i]!.name; m.visible = false; });
  /** едем и заворачиваем: коробка целиком, чтобы числа не росли и не было скачка */
  const move = (p: typeof rain, x: number, y: number, z: number, dt: number) => { p.u.uVel.value.set(x - ride.x, y - ride.y, z - ride.z); p.u.uShift.value.x += x * dt; p.u.uShift.value.y += y * dt; p.u.uShift.value.z += z * dt; };
  const show = (p: typeof rain, a: number, q: number) => { const n = Math.round(p.count * a * q); p.m.visible = n > 0; (p.m.geometry as InstancedBufferGeometry).instanceCount = n; };

  const self: WeatherSystem = {
    want, now,
    /** Въехали в снег или выехали: та же погода, но по-здешнему. */
    get snowy() { return snowy; }, set snowy(v) { if (v === snowy) return; snowy = v; if (last) self.set(last[0], last[1], 4); },
    moved() { land.reset(); },
    set(kind, power = 1, seconds = 6) {
      last = [kind, power]; const p = PRESET[kind], c = PRESET[Kind.clear], k = kind === Kind.clear ? 1 : power;
      for (const a of kinds) want[a] = c[a] + (p[a] - c[a]) * k;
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
      const cam = cam0.setFromMatrixPosition(e.camera.matrixWorld); const o = e.origin; land.update(cam.x + o.x, cam.z + o.z); tmp.subVectors(cam, was).add(o).divideScalar(Math.max(dt, 0.001)); was.copy(cam).add(o);
      if (tmp.lengthSq() < 900) ride.lerp(tmp, Math.min(1, dt * 4));
      const blow = 0.3 + 2.4 * now.wind + 5 * now.blizzard; sky.uDrift.value.x += wx * blow * dt; sky.uDrift.value.y += wz * blow * dt;
      const rw = 1 + 5 * now.wind; move(rain, wx * rw, -15, wz * rw, dt); { const v = rain.u.uShift.value; v.x %= 18; v.y %= 11; v.z %= 18; } show(rain, now.rain, q);
      const sw = 0.4 + 2 * now.wind + 9 * now.blizzard; const white = Math.max(now.snow, now.blizzard); uAsh.value = now.ash / Math.max(0.001, now.ash + white);
      move(snow, wx * sw, -1.1 - 1.6 * now.blizzard + 0.65 * uAsh.value, wz * sw, dt); show(snow, Math.min(1, white + now.ash * 0.7), q);
      const lw = 0.6 + 6 * now.wind; move(leaves, wx * lw, 0.6 + now.wind * 0.5, wz * lw, dt); show(leaves, now.leaves, q);
      move(motes, wx * 0.25, 0, wz * 0.25, dt); show(motes, now.motes, q);
    },
    dispose() { land.tex.dispose(); for (const m of meshes) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } },
  };
  return self;
}
