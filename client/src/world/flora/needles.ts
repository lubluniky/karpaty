/** Хвоя и щепки от удара. Полёт целиком в шейдере: процессор только записывает, откуда и когда. */
import { BufferAttribute, DoubleSide, DynamicDrawUsage, InstancedBufferGeometry, InstancedBufferAttribute, Mesh, MeshLambertMaterial } from 'three';
import { shared } from '../../engine/shared.ts';

const CAP = 320, LIFE = 4;
export function createNeedles() {
  const g = new InstancedBufferGeometry(), A = new InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(DynamicDrawUsage), B = new InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(DynamicDrawUsage); let head = 0, until = -1;
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iA', A); g.setAttribute('iB', B); g.instanceCount = 0; for (let i = 0; i < CAP; i++) A.setW(i, -99);
  const m = new MeshLambertMaterial({ side: DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: shared.uTime, uOrigin: shared.uOrigin, uWind: shared.uWind });
    // iA: откуда и когда; iB: скорость и размер (меньше нуля — щепка)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iA; attribute vec4 iB; uniform float uTime; uniform vec3 uOrigin; uniform vec3 uWind; varying float vChip;')
      .replace('#include <beginnormal_vertex>', /* glsl */`float t = uTime - iA.w, sz = abs(iB.w), h = fract(iA.x * 7.13 + iA.z * 3.7) * 6.28; vChip = step(iB.w, 0.);
        float live = step(0., t) * step(t, ${LIFE}.), g = mix(1.6, 9., vChip), a = h + t * mix(5., 14., vChip), b = h * 2. + t * 7.; vec3 u = vec3(cos(a), sin(b) * .6, sin(a)), w = vec3(-sin(a) * sin(b), cos(b), cos(a) * sin(b));
        vec3 c = iA.xyz - uOrigin + iB.xyz * (1. - exp(-t * 2.2)) / 2.2 - vec3(0., g * t * t / (1. + t * mix(2.2, .25, vChip)), 0.) + vec3(uWind.x, 0., uWind.y) * uWind.z * t * (1. - vChip) * .5;
        vec3 transformed = c + (u * position.x * mix(.09, .17, vChip) + w * position.y) * sz * live, objectNormal = normalize(cross(u, w) + vec3(0., .4, 0.));`).replace('#include <begin_vertex>', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vChip;').replace('#include <map_fragment>', 'diffuseColor.rgb *= mix(vec3(.06, .075, .035), vec3(.5, .36, .2), vChip);');
  };
  m.customProgramCacheKey = () => 'forest-needles';
  const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.name = 'хвоя';
  return {
    mesh,
    /** n штук: хвоя сыплется с высоты up, chips щепок летит из-под топора. */
    burst(x: number, y: number, z: number, n: number, up: number, dir: number, chips = 18, wait = 0) {
      const t = shared.uTime.value + wait;
      for (let i = 0; i < n + chips; i++) {
        const k = head++ % CAP, chip = i >= n, a = Math.random() * 6.283, r = chip ? 0.25 : 0.4 + Math.random() * 1.8, q = dir + Math.PI + (Math.random() - 0.5) * 1.7, v = chip ? 1.2 + Math.random() * 2.6 : Math.random() * 0.5;
        A.setXYZW(k, x + Math.sin(chip ? q : a) * r, y + (chip ? 0.95 + Math.random() * 0.15 : up * (0.35 + Math.random() * 0.65)), z + Math.cos(chip ? q : a) * r, t + (chip ? 0 : Math.random() * 0.5)); B.setXYZW(k, Math.sin(q) * v, chip ? 1 + Math.random() * 2.4 : 0, Math.cos(q) * v, chip ? -(0.004 + Math.random() * Math.random() * 0.013) : 0.014 + Math.random() * 0.012);
      }
      A.needsUpdate = B.needsUpdate = true; until = Math.max(until, t + LIFE + 0.6); g.instanceCount = CAP;
    },
    /** Крона легла: хвоя и сор взлетают вдоль ствола в обе стороны. rise — подъём земли по ходу. */
    thud(x: number, y: number, z: number, n: number, dir: number, len: number, rise: number, wait: number) {
      const t = shared.uTime.value + wait, sx = Math.sin(dir), sz = Math.cos(dir);
      for (let i = 0; i < n; i++) {
        const k = head++ % CAP, q = len * (0.08 + 0.85 * Math.random()), s = (Math.random() - 0.5) * 5, v = Math.sign(s) * (0.8 + Math.random() * 2.6), chip = i % 6 === 0;
        A.setXYZW(k, x + sx * q + sz * s, y + rise * q + 0.15 + Math.random() * 0.8, z + sz * q - sx * s, t + q / len * 0.06 + Math.random() * 0.05); B.setXYZW(k, sz * v + sx * 0.8, 1.6 + Math.random() * 3.4, -sx * v + sz * 0.8, chip ? -(0.006 + Math.random() * 0.012) : 0.016 + Math.random() * 0.016);
      }
      A.needsUpdate = B.needsUpdate = true; until = Math.max(until, t + LIFE + 0.6); g.instanceCount = CAP;
    },
    update() { if (g.instanceCount && shared.uTime.value > until) g.instanceCount = 0; },
    dispose() { mesh.removeFromParent(); g.dispose(); m.dispose(); },
  };
}
