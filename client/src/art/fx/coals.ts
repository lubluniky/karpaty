/** Угли и обугленные поленья: один вызов на все костры, жар дышит по трещинам. */
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { noise3 } from './noise.ts';

export const MAX_COALS = 12;

let seed = 21;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 8) / 16777216; };
const wob = (x: number, y: number, z: number) => Math.sin(x * 9.1 + y * 5.3) * 0.5 + Math.sin(y * 11.7 + z * 7.9 + 1.3) * 0.5 + Math.sin(z * 13.1 + x * 4.7 + 2.1) * 0.4;

/** Радиус очага в этой геометрии около 0.5 м, дальше масштаб задаёт уровень костра. */
function build(): BufferGeometry {
  const P: number[] = [], H: number[] = [], I: number[] = [];
  const v = new Vector3(), q = new Quaternion(), a = new Vector3();
  // огарок-уголь: сплюснутый шар с рваной поверхностью
  const lump = (cx: number, cy: number, cz: number, s: number) => {
    const base = P.length / 3, U = 7, V = 5, k = rnd() * 50;
    q.setFromAxisAngle(a.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), rnd() * 6);
    const sx = s * (0.8 + rnd() * 0.7), sy = s * (0.55 + rnd() * 0.35), sz = s * (0.7 + rnd() * 0.5);
    for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) {
      const th = (i / U) * Math.PI * 2, ph = (j / V) * Math.PI, ii = i % U;
      const w = 1 + 0.22 * wob(Math.cos((ii / U) * 6.283) * Math.sin(ph) * 0.4 + k, Math.cos(ph) * 0.4, Math.sin((ii / U) * 6.283) * Math.sin(ph) * 0.4 - k);
      v.set(Math.cos(th) * Math.sin(ph) * sx, Math.cos(ph) * sy, Math.sin(th) * Math.sin(ph) * sz).multiplyScalar(w).applyQuaternion(q);
      P.push(cx + v.x, Math.max(cy + v.y, -0.02), cz + v.z); H.push(Math.max(0, 1.12 - Math.hypot(cx, cz) / 0.46));
      if (i < U && j < V) { const o = base + j * (U + 1) + i; I.push(o, o + 1, o + U + 1, o + 1, o + U + 2, o + U + 1); }
    }
  };
  const log = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number) => {
    const base = P.length / 3, U = 10, V = 12, k = rnd() * 30, d = new Vector3(x1 - x0, y1 - y0, z1 - z0), n = d.clone().normalize();
    const e1 = new Vector3(0, 1, 0).cross(n).normalize(), e2 = n.clone().cross(e1);
    for (let j = -1; j <= V + 1; j++) for (let i = 0; i <= U; i++) {
      const u = Math.max(0, Math.min(1, j / V)), th = ((i % U) / U) * Math.PI * 2, cap = j < 0 || j > V ? 0.0 : 1;
      const taper = 1 - 0.18 * u + (u > 0.93 ? -(u - 0.93) * 2.2 : 0);
      const rr = r * cap * taper * (1 + 0.10 * wob(Math.cos(th) * 0.5 + k, u * 1.7, Math.sin(th) * 0.5) + 0.05 * Math.sin(th * 5 + u * 3));
      const px = x0 + d.x * u + (e1.x * Math.cos(th) + e2.x * Math.sin(th)) * rr, py = y0 + d.y * u + (e1.y * Math.cos(th) + e2.y * Math.sin(th)) * rr, pz = z0 + d.z * u + (e1.z * Math.cos(th) + e2.z * Math.sin(th)) * rr;
      P.push(px, py, pz); H.push(Math.max(0, Math.min(1, (u - 0.38) * 1.75)));
      if (i < U && j < V + 1) { const o = base + (j + 1) * (U + 1) + i; I.push(o, o + 1, o + U + 1, o + 1, o + U + 2, o + U + 1); }
    }
  };
  for (let i = 0; i < 46; i++) { const r = Math.sqrt(rnd()) * 0.44, t = rnd() * 6.283, s = 0.035 + rnd() * 0.04; lump(Math.cos(t) * r, 0.02 + (0.44 - r) * 0.16 * rnd() + 0.01, Math.sin(t) * r, s); }
  // поленья звездой, внутренние концы приподняты и горят
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) * 6.283 + (rnd() - 0.5) * 0.45, t2 = t + 2.7 + (rnd() - 0.5) * 0.5, R = 0.60 + rnd() * 0.1, up = 0.20 + rnd() * 0.12 + (i % 2) * 0.07;
    log(Math.cos(t) * R, 0.055, Math.sin(t) * R, Math.cos(t2) * 0.07, up, Math.sin(t2) * 0.07, 0.056 + rnd() * 0.018);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aHot', new BufferAttribute(new Float32Array(H), 1)); g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

export class Coals {
  readonly mesh: InstancedMesh<BufferGeometry, MeshStandardMaterial>;
  readonly heat: InstancedBufferAttribute;
  private uTime = { value: 0 };
  constructor() {
    const g = build();
    this.heat = new InstancedBufferAttribute(new Float32Array(MAX_COALS), 1); this.heat.setUsage(DynamicDrawUsage); g.setAttribute('iHeat', this.heat);
    const m = new MeshStandardMaterial({ color: 0x1b1614, roughness: 0.92, metalness: 0 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uNoise = { value: noise3() }; s.uniforms.uTime = this.uTime;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHot, iHeat; varying float vHot; varying vec3 vOP; varying float vUp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHot = aHot * iHeat; vOP = position; vUp = normal.y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler3D uNoise; uniform float uTime; varying float vHot; varying vec3 vOP; varying float vUp;')
        .replace('#include <color_fragment>', `
          vec4 nA = texture(uNoise, vOP * 2.6), nB = texture(uNoise, vOP * 6.3 + 0.37);
          float ash = smoothstep(0.46, 0.72, nA.b + vUp * 0.16) * smoothstep(0.15, 0.7, vHot + 0.15);
          diffuseColor.rgb = mix(diffuseColor.rgb * (0.55 + nB.b * 0.9), vec3(0.34, 0.31, 0.29), ash * 0.75);`)
        .replace('#include <emissivemap_fragment>', `
          float br = texture(uNoise, vOP * 0.8 + vec3(0.0, -uTime * 0.045, uTime * 0.03)).r, br2 = texture(uNoise, vOP * 1.9 + vec3(uTime * 0.09, 0.0, 0.0)).g;
          float crack = smoothstep(0.52, 0.92, nB.a * 0.62 + nA.a * 0.5);
          float hh = vHot * (0.55 + 1.05 * smoothstep(0.30, 0.68, br * 0.65 + br2 * 0.35));
          float gl = hh * (0.22 + 1.15 * crack) + smoothstep(0.62, 1.25, hh) * 0.55;
          gl *= 1.0 - ash * 0.62;
          vec3 em = vec3(0.80, 0.045, 0.004) * smoothstep(0.04, 0.42, gl) * 1.5 + vec3(2.4, 0.52, 0.04) * smoothstep(0.32, 0.85, gl) + vec3(2.6, 1.55, 0.42) * smoothstep(0.80, 1.45, gl);
          totalEmissiveRadiance += em;`);
    };
    this.mesh = new InstancedMesh(g, m, MAX_COALS); this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.name = 'fx-coals';
  }
  set(i: number, m: Matrix4, heat: number): void { this.mesh.setMatrixAt(i, m); this.heat.setX(i, heat); }
  commit(count: number, time: number): void {
    this.mesh.count = count; this.mesh.visible = count > 0; this.uTime.value = time;
    if (count) { this.mesh.instanceMatrix.needsUpdate = true; this.heat.needsUpdate = true; }
  }
}
