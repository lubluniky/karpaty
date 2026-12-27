/** Топка паровоза: раскалённый слой угля, обмуровка и пламя за шуровкой. Ничего прозрачного, кроме самих языков. */
import { DoubleSide, Matrix4, MeshBasicMaterial, Vector3, type Mesh, type Object3D } from 'three';
import type { Fx } from './system.ts';
import type { Fire, FireLight } from './fire.ts';
import { noise3 } from './noise.ts';
import { dressDials } from './dials.ts';

const head = /* glsl */ `uniform sampler3D uNoise; uniform float uTime, uHeat; varying vec3 vOP;
vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }`;
/** bed: куски угля по 6–8 см, корка тёмная с пеплом, жар светит из щелей и гуляет пятнами; wall: кирпич, накал сильнее у огня и пляшет вместе с ним; изнанка тёмная: снаружи её видно между котлом и баком. */
const bed = /* glsl */ `
  vec2 p = vOP.xz * 13.0 + (texture(uNoise, vOP * 1.9).rg - 0.5) * 1.6, i = floor(p), f = p - i; float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), r = o + h2(i + o + 40.0) - f; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; id = i + o; } else if (d < d2) d2 = d; }
  float gap = 1.0 - smoothstep(0.03, 0.42, sqrt(d2) - sqrt(d1)), rnd = h2(id + 7.0).x, fine = texture(uNoise, vOP * 9.0).b, ash = texture(uNoise, vOP * 4.3 + 0.4).a;
  float br = texture(uNoise, vOP * 0.7 + vec3(uTime * 0.05, -uTime * 0.07, 0.0)).r, fl = texture(uNoise, vOP * 1.6 + vec3(0.0, -uTime * 0.42, uTime * 0.11)).g;
  float hot = smoothstep(0.30, 0.68, br * 0.55 + fl * 0.45), g = (0.16 + 0.42 * hot + gap * (0.34 + 0.26 * hot) + (fine - 0.5) * 0.38 + (rnd - 0.6) * 0.30) * uHeat;
  vec3 col = vec3(0.012, 0.008, 0.006) + vec3(0.09, 0.045, 0.028) * smoothstep(0.45, 0.75, ash) * (1.0 - gap) * uHeat
    + vec3(0.95, 0.050, 0.004) * smoothstep(0.12, 0.50, g) + vec3(1.7, 0.52, 0.045) * smoothstep(0.42, 0.80, g) + vec3(1.9, 1.35, 0.42) * smoothstep(0.78, 1.15, g);`;
const wall = /* glsl */ `
  float a = texture(uNoise, vOP * 1.7).b, b = texture(uNoise, vOP * 6.1).b, fl = texture(uNoise, vOP * 0.9 + vec3(0.0, -uTime * 0.55, 0.0)).r;
  float h = smoothstep(2.35, 1.30, vOP.y) * (0.30 + 0.60 * smoothstep(-1.00, -0.62, vOP.z)), g = h * (0.35 + 1.1 * smoothstep(0.30, 0.70, fl)) * (0.6 + 0.8 * a) * uHeat;
  vec3 col = (vec3(0.030, 0.012, 0.006) + vec3(1.0, 0.10, 0.008) * smoothstep(0.05, 0.60, g) * 1.4 + vec3(2.6, 0.85, 0.12) * smoothstep(0.50, 1.10, g)) * (0.6 + 0.8 * b); if (!gl_FrontFacing) col = vec3(0.012, 0.011, 0.010);`;

export interface FurnaceView {
  /** Свет из открытой дверцы: в сцену его ставит кабина. */ readonly light: FireLight;
  /** Множитель канала «огонь» в карте света, дрожит вместе с пламенем. */ glow: number;
  /** 0 — погасла, 1 — полный жар. */ setHeat(x: number): void;
  /** 0 — дверца закрыта, 1 — настежь. */ setDoor(x: number): void;
  /** Подбросили: вспышка и искры из шуровки. */ stoke(): void;
  update(dt: number): void; dispose(): void;
}

/** cab — корень модели кабины; в ней есть glow.firebed и glow.furnace. */
export function createFurnace(fx: Fx, cab: Object3D): FurnaceView {
  const uni = { uNoise: { value: noise3() }, uTime: { value: 0 }, uHeat: { value: 1 } };
  const make = (code: string) => {
    const rel = { value: new Matrix4() }, m = new MeshBasicMaterial({ fog: false, toneMapped: false });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uni, { uRel: rel });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; uniform mat4 uRel;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = (uRel * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${head}`).replace('#include <color_fragment>', `${code}\ndiffuseColor.rgb = col;`);
    };
    m.customProgramCacheKey = () => code;
    return Object.assign(m, { rel: rel.value });
  };
  const bedM = make(bed), wallM = Object.assign(make(wall), { side: DoubleSide, fog: true }), dials = dressDials(cab), is = (o: Object3D, n: string) => o.name.startsWith(n) || !!o.parent?.name.startsWith(n);
  cab.updateWorldMatrix(true, true); const inv = cab.matrixWorld.clone().invert();
  cab.traverse((o) => { const q = o as Mesh; if (!q.isMesh) return; const m = is(o, 'glow.firebed') ? bedM : is(o, 'glow.furnace') ? wallM : null; if (m) { q.material = m; m.rel.multiplyMatrices(inv, q.matrixWorld);        // узор привязан к паровозу: на поворотах не ползёт
    q.castShadow = q.receiveShadow = false; } });
  const fires: Fire[] = [];
  // Передние языки у самой шуровки: стоящий человек смотрит вниз и видит только край углей, а огонь нужен и там.
  for (const [x, y, z, k] of [[-0.10, 1.38, -0.80, 0.62], [0.11, 1.37, -0.76, 0.54], [0.0, 1.34, -0.42, 1.1]] as const) { const f = fx.flame('furnace'); f.root.position.set(x, y, z); f.root.scale.setScalar(k); cab.add(f.root); f.frame = 1; f.carrier = cab; fires.push(f); }
  fx.particles.carry(1, cab, new Vector3(-1.2, 0.9, -3.45), new Vector3(1.2, 3.4, 0.25));
  const mouth = new Vector3(0, 1.64, -1.16), light: FireLight = { pos: mouth.clone(), color: 0xff7a2e, intensity: 0, range: 7 };
  let heat = 1, door = 1, flash = 0, t = 0;
  const v: FurnaceView = {
    light, glow: 1,
    setHeat(x) { heat = x; }, setDoor(x) { door = x; },
    stoke() {
      flash = 1; const p = fx.particles; for (const f of fires) f.flare();
      mouth.set(0, 1.60, -1.10);
      for (let i = 0; i < 26; i++) p.spawn('spark', mouth.x + (p.rnd() - 0.5) * 0.25, mouth.y + (p.rnd() - 0.5) * 0.15, mouth.z, (p.rnd() - 0.5) * 0.8, 0.4 + p.rnd() * 0.9, -0.5 - p.rnd() * 1.4, 0.8, 0.45, 1.06, 1);
    },
    update(dt) {
      t += dt; flash = Math.max(0, flash - dt * 1.1); uni.uTime.value = t; uni.uHeat.value = heat * (1 + flash * 0.5);
      const w = Math.sin(t * 7.3) * 0.4 + Math.sin(t * 13.7 + 1) * 0.28 + Math.sin(t * 23.9 + 2) * 0.18 + Math.sin(t * 2.9) * 0.4;
      v.glow = heat * (0.28 + 0.72 * door) * (1 + w * 0.10 + flash * 0.7);
      for (const f of fires) { f.setLevel(heat); f.update(dt); }
      cab.localToWorld(light.pos.set(w * 0.02, 1.64 + w * 0.015, -1.16)); light.intensity = 9 * v.glow;
    },
    dispose() { fx.hearth = null; fx.particles.leave(1); for (const f of fires) f.dispose(); for (const m of [bedM, wallM, ...dials]) m.dispose(); },
  };
  fx.hearth = v.stoke; return v;
}
