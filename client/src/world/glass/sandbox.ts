/**
 * Песочница стекла: вагон-заглушка, без движка. Всё в адресе:
 * view=seat|row|drops|cab|out, rain, speed, steam, dirt, lamp (1/0), face=1, crack=1, shut=1, palm=1, breath=1, mirror=1, q=low, t — сколько секунд уже идёт дождь, live=1 — играть дальше.
 * Мышью или пальцем по стеклу: след.
 */
import {
  ACESFilmicToneMapping, BoxGeometry, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DataTexture, FogExp2, Group, HemisphereLight, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial,
  PerspectiveCamera, PlaneGeometry, PointLight, Raycaster, RepeatWrapping, SRGBColorSpace, Scene, SphereGeometry, SpotLight, Vector2, Vector3, WebGLRenderer, type Material,
} from 'three';
import { Vector4, ShaderMaterial, BackSide, HalfFloatType, WebGLRenderTarget } from 'three';
import { fogUniforms } from '../../engine/index.ts';
import { shared } from '../../engine/shared.ts';
import { createGlass, type Pane } from './index.ts';

const ask = new URLSearchParams(location.search), num = (k: string, d: number) => Number(ask.get(k) ?? d), view = ask.get('view') ?? 'seat', cab = view === 'cab', lamp = num('lamp', 1);
const canvas = document.getElementById('view') as HTMLCanvasElement, gl = new WebGLRenderer({ canvas, antialias: true });
gl.setPixelRatio(num('dpr', Math.min(2, devicePixelRatio))); gl.toneMapping = ACESFilmicToneMapping; gl.toneMappingExposure = 1.15; gl.info.autoReset = false;
const scene = new Scene(), camera = new PerspectiveCamera(70, 1, 0.05, 200); scene.fog = new FogExp2(0, 0.01);
const fu = fogUniforms() as Record<string, { value: unknown }>; (fu.uFogA!.value as Color).copy(shared.uFogLow.value.multiplyScalar(0.45)); (fu.uFogB!.value as Color).copy(shared.uFogHigh.value.multiplyScalar(0.6)); scene.background = shared.uFogLow.value.clone().lerp(shared.uFogHigh.value, 0.5);
(fu.uFogShape!.value as { set(...a: number[]): void }).set(0, 0.2, 0.05, 0.03);
let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

/** Дерево, кожа, сукно: волокно шумом, только чтобы отражать было что. */
function grain(a: string, b: string, rx: number, ry: number, sx: number, sy: number): DataTexture {
  const n = 256, d = new Uint8Array(n * n * 4), A = new Color(a), B = new Color(b), c = new Color(), g = Array.from({ length: 65536 }, rnd);
  const v = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, w = y - j, h = (p: number, q: number) => g[((q & 255) << 8) | (p & 255)]!; return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - w) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * w; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = v(x / n * sx, y / n * sy) * 0.45 + v(x / n * sx * 3, y / n * sy * 3) * 0.3 + v(x / n * sx * 8, y / n * sy * 8) * 0.25; c.copy(A).lerp(B, k * k * 1.6).convertLinearToSRGB(); d.set([c.r * 255, c.g * 255, c.b * 255, 255], (y * n + x) * 4); }
  const t = new DataTexture(d, n, n); t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(rx, ry); t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const std = (p: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial(p);
const wood = std({ map: grain('#4a2c1a', '#b07c4e', 1, 1, 90, 5), roughness: 0.42 }), woodH = std({ map: grain('#4a2c1a', '#b07c4e', 1, 1, 5, 90), roughness: 0.42 }), roof = std({ map: grain('#8a7a58', '#b7a988', 1, 2, 8, 8), roughness: 0.7 }), floor = std({ map: grain('#1f140c', '#5a4632', 3, 1, 90, 6), roughness: 0.85 }), leather = std({ map: grain('#4a2a20', '#8a4a38', 1, 1, 40, 40), roughness: 0.5 }), brass = std({ color: '#b98b45', metalness: 0.9, roughness: 0.35 }), iron = std({ color: '#4a4b4c', metalness: 0.6, roughness: 0.6 });
const car = new Group(); car.position.set(0, 0, 0); scene.add(car);
const put = (g: BufferGeometry, m: Material, x: number, y: number, z: number, to: Group = car) => { const o = new Mesh(g, m); o.position.set(x, y, z); to.add(o); return o; };
const box = (w: number, h: number, d: number, m: Material, x: number, y: number, z: number, to?: Group) => put(new BoxGeometry(w, h, d), m, x, y, z, to);

const panes: Pane[] = [], min = new Vector3(-1.15, 1.05, -4.3), max = new Vector3(1.15, 3.4, 4.3), Z = [3.375, 2.025, 0.675, -0.675, -2.025, -3.375];
if (cab) {
  min.set(-1.1, 1.05, -3.3); max.set(1.1, 3.25, -1);
  box(2.4, 0.08, 2.4, iron, 0, 1.01, -2.15); box(2.4, 0.08, 2.4, wood, 0, 3.29, -2.15); box(2.3, 1, 0.06, iron, 0, 1.55, -0.97); box(2.3, 0.4, 0.06, iron, 0, 3.1, -0.97);
  for (const s of [-1, 0, 1]) box(s ? 0.18 : 0.5, 0.9, 0.06, iron, s * 1.06, 2.47, -0.97); for (const s of [-1, 1]) { box(0.05, 1.1, 2.4, iron, s * 1.12, 1.6, -2.15); box(0.05, 2.3, 1.1, iron, s * 1.12, 2.15, -2.85); }
  for (const s of [-1, 1]) { panes.push({ id: s < 0 ? 'f_r' : 'f_l', x: s * 0.61, y: 2.475, z: -0.98, w: 0.72, h: 0.85, out: [0, 0, 1] }); }
  for (const x of [-0.3, 0, 0.28]) { put(new CylinderGeometry(0.075, 0.075, 0.04, 28).rotateX(Math.PI / 2), brass, x, 1.95, -1.03); put(new CylinderGeometry(0.063, 0.063, 0.042, 28).rotateX(Math.PI / 2), std({ color: '#d8ceb0', roughness: 0.6 }), x, 1.95, -1.035); }
  const boiler = put(new CylinderGeometry(0.52, 0.52, 4.6, 32).rotateX(Math.PI / 2), std({ color: '#15171a', metalness: 0.5, roughness: 0.42 }), 0, 1.75, 1.4); boiler.name = 'boiler';
} else {
  box(2.4, 0.08, 8.7, floor, 0, 1.01, 0); box(2.4, 0.06, 8.7, roof, 0, 3.43, 0); for (const z of [-4.33, 4.33]) box(2.4, 2.4, 0.06, wood, 0, 2.2, z);
  for (const s of [-1, 1]) {
    box(0.07, 0.87, 8.6, wood, s * 1.19, 1.465, 0); box(0.07, 0.72, 8.6, wood, s * 1.19, 3.06, 0); box(0.1, 0.035, 8.6, woodH, s * 1.15, 1.885, 0);
    for (let i = 0; i < 7; i++) { const e = i === 0 || i === 6, w = e ? 0.5 : 0.5, z = 4.05 - i * 1.35; box(0.07, 0.8, w, wood, s * 1.19, 2.3, z); }
    Z.forEach((z, i) => { panes.push({ id: (s < 0 ? 'r' : 'l') + (i + 1), x: s * 1.19, y: 2.3, z, w: 0.85, h: 0.8, out: [s, 0, 0] }); box(0.05, 0.03, 0.85, woodH, s * 1.16, 2.69, z); });
    for (const z of [-3.2, -1.4, 1.4, 2.8]) for (const o of [0]) { box(0.82, 0.12, 0.46, leather, s * 0.73, 1.5, z + o); box(0.82, 0.72, 0.08, leather, s * 0.73, 1.88, z + (z === 2.8 || z === -1.4 ? 0.27 : -0.27)); box(0.82, 0.42, 0.06, wood, s * 0.73, 1.26, z); }
    put(new CylinderGeometry(0.012, 0.012, 8.4, 8).rotateX(Math.PI / 2), brass, s * 0.95, 2.98, 0);
  }
  // напарник напротив: куртка и голова, чтобы было кому отразиться
  const mate = new Group(), coat = std({ map: grain('#7a5412', '#b98a2c', 1, 1, 60, 60), roughness: 0.9 }), skin = std({ color: '#b98a70', roughness: 0.65 }), hair = std({ color: '#1d1410', roughness: 0.8 });
  const t = put(new CapsuleGeometry(0.17, 0.32, 8, 20), coat, 0, 0.33, 0, mate); t.scale.set(1.2, 1, 0.75); const h = put(new SphereGeometry(0.1, 24, 18), skin, 0, 0.82, -0.01, mate); h.scale.set(0.86, 1.18, 1); const hr = put(new SphereGeometry(0.108, 24, 14, 0, 7, 0, 1.7), hair, 0, 0.85, 0.015, mate); hr.scale.set(0.92, 1.1, 1.05);
  for (const s of [-1, 1]) { const a = put(new CapsuleGeometry(0.055, 0.3, 6, 12), coat, s * 0.25, 0.3, -0.04, mate); a.rotation.z = s * 0.16; const l = put(new CapsuleGeometry(0.08, 0.38, 6, 12), std({ color: '#23262b', roughness: 0.9 }), s * 0.1, 0.05, -0.24, mate); l.rotation.x = Math.PI / 2; }
  mate.position.set(0.66, 1.55, 2.5); mate.rotation.y = 0.5; car.add(mate);
}

// улица: насыпь, ели, огонёк вдали
const out = new Group(); scene.add(out);
{ const g = new Mesh(new PlaneGeometry(160, 160).rotateX(-Math.PI / 2), std({ map: grain('#0c0f0b', '#2b2a1e', 40, 40, 60, 60), roughness: 1 })); g.position.y = -0.4; out.add(g);
  const bark = std({ color: '#1f1a15', roughness: 1 }), fir = std({ color: '#0b110d', roughness: 1, flatShading: true });
  for (let i = 0; i < 170; i++) { const s = i % 2 ? 1 : -1, x = s * (4.2 + rnd() * rnd() * 24), z = (rnd() - 0.5) * 60 + (cab ? 26 : 0), k = 0.8 + rnd() * 0.5; put(new CylinderGeometry(0.1, 0.24, 14, 7), bark, x, 6, z, out); for (let j = 0; j < 4; j++) put(new ConeGeometry((2.4 - j * 0.45) * k, 2.8, 8), fir, x, 2.2 + j * 1.9, z, out); }
  if (cab) { for (const s of [-1, 1]) box(0.05, 0.1, 120, std({ color: '#8b8f92', metalness: 0.85, roughness: 0.3 }), s * 0.38, -0.2, 62, out); for (let i = 0; i < 90; i++) box(1.5, 0.1, 0.2, bark, 0, -0.3, 3 + i * 0.7, out); } }
const someone = (x: number, y: number, z: number, yaw: number) => { // высокий, бледный, без лица
  const g = new Group(), coat = std({ color: '#26282a', roughness: 1 }), pale = std({ color: '#b9b4a8', roughness: 0.75 });
  put(new CapsuleGeometry(0.22, 1.05, 8, 18), coat, 0, 0.95, 0, g).scale.z = 0.7; put(new CylinderGeometry(0.055, 0.07, 0.16, 14), pale, 0, 1.68, 0, g); const h = put(new SphereGeometry(0.105, 32, 24), pale, 0, 1.84, 0, g); h.scale.set(0.82, 1.25, 0.95);
  const dark = std({ color: '#191614', roughness: 1 }); for (const s of [-1, 1]) { const e = put(new SphereGeometry(0.024, 14, 10), dark, s * 0.033, 1.865, 0.083, g); e.scale.set(1, 0.7, 0.5); } const m = put(new SphereGeometry(0.02, 14, 10), dark, 0, 1.775, 0.086, g); m.scale.set(1.3, 0.35, 0.4);
  g.position.set(x, y, z); g.rotation.y = yaw; out.add(g); return g;
};

// свет: всегда три лампы и три прожектора, как в движке
const hemi = new HemisphereLight('#4a4238', '#1c1712', (cab ? 1.5 : 1.1) * (0.25 + 0.75 * lamp)); scene.add(hemi);
const pl = (x: number, y: number, z: number, c: string, i: number, r: number) => { const l = new PointLight(c, i, r, 1.8); l.position.set(x, y, z); scene.add(l); return l; };
const sl = (p: [number, number, number], t: [number, number, number], c: string, i: number, r: number, a: number) => { const l = new SpotLight(c, i, r, a, 0.6, 1.5); l.position.set(...p); l.target.position.set(...t); scene.add(l, l.target); return l; };
const bulb = std({ color: '#000', emissive: '#ffb765', emissiveIntensity: 9 * lamp }), lamps = (cab ? [-2] : [2, -2]).map((z) => { put(new SphereGeometry(0.045, 16, 12), bulb, 0, 3.17, z); put(new ConeGeometry(0.16, 0.1, 24, 1, true), brass, 0, 3.27, z); return pl(0, 3.12, z, '#ffb46a', (cab ? 2.4 : 5) * lamp, 7); });
if (cab) { pl(0, 1.5, -1.25, '#ff6a24', 1.4 * lamp, 4); pl(1.6, 3.4, 34, '#ff2a18', 26, 40); put(new SphereGeometry(0.1, 12, 10), std({ color: '#000', emissive: '#ff2a18', emissiveIntensity: 14 }), 1.6, 3.4, 34, out); }
else { pl(-9, 2.4, -3, '#ff3a20', 5, 16); put(new SphereGeometry(0.07, 12, 10), std({ color: '#000', emissive: '#ff3a20', emissiveIntensity: 12 }), -9, 2.4, -3, out); }
const head = sl([0, 2.75, 3.7], [0, 0.6, 30], '#ffe2b0', cab ? 1500 : 0, 110, 0.3), torch = sl([-7, 1.6, 5.5], [-1.2, 2.2, 1.0], '#e8efff', cab ? 0 : num('torch', 0), 30, 0.34), mine = sl([0, 2, 0], [0, 2, 1], '#fff0d2', view === 'out' ? 30 : num('mine', 0), 40, 0.44);
if (num('torch', 0)) put(new SphereGeometry(0.05, 12, 10), std({ color: '#000', emissive: '#e8efff', emissiveIntensity: 30 }), -7, 1.6, 5.5, out);

if (cab) { // прожектор светится в тумане: лучи и купол, как в движке
  (fu.uBeamPos!.value as Vector4[])[0]!.set(0, 2.75, 3.7, 90); const d = new Vector3(0, -2.15, 26.3).normalize(); (fu.uBeamDir!.value as Vector4[])[0]!.set(d.x, d.y, d.z, Math.cos(0.3)); (fu.uBeamColor!.value as Vector4[])[0]!.set(120, 94, 56, Math.cos(0.12));
}
{ const dome = new Mesh(new SphereGeometry(100, 24, 12), new ShaderMaterial({ side: BackSide, fog: true, depthWrite: false, uniforms: fogUniforms(), vertexShader: '#include <fog_pars_vertex>\nvoid main() { vec4 mvPosition = vec4( mat3( viewMatrix ) * position, 1.0 ); gl_Position = projectionMatrix * mvPosition; gl_Position.z = gl_Position.w * 0.99999;\n#include <fog_vertex>\n}', fragmentShader: '#include <common>\n#include <fog_pars_fragment>\nvoid main() { vec3 dir = normalize( vFogWorld - cameraPosition ); gl_FragColor = vec4( karpatyHaze( dir ) + karpatyBeams( dir, 90.0 ), 1.0 );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome); }
const glass = createGlass({ panes, min, max, quality: ask.get('q') === 'low' ? 'low' : 'high', mirror: ask.has('mirror') }); car.add(glass.root);
glass.rain = num('rain', 0.6); glass.speed = num('speed', 0); glass.steam = num('steam', 0.3); glass.dirt = num('dirt', 0.5); if (ask.has('noglass')) glass.root.visible = false;

// место глаз: x y z, куда смотрим
const V: Record<string, [number, number, number, number, number, number]> = { seat: [-0.12, 2.33, 1.6, -1.19, 2.24, 2.12], row: [0.55, 2.55, 3.6, -1.1, 2.1, -1.2], drops: [-0.86, 2.36, 0.8, -1.19, 2.34, 0.7], cab: [0.6, 2.62, -1.95, 0.5, 2.2, 0], out: [-3.6, 1.95, 3.4, -1.0, 2.3, 0.9] }, at = V[view]!;
camera.position.set(at[0], at[1], at[2]); camera.lookAt(at[3], at[4], at[5]);
if (ask.get('at')) { const a = ask.get('at')!.split(',').map(Number); camera.position.set(a[0]!, a[1]!, a[2]!); camera.lookAt(a[3]!, a[4]!, a[5]!); }
mine.position.copy(camera.position).add(new Vector3(0.15, -0.2, 0)); mine.target.position.set(at[3], at[4], at[5]);
if (ask.has('face')) { if (cab) someone(0.35, -0.3, 15, Math.PI); else { someone(-1.62, 0.44, 2.2, 1.5); const l = lamp ? 0 : 0.35; if (l) hemi.intensity = 0.8; } }
const pane = cab ? 'f_l' : view === 'seat' ? 'r2' : 'r3';
if (ask.has('crack')) glass.crack(pane, num('crack', 1)); if (ask.has('shut')) glass.shut(pane, num('shut', 1));

const fit = () => { const w = innerWidth, h = innerHeight; gl.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }; fit(); addEventListener('resize', fit);
/** Первый вызов только что собранного шейдера видеокарта может потерять, и предмет пропадёт из снимка. Игру спасает engine.start(), здесь греем сами. */
const warm = async (t: WebGLRenderTarget | null) => { gl.setRenderTarget(t); await gl.compileAsync(scene, camera); for (let i = 0; i < 2; i++) { gl.render(scene, camera); await new Promise((r) => setTimeout(r, 30)); } gl.setRenderTarget(null); };
scene.updateMatrixWorld(); await warm(new WebGLRenderTarget(8, 8, { type: HalfFloatType })); glass.shoot(gl, scene);
if (ask.has('mirror')) glass.mirror(gl, scene, camera, pane, 1194);
glass.inside = lamp || 0.03;
const step = (dt: number) => { shared.uTime.value += dt; glass.update(dt, undefined as never); };
for (let t = num('t', 20); t > 0; t -= 1 / 30) step(1 / 30);
if (ask.has('palm')) { glass.palm(new Vector3(-1.19, 2.33, 0.86), 0.2); for (let i = 0; i <= 12; i++) glass.touch(new Vector3(-1.19, 2.5 - i * 0.004, 0.62 - i * 0.022), 0.014); for (let t = num('after', 0); t > 0; t -= 0.1) step(0.1); }
if (ask.has('breath')) glass.breathe(new Vector3(-1.19, 2.27, 0.5));

const ray = new Raycaster(), mouse = new Vector2();
canvas.addEventListener('pointermove', (e) => { if (!e.buttons && e.pointerType === 'mouse') return; mouse.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(mouse, camera); const h = ray.intersectObject(glass.root)[0]; if (h) glass.touch(h.point, 0.014); });
const stats = { frame: 0, js: 0, calls: 0, tris: 0, dpr: gl.getPixelRatio(), programs: 0 };
const draw = () => { gl.info.reset(); gl.render(scene, camera); stats.calls = gl.info.render.calls; stats.tris = gl.info.render.triangles; stats.programs = gl.info.programs?.length ?? 0; };
/** Сколько стоит экран стекла против обычного материала: мс на один полный слой. Рисуем слой много раз и ждём видеокарту. */
const bench = (n = 150) => {
  const plain = std({ color: '#777', roughness: 0.4, map: wood.map }), own = glass.root.material, px = new Uint8Array(4), ctx = gl.getContext(), was = camera.layers.mask, out: Record<string, number> = {};
  scene.traverse((o) => { if ((o as { isLight?: boolean }).isLight) o.layers.enable(2); }); glass.root.layers.set(2); camera.layers.set(2); gl.autoClear = false; camera.position.set(-0.85, 2.3, 0.675); camera.lookAt(-1.19, 2.3, 0.675); camera.updateMatrixWorld();
  const run = (k: number) => { const t = performance.now(); for (let i = 0; i < k; i++) gl.render(scene, camera); ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px); return performance.now() - t; };
  // вперемешку и по минимуму: карта общая, соседи мешают
  for (let round = 0; round < 14; round++) for (const [name, m, rain] of [['обычный', plain, 0], ['стекло', own, 0.7], ['стекло без дождя', own, 0], ['стекло low', own, 0.7]] as const) { glass.root.material = m as typeof own; glass.rain = rain; glass.setQuality(name.endsWith('low') ? 'low' : 'high'); step(0.01); run(10); out[name] = Math.min(out[name] ?? 9, Math.round(run(n) / n * 1e4) / 1e4); }
  glass.root.material = own; glass.root.layers.set(0); camera.layers.mask = was; gl.autoClear = true; return out;
};
(globalThis as Record<string, unknown>).karpaty = { bench, engine: { stats }, glass, gl, scene, camera, draw, step };
await warm(null); draw(); head.updateMatrixWorld(); torch.updateMatrixWorld(); lamps.length;
if (ask.has('live')) { let last = performance.now(); gl.setAnimationLoop((t) => { step(Math.min(0.05, Math.max(0, (t - last) / 1000))); last = t; draw(); }); }
document.documentElement.dataset.ready = '1';
