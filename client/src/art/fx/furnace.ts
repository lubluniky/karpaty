/** Топка паровоза: раскалённый слой угля, обмуровка и пламя за шуровкой. Ничего прозрачного, кроме самих языков. */
import { MeshBasicMaterial, Vector3, type Mesh, type Object3D } from 'three';
import type { Fx } from './system.ts';
import type { Fire, FireLight } from './fire.ts';
import { noise3 } from './noise.ts';
import { dressDials } from './dials.ts';

const head = 'uniform sampler3D uNoise; uniform float uTime, uHeat; varying vec3 vOP;';
/** bed: уголь с тёмной коркой и жаром в щелях; wall: кирпич и связи, накал сильнее у огня и пляшет вместе с ним. */
const bed = /* glsl */ `
  float a = texture(uNoise, vOP * 2.1).b, b = texture(uNoise, vOP * 5.3 + 0.4).a, c = texture(uNoise, vOP * 11.0).b;
  float br = texture(uNoise, vOP * 0.7 + vec3(uTime * 0.05, -uTime * 0.07, 0.0)).r, fl = texture(uNoise, vOP * 1.6 + vec3(0.0, -uTime * 0.42, uTime * 0.11)).g;
  float g = (a * 0.55 + b * 0.55 + (c - 0.5) * 0.4) * (0.45 + 1.1 * smoothstep(0.30, 0.66, br * 0.55 + fl * 0.45)) * uHeat;
  vec3 col = vec3(0.012, 0.007, 0.005) + vec3(1.0, 0.055, 0.004) * smoothstep(0.10, 0.46, g) * 1.5 + vec3(3.2, 0.85, 0.07) * smoothstep(0.36, 0.72, g) + vec3(3.4, 2.4, 0.9) * smoothstep(0.66, 1.05, g);`;
const wall = /* glsl */ `
  float a = texture(uNoise, vOP * 1.7).b, b = texture(uNoise, vOP * 6.1).b, fl = texture(uNoise, vOP * 0.9 + vec3(0.0, -uTime * 0.55, 0.0)).r;
  float h = smoothstep(2.25, 1.25, vOP.y), g = h * (0.35 + 1.1 * smoothstep(0.30, 0.70, fl)) * (0.6 + 0.8 * a) * uHeat;
  vec3 col = (vec3(0.030, 0.012, 0.006) + vec3(1.0, 0.10, 0.008) * smoothstep(0.05, 0.60, g) * 1.4 + vec3(2.6, 0.85, 0.12) * smoothstep(0.50, 1.10, g)) * (0.6 + 0.8 * b);`;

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
    const m = new MeshBasicMaterial({ fog: false, toneMapped: false });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uni);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = (modelMatrix * vec4(position, 1.0)).xyz - modelMatrix[3].xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${head}`).replace('#include <color_fragment>', `${code}\ndiffuseColor.rgb = col;`);
    };
    m.customProgramCacheKey = () => code;
    return m;
  };
  const bedM = make(bed), wallM = make(wall), dials = dressDials(cab), is = (o: Object3D, n: string) => o.name.startsWith(n) || !!o.parent?.name.startsWith(n);
  cab.traverse((o) => { const q = o as Mesh; if (!q.isMesh) return; const m = is(o, 'glow.firebed') ? bedM : is(o, 'glow.furnace') ? wallM : null; if (m) { q.material = m; q.castShadow = q.receiveShadow = false; } });
  const fires: Fire[] = [];
  for (const [x, z, k] of [[-0.17, -0.62, 1], [0.15, -0.55, 0.9], [0.02, -0.25, 1.15]] as const) { const f = fx.flame('furnace'); f.root.position.set(x, 1.34, z); f.root.scale.setScalar(k); cab.add(f.root); f.frame = 1; f.carrier = cab; fires.push(f); }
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
      v.glow = heat * (0.04 + 0.96 * door) * (1 + w * 0.10 + flash * 0.7);
      for (const f of fires) { f.setLevel(heat); f.update(dt); }
      cab.localToWorld(light.pos.set(w * 0.02, 1.64 + w * 0.015, -1.16)); light.intensity = 9 * v.glow;
    },
    dispose() { fx.particles.leave(1); for (const f of fires) f.dispose(); for (const m of [bedM, wallM, ...dials]) m.dispose(); },
  };
  return v;
}
