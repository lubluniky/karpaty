/** Небо: ночь, звёзды, Млечный Путь, луна с ореолом, облака, полоса рассвета. Два вызова отрисовки. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Mesh, Points, ShaderMaterial, Vector3 } from 'three';
import type { Engine, System } from '../../engine/types.ts';
import { shared } from '../../engine/shared.ts';
import { fogU, GLSL, noiseAt, sky, uniforms } from './common.ts';

export interface Sky extends System {
  /** Сила рассвета 0–1: узкая полоса в первой главе, половина неба в последней. */
  dawn: number;
  /** Где на горизонте рассвет и где луна, радианы: yaw как у героя, 0 смотрит на +Z. */
  setDawn(yaw: number): void;
  setMoon(yaw: number, height: number): void;
  /** Восход от 0 до 1 одним числом, без разгона: какое дали, такое и небо. Сначала гаснет луна, с SUNUP над краем земли встаёт солнце. null — обычная ночь. */
  rise(k: number | null): void;
}

/** С какой доли рассвета виден край солнца; до неё только полоса зари. */
export const SUNUP = 0.36;
const DOME_V = /* glsl */ `
varying vec3 vDir;
void main(){
  vec2 p = position.xy;
  vec3 v = vec3((p.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (p.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.);
  vDir = transpose(mat3(viewMatrix)) * v;
  gl_Position = vec4(p, 1., 1.);
}`;
const DOME_F = /* glsl */ `
${GLSL}
varying vec3 vDir;
const vec3 MILK = vec3(.62, .52, -.587);
void main(){
  vec3 d = normalize(vDir), c = skyBase(d);
  float up = smoothstep(.0, .16, d.y);
  if (d.y > 0.) {
    float across = dot(d, MILK), band = exp(-across * across * 16.);
    float dust = textureLod(tNoise, d.xz * .55 + .2, 1.).r, clear = uNight * up * (1. - uMoon.w * .45);
    c += vec3(.55, .8, .85) * band * (.25 + .75 * smoothstep(.3, .8, dust)) * .011 * clear;
    /* луна */
    bool day = uSun.w > 0.; vec3 L = day ? uSun.xyz : uMoon.xyz; float m = dot(d, L), r = acos(min(m, 1.));
    const float R = .031;
    vec3 t = normalize(cross(vec3(0., 1., 0.), L)), b = cross(L, t);
    vec2 q = vec2(dot(d, t), dot(d, b)) / R;
    float disc = smoothstep(1.03, .97, r / R), spots = textureLod(tNoise, q * .17 + .37, 1.).r, limb = sqrt(max(0., 1. - dot(q, q)));
    vec3 moon = vec3(.93, .96, 1.) * mix(.62, 1.12, smoothstep(.3, .62, spots)) * (.6 + .4 * limb) * 1.5; disc *= uDisc;
    float halo = exp(-max(r - R, 0.) * 21.) * .2 + smoothstep(.055, 0., abs(r - .2)) * .006; halo *= uDisc;
    /* солнце: у земли сплющено и красное, дымка съедает низ диска */
    if (day) {
      vec2 e = vec2(dot(d, t), dot(d, b) * mix(1.22, 1.04, sat(uSun.y * 8.))) / .0235; float w = length(e), low = exp(-max(d.y, 0.) * 20.);
      disc = smoothstep(1.04, .95, w) * smoothstep(-.002, .012, d.y);
      moon = mix(vec3(1., .78, .5), vec3(1., .42, .16), low) * (3.2 + 3.4 * sqrt(max(0., 1. - w * w))) * mix(1., .42, low);
      halo = (exp(-max(r - .02, 0.) * 26.) * .9 + exp(-r * 7.) * .22) * uSun.w * smoothstep(-.02, .05, d.y);
    }
    /* облака */
    vec2 p = cloudPlane(d);
    float n = cloudAt(p), k = max(cloudShape(n), uCover * (.5 + .6 * n)) * smoothstep(.015, .2, d.y);
    vec2 toMoon = normalize(cloudPlane(L) - p + 1e-4) * .022;
    float lit = sat((n - textureLod(tNoise, p + toMoon, 0.).r * .68 - .15) * 2.6 + .35), near = pow(max(m, 0.), 7.), thin = 1. - smoothstep(.15, .95, k);
    c += uMoonColor * halo * (1. - k * .35);
    c = mix(c, moon, disc * (1. - k * .8));
    vec3 cloud = mix(uFogB * .85, uFogA * .8, lit * .6) * mix(1.5, 1., uNight);
    cloud += uMoonColor * (near * (.05 + .3 * thin) * lit + .012 * lit);
    if (uDawn.w > .001) { float s = sat(dot(normalize(d.xz), uDawn.xz) * .5 + .5); cloud += uDawnHigh * pow(s, 6.) * uDawn.w * exp(-d.y * 3.5) * (1.1 - lit * .5) * .55; }
    cloud += vec3(.6, .8, .9) * uFlash * (.15 + .85 * n * n);
    c = mix(c, cloud, k * .88 * (1. - disc * .7));
  }
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const STAR_V = /* glsl */ `
${GLSL}
attribute vec2 aStar; /* яркость, фаза */
uniform float uPixel;
varying vec3 vC;
void main(){
  vec3 d = position;
  float n = cloudAt(cloudPlane(d)), k = max(cloudShape(n), uCover * (.5 + .6 * n));
  float tw = .72 + .28 * sin(uTime * (1.3 + fract(aStar.y * 7.3) * 3.2) + aStar.y * 40.) ;
  tw = mix(tw, 1., sat(d.y * 1.1));
  float moon = 1. - uMoon.w * .8 * smoothstep(.72, .995, dot(d, uMoon.xyz));
  float a = aStar.x * tw * (1. - k) * (1. - k) * smoothstep(.03, .3, d.y) * uNight * uNight * moon;
  vC = mix(vec3(.62, .88, 1.), vec3(1., .86, .7), step(.82, fract(aStar.y * 13.7))) * a;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * d, 1.);
  gl_Position = a < .02 ? vec4(2., 2., 2., 1.) : vec4(p.xy, p.w * .99999, p.w);
  gl_PointSize = (1.3 + 2.4 * aStar.x * aStar.x) * uPixel;
}`;
const STAR_F = /* glsl */ `
varying vec3 vC;
void main(){
  vec2 q = gl_PointCoord * 2. - 1.;
  float a = max(0., 1. - dot(q, q));
  gl_FragColor = vec4(vC * a * a * 1.5, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky(): Sky {
  const tri = new BufferGeometry();
  tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const dome = new Mesh(tri, new ShaderMaterial({ name: 'sky', uniforms: uniforms({}), vertexShader: DOME_V, fragmentShader: DOME_F, depthWrite: false }));
  dome.frustumCulled = false; dome.renderOrder = 1000; dome.name = 'sky'; // после всей земли: закрытое небо не считается

  const COUNT = 1500, pos = new Float32Array(COUNT * 3), star = new Float32Array(COUNT * 2), milk = new Vector3(0.62, 0.52, -0.587).normalize(), v = new Vector3();
  let s = 7; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < COUNT; i++) {
    do v.set(rnd() * 2 - 1, rnd(), rnd() * 2 - 1); while (v.lengthSq() > 1 || v.lengthSq() < 0.01);
    v.normalize();
    if (i % 3 === 0) { v.addScaledVector(milk, -v.dot(milk) * (0.75 + rnd() * 0.2)).normalize(); if (v.y < 0) v.negate(); }
    v.toArray(pos, i * 3); star[i * 2] = 0.16 + 0.84 * Math.pow(rnd(), i % 3 === 0 ? 9 : 5); star[i * 2 + 1] = rnd();
  }
  const sg = new BufferGeometry(); sg.setAttribute('position', new BufferAttribute(pos, 3)); sg.setAttribute('aStar', new BufferAttribute(star, 2));
  const uPixel = { value: 1 };
  const stars = new Points(sg, new ShaderMaterial({ name: 'stars', uniforms: uniforms({ uPixel }), vertexShader: STAR_V, fragmentShader: STAR_F, blending: AdditiveBlending, transparent: true, depthWrite: false }));
  stars.frustumCulled = false; stars.renderOrder = -100; stars.name = 'stars';

  const moon = shared.uMoon.value, at = shared.uDawn.value;
  const warm = new Color('#ff9a4e'), gold = new Color('#ffd09a'), cold = sky.uMoonColor.value.clone(); let up: number | null = null; const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const night = { x: 0, y: 0, z: 0 }; const self: Sky = {
    dawn: 0,
    setDawn(yaw) { at.x = Math.sin(yaw); at.y = 0; at.z = Math.cos(yaw); },
    setMoon(yaw, h) { moon.x = Math.sin(yaw) * Math.cos(h); moon.y = Math.sin(h); moon.z = Math.cos(yaw) * Math.cos(h); },
    rise(k) {
      if (k === null && up === null) return; // рассвета и не было: цвет луны мог задать файл места
      if (up === null && k !== null) { night.x = moon.x; night.y = moon.y; night.z = moon.z; } else if (up !== null && k === null) { moon.x = night.x; moon.y = night.y; moon.z = night.z; }
      up = k; const sun = sky.uSun.value, c = fogU.uFogSun.value;
      if (k === null) { sun.w = 0; sky.uDisc.value = 1; c.setScalar(0); sky.uMoonColor.value.copy(cold); return; }
      at.w = self.dawn = 0.12 + 0.42 * ss(0, 0.7, k); sky.uDisc.value = 1 - ss(0.05, SUNUP - 0.06, k);
      const day = k > SUNUP - 0.04, y = -0.03 + 0.108 * ss(SUNUP - 0.04, 1.1, k), t = ss(SUNUP, 0.95, k), far = Math.hypot(1, y);
      sun.set(at.x / far, y / far, at.z / far, day ? Math.max(0.001, t) : 0);
      // Свет сразу идёт оттуда, где солнце будет в конце: иначе тени крон пришлось бы пересчитывать на ходу.
      if (day) { moon.x = at.x * 0.9957; moon.y = 0.093; moon.z = at.z * 0.9957; moon.w = t; sky.uMoonColor.value.lerpColors(warm, gold, t); }
      else { moon.x = night.x; moon.y = night.y; moon.z = night.z; moon.w = sky.uDisc.value; sky.uMoonColor.value.copy(cold); }
      fogU.uFogSunDir.value.set(at.x, 0.03, at.z).normalize(); c.setRGB(0.62, 0.27, 0.1).multiplyScalar(0.07 * ss(0.08, SUNUP, k) + 0.3 * t);
    },
    init(e) { e.scene.add(dome, stars); },
    update(dt, e) {
      const wind = shared.uWind.value, u = sky.uCloud.value, run = dt * (0.0011 + 0.0035 * wind.z);
      u.x = (u.x - wind.x * run) % 10; u.y = (u.y - wind.y * run) % 10; // 10 целых повторов и у мелкого слоя
      // та же формула, что cloudAt: облако закрыло луну — гаснут дорожка и свет
      const k = 0.085 / (Math.max(0, moon.y) + 0.16), x = moon.x * k + u.x, z = moon.z * k + u.y;
      const n = noiseAt(x, z) * 0.68 + noiseAt(x * 3.1 + u.x * 0.7, z * 3.1 + u.y * 0.7) * 0.32, edge = 0.74 - 0.54 * sky.uCover.value, t = Math.min(1, Math.max(0, (n - edge) / 0.3));
      const want = (1 - 0.8 * t * t * (3 - 2 * t)) * (0.45 + 0.55 * shared.uNight.value) * (1 - 0.6 * at.w);
      if (up === null) { moon.w += (want - moon.w) * Math.min(1, dt * 1.5); at.w += (self.dawn - at.w) * Math.min(1, dt * 0.8); }
      uPixel.value = e.stats.dpr;
      stars.visible = shared.uNight.value > 0.15;
    },
    dispose() { self.rise(null); for (const m of [dome, stars]) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } },
  };
  self.setMoon(-0.41, 0.42); self.setDawn(0.93);
  return self;
}
