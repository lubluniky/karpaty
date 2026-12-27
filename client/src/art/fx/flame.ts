/**
 * Пламя. Один вызов отрисовки на все огни сцены: костры, факелы, фонари, маяк.
 * Каждый огонь — короткий луч сквозь объём шума внутри плотной плашки, поэтому он объёмный со всех сторон,
 * и при этом пиксель красится один раз, без стопки прозрачных плоскостей.
 */
import {
  BufferAttribute, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, ShaderMaterial, Sphere, Vector3,
} from 'three';
import { shared } from '../../engine/shared.ts';
import { noise3 } from './noise.ts';

const STRIDE = 12;
export const MAX_FLAMES = 64;

const vert = /* glsl */ `
attribute vec4 f0; // xyz низ огня, w высота
attribute vec4 f1; // радиус в долях высоты, жар, зерно, частота языков
attribute vec4 f2; // ветер xz, болтанка, прозрачность
uniform vec3 uShift; // насколько уехал ноль сцены с тех пор, как огни записаны
varying vec3 vW;
flat varying vec4 vA, vB, vC;
void main() {
  vec3 base = f0.xyz + uShift; vA = vec4(base, f0.w); vB = f1; vC = f2;
  float Rm = f1.x * 1.3 + 0.10 + length(f2.xy);
  vec3 c = vec3(0.0, 0.52, 0.0), view = cameraPosition - (base + c * f0.w);
  float dist = length(view); view /= dist;
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), view + vec3(1e-4, 0.0, 0.0))), up = cross(view, right);
  float ce = max(up.y, 0.0), se = abs(view.y);
  float ext = 0.56 * ce + Rm * se;
  // низ уже, верх чуть шире: пустых пикселей по углам меньше
  vec2 q = position.xy;
  vec3 w = base + (c + right * q.x * Rm + up * q.y * ext) * f0.w;
  vW = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  // глубина — от оси огня с запасом к камере: передние поленья закрывают пламя, задние им накрыты, земля не режет
  float ay = clamp(0.52 + q.y * ext / max(ce, 0.35), 0.0, 1.0);
  vec3 dp = base + vec3(0.0, ay * f0.w, 0.0) + view * f1.x * f0.w * 0.55;
  vec4 dc = projectionMatrix * viewMatrix * vec4(dp, 1.0);
  gl_Position.z = dc.z / dc.w * gl_Position.w;
  if (f1.y <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const frag = /* glsl */ `
uniform sampler3D uNoise;
uniform float uTime; uniform int uSteps;
varying vec3 vW;
flat varying vec4 vA, vB, vC;

float field(vec3 p) {
  float y = p.y, sd = vB.z;
  p.xz -= vC.xy * y * (0.35 + y * 0.65);
  vec3 w = texture(uNoise, vec3(p.x * 0.45, y * 0.40 - uTime * 0.50, p.z * 0.45) + sd).rgb - 0.5;
  p.xz += w.rg * (0.05 + 0.62 * y) * vC.z;
  float r = length(p.xz) / vB.x;
  float prof = sqrt(smoothstep(-0.05, 0.17, y)) * pow(max(1.0 - y, 0.0), 0.85) * 1.08;
  vec4 n = texture(uNoise, vec3(p.x * vB.w, y * vB.w * 0.34 - uTime * 0.86, p.z * vB.w) + sd * 1.7);
  return prof - r + (n.r - 0.5) * (0.55 + 2.1 * y) + (n.b - 0.5) * (0.16 + 0.42 * y);
}

void main() {
  float H = vA.w, Rm = vB.x * 1.3 + 0.10 + length(vC.xy);
  vec3 ro = (cameraPosition - vA.xyz) / H, rd = normalize(vW - cameraPosition);
  float a = dot(rd.xz, rd.xz) + 1e-6, b = dot(ro.xz, rd.xz), c = dot(ro.xz, ro.xz) - Rm * Rm, h = b * b - a * c;
  if (h <= 0.0) discard;
  h = sqrt(h);
  float ry = abs(rd.y) < 1e-4 ? 1e-4 : rd.y, y0 = -ro.y / ry, y1 = (1.08 - ro.y) / ry;
  float t0 = max(max((-b - h) / a, min(y0, y1)), 0.0), t1 = min((-b + h) / a, max(y0, y1));
  if (t1 <= t0) discard;
  float ds = (t1 - t0) / float(uSteps);
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 7.13);
  float acc = 0.0, wy = 0.0, peak = 0.0;
  for (int i = 0; i < uSteps; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + j) * ds);
    float d = field(p);
    if (d > 0.0) { float k = min(d, 1.1) * ds; acc += k; wy += k * p.y; peak = max(peak, d); }
  }
  if (acc <= 0.0) discard;
  float y = wy / acc;
  // толщина по лучу и есть жар: тонкий край красный, толща кремовая
  float x = acc / vB.x * vB.y * mix(1.35, 0.95, y);
  x = mix(x, peak * vB.y, 0.25);
  vec3 col = mix(vec3(0.70, 0.050, 0.006), vec3(1.55, 0.235, 0.018), smoothstep(0.015, 0.12, x));
  col = mix(col, vec3(3.1, 0.92, 0.10), smoothstep(0.10, 0.30, x));
  col = mix(col, vec3(4.6, 2.35, 0.62), smoothstep(0.26, 0.62, x));
  col = mix(col, vec3(5.6, 3.7, 1.55), smoothstep(0.60, 1.15, x));
  float al = smoothstep(0.0, 0.075, x) * vC.w;
  // у самых углей пламя прозрачное и чуть холоднее
  float foot = smoothstep(0.0, 0.16, y);
  al *= mix(0.55, 1.0, foot);
  gl_FragColor = vec4(col * al, al * 0.86);
}`;

export class Flames {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly data = new Float32Array(MAX_FLAMES * STRIDE);
  private buf: InstancedInterleavedBuffer; private readonly at = new Vector3();
  constructor(steps: number) {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.buf = new InstancedInterleavedBuffer(this.data, STRIDE); this.buf.setUsage(DynamicDrawUsage);
    for (let i = 0; i < 3; i++) g.setAttribute(`f${i}`, new InterleavedBufferAttribute(this.buf, 4, i * 4));
    g.boundingSphere = new Sphere(new Vector3(), 1e6); g.instanceCount = 0;
    const m = new ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, premultipliedAlpha: true, toneMapped: false,
      uniforms: { uSteps: { value: steps }, uNoise: { value: noise3() }, uTime: { value: 0 }, uShift: { value: new Vector3() } },
    });
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.name = 'fx-flames';
    this.mesh.onBeforeRender = () => { (m.uniforms.uShift!.value as Vector3).copy(this.at).sub(shared.uOrigin.value); m.uniformsNeedUpdate = true; };
  }
  /** Шаги луча. Меняются на ходу без пересборки шейдера. */ set steps(n: number) { this.mesh.material.uniforms.uSteps!.value = n; }
  commit(count: number, time: number): void {
    this.mesh.geometry.instanceCount = count; this.mesh.visible = count > 0;
    this.buf.needsUpdate = true; this.at.copy(shared.uOrigin.value); this.mesh.material.uniforms.uTime!.value = time;
  }
}
