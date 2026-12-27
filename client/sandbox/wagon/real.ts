/** Черновики montage: вагон со своей картой света и напарник, который спит на скамье. Лежат в assets/models, как в игре. */
import { AnimationMixer, BufferAttribute, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, TorusGeometry, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector2, Vector3, type BufferGeometry, type Object3D, type Texture } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { model } from '../../src/art/index.ts';
import type { ModelInfo } from '../../src/art/assets.ts';
import { panesFrom, type Pane } from '../../src/world/glass/index.ts';
import { swap } from '../../src/art/surface.ts';

const base = `${import.meta.env.DEV ? '/' : '../'}assets/`, img = new TextureLoader();
async function tex(path: string, srgb = false): Promise<Texture> { const t = await img.loadAsync(base + path); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; return t; }
const under = (o: Object3D, name: string): Object3D | null => { let p: Object3D | null = o; while (p && !p.name.startsWith(name)) p = p.parent; return p; };

export async function wagon(): Promise<{ root: Group; info: ModelInfo; panes: Pane[] }> {
  const m = await model('wagon'); if (!m) throw new Error('нет assets/models/wagon.glb'); const root = m.root, panes: Pane[] = [], hide: Object3D[] = [];
  const net = new MeshStandardMaterial({ color: '#4a4038', roughness: 0.9, alphaMap: await tex('textures/cabin/net.png'), alphaTest: 0.4, side: DoubleSide });
  root.updateMatrixWorld(true);
  root.traverse((o) => { const s = o as Mesh; if (!s.isMesh || !under(s, 'glass')) return;
    if (under(s, 'glass.net')) { s.material = net; s.castShadow = true; return; }
    const door = under(s, 'glass.door'); panes.push(...panesFrom(s, root, door ? door.name : 'w').map((p) => (door ? { ...p, shelter: 0.8 } : p))); hide.push(s); });
  for (const o of hide) o.visible = false;
  return { root, info: m.info, panes };
}

/** Болванка раздета: разглаживаем мышцы и надуваем, получается толстая куртка. Край у шеи и кистей на месте. */
const DRESSED = new WeakSet<object>();
function puff(g: BufferGeometry, by: number, times = 40): void {
  if (DRESSED.has(g) || !g.index) return; DRESSED.add(g); const a = g.attributes.position!, n = a.count, p = new Float32Array(n * 3), ix = g.index, at = new Map<string, number>(), id = new Int32Array(n);
  for (let i = 0; i < n; i++) { p.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3); const k = `${p[i * 3]},${p[i * 3 + 1]},${p[i * 3 + 2]}`; id[i] = at.get(k) ?? i; if (!at.has(k)) at.set(k, i); }
  const edge = new Map<string, number>(), near: Set<number>[] = Array.from({ length: n }, () => new Set()), fixed = new Uint8Array(n);
  for (let t = 0; t < ix.count; t += 3) for (let k = 0; k < 3; k++) { const u = id[ix.getX(t + k)]!, v = id[ix.getX(t + (k + 1) % 3)]!; if (u === v) continue; near[u]!.add(v); near[v]!.add(u); const e = u < v ? `${u},${v}` : `${v},${u}`; edge.set(e, (edge.get(e) ?? 0) + 1); }
  for (const [e, c] of edge) if (c === 1) for (const i of e.split(',')) fixed[Number(i)] = 1;
  let q = p.slice(); for (let s = 0; s < times; s++) { for (let i = 0; i < n; i++) { if (id[i] !== i || fixed[i] || !near[i]!.size) continue; for (let c = 0; c < 3; c++) { let m = 0; for (const j of near[i]!) m += p[j * 3 + c]!; q[i * 3 + c] = p[i * 3 + c]! * 0.4 + (m / near[i]!.size) * 0.6; } } p.set(q); }
  const w = (o: Float32Array) => { for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] = o[id[i]! * 3 + c]!; }; w(p); g.setAttribute('position', new BufferAttribute(p, 3)); g.deleteAttribute('normal'); g.computeVertexNormals(); const m = g.attributes.normal!;
  for (let i = 0; i < n; i++) if (id[i] === i && !fixed[i]) { p[i * 3]! += m.getX(i) * by; p[i * 3 + 1]! += m.getY(i) * by; p[i * 3 + 2]! += m.getZ(i) * by; } w(p); g.deleteAttribute('normal'); g.computeVertexNormals();
}

/** Ткани на модели ещё нет: переплетение и складки кладём по телу в покое, поэтому на позе они не плывут. */
async function woven(m: MeshStandardMaterial, scale: number, metres: number, fold: number): Promise<void> {
  const u = { uCloth: { value: await tex('textures/cabin/cloth_c.webp', true) }, uW: { value: new Vector2(1 / metres, fold) }, uS: { value: scale } };
  m.onBeforeCompile = (p) => { Object.assign(p.uniforms, u);
    p.vertexShader = swap(p.vertexShader, [['#include <common>', '#include <common>\nuniform float uS; varying vec3 vAt; varying vec3 vOn;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvAt = position * uS; vOn = normal;']]);
    p.fragmentShader = swap(p.fragmentShader, [
      ['#include <common>', `#include <common>
uniform sampler2D uCloth; uniform vec2 uW; varying vec3 vAt; varying vec3 vOn; float zWeave, zCloth;
float zh( vec3 p ) { p = fract( p * .3183 + .1 ); p *= 17.; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float zn( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3. - 2. * f ); return mix( mix( mix( zh( i ), zh( i + vec3( 1, 0, 0 ) ), f.x ), mix( zh( i + vec3( 0, 1, 0 ) ), zh( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( zh( i + vec3( 0, 0, 1 ) ), zh( i + vec3( 1, 0, 1 ) ), f.x ), mix( zh( i + vec3( 0, 1, 1 ) ), zh( i + 1. ), f.x ), f.y ), f.z ); }`],
      ['#include <color_fragment>', `#include <color_fragment>
zCloth = 1. - smoothstep( .3, .42, vColor.r * step( diffuse.b, .99 ) + vColor.r * step( .99, diffuse.b ) ) * step( .99, diffuse.b );
vec3 zw = pow( abs( normalize( vOn ) ), vec3( 4. ) ); zw /= zw.x + zw.y + zw.z;
vec3 zc = texture2D( uCloth, vAt.zy * uW.x ).rgb * zw.x + texture2D( uCloth, vAt.xz * uW.x ).rgb * zw.y + texture2D( uCloth, vAt.xy * uW.x ).rgb * zw.z;
zWeave = dot( zc, vec3( .333 ) ); float zf = zn( vAt * vec3( 9., 15., 9. ) + zn( vAt * 7. ) * 2.5 ), zr = 1. - abs( zf * 2. - 1. );
diffuseColor.rgb *= mix( vec3( 1. ), vec3( zWeave * 2.3 ) * ( .72 + .4 * zn( vAt * 21. ) ) * ( .7 + .3 * smoothstep( .0, .5, zr ) ), zCloth );`],
      ['#include <normal_fragment_maps>', `{ float hat = smoothstep( 1.6, 1.63, vAt.y ), h = zCloth * ( zWeave * .0022 + hat * .0022 * abs( sin( atan( vAt.x, vAt.z + .02 ) * 22. ) ) + ( 1. - hat ) * uW.y * ( 1. - pow( zr, 2. ) ) ); vec3 a = dFdx( - vViewPosition ), b = dFdy( - vViewPosition ), r1 = cross( b, normal ), r2 = cross( normal, a ); float det = dot( a, r1 ) * faceDirection;
normal = normalize( abs( det ) * normal - sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ) ); }`],
    ]); };
  m.customProgramCacheKey = () => 'woven';
}
/** Ноль — пол под тазом, лицом в +Z. */
/** Воротник свитера: закрывает рваный край болванки. */
async function collar(neck: Object3D): Promise<void> {
  const g = new TorusGeometry(0.073, 0.026, 18, 72), p = g.attributes.position!; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(y, x), k = 1 + 0.028 * Math.sin(a * 44) + 0.05 * Math.sin(a * 3 + 1); p.setXYZ(i, x * k, y * k * 1.06, z * 1.5 + 0.006 * Math.sin(a * 2)); } g.computeVertexNormals();
  const m = new Mesh(g, new MeshStandardMaterial({ color: '#a39a7e', roughness: 1, map: await tex('textures/cabin/cloth_c.webp', true) })); m.rotation.x = -1.32; m.position.set(0, 0.052, 0.012); m.castShadow = m.receiveShadow = true; neck.add(m);
}
/** Тот, кто снаружи: то же живое тело, но без цвета. Свет вписан в материал: тёплый из окна, холодный сверху, глазницы в тени. Ноль — между глаз, лицом в +Z. */
export async function outsider(): Promise<{ root: Group; light(warm: number, cold: number): void }> {
  const src = await model('partner-sit'), root = new Group(); if (!src) return { root, light: () => {} }; const o = clone(src.root) as Group, x = new AnimationMixer(o), c = src.clips.find((a) => a.name === 'sit'); if (c) { x.clipAction(c).play(); x.setTime(1); }
  const u = { uWarm: { value: 0 }, uCold: { value: 0 } }, make = (coat: boolean) => { const m = new MeshBasicMaterial({ vertexColors: true, name: 'outsider' });
  m.onBeforeCompile = (p) => { Object.assign(p.uniforms, u);
    p.vertexShader = swap(p.vertexShader, [['#include <common>', '#include <common>\nvarying vec3 vN2; varying vec3 vP2;'], ['#include <project_vertex>', 'vec3 zq = normal;\n#ifdef USE_SKINNING\n{ mat4 b = skinWeight.x * getBoneMatrix( skinIndex.x ) + skinWeight.y * getBoneMatrix( skinIndex.y ) + skinWeight.z * getBoneMatrix( skinIndex.z ) + skinWeight.w * getBoneMatrix( skinIndex.w ); zq = mat3( b ) * zq; }\n#endif\nvN2 = normalize( zq ); vP2 = transformed;\n#include <project_vertex>']]);
    p.fragmentShader = swap(p.fragmentShader, [['#include <common>', '#include <common>\nvarying vec3 vN2; varying vec3 vP2; uniform float uWarm, uCold;'], ['#include <color_fragment>', `vec3 n = normalize( vN2 ); float skin = ${coat ? '0.' : 'smoothstep( .2, .4, vColor.r )'}; vec3 al = mix( vec3( .035, .036, .04 ), vec3( .74, .7, .66 ), skin );
float w = pow( max( 0., dot( n, normalize( vec3( .3, .1, .95 ) ) ) ), 1.5 ), k = pow( max( 0., dot( n, normalize( vec3( -.4, .55, .7 ) ) ) ), 1.2 ) + .06;
diffuseColor = vec4( al * ( vec3( 1., .72, .46 ) * w * uWarm + vec3( .62, .82, 1.1 ) * k * uCold ), 1. );`]]); }; m.customProgramCacheKey = () => `outsider${coat}`; return m; };
  o.traverse((n) => { const s = n as Mesh; if (s.isMesh) { s.material = make((s.material as MeshStandardMaterial).name === 'jacket'); s.frustumCulled = false; s.castShadow = false; } }); root.add(o); root.updateMatrixWorld(true);
  const h = o.getObjectByName('head')?.getWorldPosition(new Vector3()) ?? new Vector3(0, 1.2, 0); o.position.set(-h.x, -h.y - 0.075, -h.z - 0.08);
  return { root, light(w, k) { u.uWarm.value = w; u.uCold.value = k; } };
}
export async function sleeper(t = 0.8): Promise<Object3D> {
  const m = await model('partner-sit'); if (!m) throw new Error('нет assets/models/partner-sit.glb'); const wait: Promise<void>[] = [], seen = new Set<unknown>();
  m.root.traverse((o) => { const s = o as Mesh; if (!s.isMesh) return; s.frustumCulled = false; const k = s.material as MeshStandardMaterial; if (seen.has(k)) return; seen.add(k); const jacket = k.name === 'jacket'; if (jacket) { k.color = new Color('#f2c440').multiplyScalar(1.35); puff(s.geometry, 0.03 / s.getWorldScale(new Vector3()).x); } wait.push(woven(k, s.getWorldScale(new Vector3()).x, jacket ? 0.16 : 0.2, jacket ? 0.016 : 0.006)); });
  await Promise.all(wait); const x = new AnimationMixer(m.root), c = m.clips.find((a) => a.name === 'sleep'); if (c) { x.clipAction(c).play(); x.setTime(t); } const neck = m.root.getObjectByName('neck'); if (neck) await collar(neck); return m.root;
}
