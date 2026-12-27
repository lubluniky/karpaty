/**
 * Песочница мокрого, без движка: рельс, шпалы, щебень, ствол, стена вагона, крыша с капелью. ?wet=0..1 &rain=0..1 &view=rail|bark|wall|puddle &t=секунды &local=1
 * Кора — assets/textures/flora, если ветка леса уже влита, иначе доска.
 */
import {
  ACESFilmicToneMapping, BoxGeometry, CanvasTexture, Color, CylinderGeometry, ExtrudeGeometry, FogExp2, Group, HemisphereLight, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, NoColorSpace, PMREMGenerator, PerspectiveCamera, PlaneGeometry, PointLight,
  RepeatWrapping, SRGBColorSpace, Scene, Shape, SphereGeometry, SpotLight, Vector3, WebGLRenderer, type BufferGeometry, type Material,
} from 'three';
import { fogUniforms } from '../../engine/index.ts';
import { shared } from '../../engine/shared.ts';
import type { Engine } from '../../engine/types.ts';
import { createDrips } from './drips.ts';
import { wet, wetness, type WetOptions } from './index.ts';

const ask = new URLSearchParams(location.search), num = (k: string, d: number) => Number(ask.get(k) ?? d), view = ask.get('view') ?? 'rail';
const gl = new WebGLRenderer({ canvas: document.getElementById('view') as HTMLCanvasElement, antialias: true }); gl.setPixelRatio(num('dpr', Math.min(2, devicePixelRatio))); gl.toneMapping = ACESFilmicToneMapping; gl.toneMappingExposure = 1.2; gl.info.autoReset = false;
gl.shadowMap.enabled = true;
const scene = new Scene(), camera = new PerspectiveCamera(55, 1, 0.03, 100); scene.fog = new FogExp2(0, 0.01);
const fu = fogUniforms() as Record<string, { value: { copy(c: Color): void; set(...a: number[]): void } }>; fu.uFogA!.value.copy(shared.uFogLow.value.multiplyScalar(0.6)); fu.uFogB!.value.copy(shared.uFogHigh.value); fu.uFogShape!.value.set(0, 0.2, 0.03, 0.015);
scene.background = shared.uFogLow.value.clone().lerp(shared.uFogHigh.value, 0.6);
{ const s = new Scene(); s.background = new Color('#0d1217'); const p = new Mesh(new SphereGeometry(0.5, 12, 8), new MeshStandardMaterial({ color: '#000', emissive: '#9db4d0', emissiveIntensity: 6 })); p.position.set(-3, 5, -4); s.add(p); scene.environment = new PMREMGenerator(gl).fromScene(s, 0.04).texture; }

type Tex = { map: CanvasTexture; normalMap: CanvasTexture };
/** Скан земли: картинка 1×4 — цвет, высота, наклон x, наклон y. */
async function scan(name: string, rx: number, ry: number): Promise<Tex> {
  const b = await createImageBitmap(await (await fetch(`/assets/world/ground-${name}.webp`)).blob(), { colorSpaceConversion: 'none' }), n = b.width, cv = () => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
  const a = cv(); a.getContext('2d')!.drawImage(b, 0, 0); const c = document.createElement('canvas'); c.width = n; c.height = n * 4; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(b, 0, 0);
  const p = x.getImageData(0, 0, n, n * 4).data, m = cv(), mx = m.getContext('2d')!, out = mx.createImageData(n, n), Q = n * n;
  for (let i = 0; i < Q; i++) { out.data[i * 4] = p[(Q * 2 + i) * 4 + 1]!; out.data[i * 4 + 1] = 255 - p[(Q * 3 + i) * 4 + 1]!; out.data[i * 4 + 2] = 235; out.data[i * 4 + 3] = 255; } mx.putImageData(out, 0, 0);
  const map = new CanvasTexture(a), normalMap = new CanvasTexture(m); map.colorSpace = SRGBColorSpace; normalMap.colorSpace = NoColorSpace;
  for (const t of [map, normalMap]) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; t.minFilter = LinearMipmapLinearFilter; }
  return { map, normalMap };
}
async function flora(rx: number, ry: number): Promise<Tex | null> {
  const load = async (f: string, srgb: boolean) => { const r = await fetch(`/assets/textures/flora/${f}.webp`); if (!r.ok || !r.headers.get('content-type')?.includes('image')) return null; const c = document.createElement('canvas'), b = await createImageBitmap(await r.blob()); c.width = b.width; c.height = b.height; const x = c.getContext('2d')!; x.drawImage(b, 0, 0); if (!srgb) { const d = x.getImageData(0, 0, c.width, c.height); for (let i = 2; i < d.data.length; i += 4) d.data[i] = 235; x.putImageData(d, 0, 0); } const t = new CanvasTexture(c); t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };
  if (!ask.has('bark')) return null; const map = await load('bark_c', true), normalMap = await load('bark_n', false); return map && normalMap ? { map, normalMap } : null;
}
const [gravel, plank, rust, side, floor, bark] = await Promise.all([scan('gravel', 5, 5), scan('wood', 1, 0.35), scan('rust', 0.3, 6), scan('wood', 2, 1), scan('wood', 3, 1), flora(1, 3)]);
const std = (p: object, o: WetOptions) => wet(new MeshStandardMaterial({ roughness: 0.92, ...p }), o);
const root = new Group(); scene.add(root);
const put = (g: BufferGeometry, m: Material, x: number, y: number, z: number, to: Group = root) => { const o = new Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; to.add(o); return o; };

put(new PlaneGeometry(9, 9, 1, 1).rotateX(-Math.PI / 2), std(gravel, { puddles: 0.62 }), 0, 0, 0);
const tie = std(plank, { puddles: 0.25 }); for (let i = 0; i < 12; i++) { const s = put(new BoxGeometry(1.5, 0.14, 0.2), tie, 0, 0.02, -3.6 + i * 0.62); s.rotation.y = Math.sin(i * 7) * 0.03; }
{ // узкоколейный рельс: подошва, шейка, головка
  const s = new Shape(); s.moveTo(-0.04, 0); s.lineTo(0.04, 0); s.lineTo(0.04, 0.008); s.lineTo(0.008, 0.02); s.lineTo(0.006, 0.062); s.lineTo(0.02, 0.07); s.quadraticCurveTo(0.021, 0.088, 0.014, 0.09); s.lineTo(-0.014, 0.09); s.quadraticCurveTo(-0.021, 0.088, -0.02, 0.07); s.lineTo(-0.006, 0.062); s.lineTo(-0.008, 0.02); s.lineTo(-0.04, 0.008); s.closePath();
  const g = new ExtrudeGeometry(s, { depth: 8, bevelEnabled: false, steps: 1 }), body = std({ ...rust, metalness: 0.35, roughness: 0.78 }, { porous: 0.45 }), top = std({ color: '#a3a7aa', metalness: 1, roughness: 0.34 }, { porous: 0.05 });
  for (const x of [-0.38, 0.38]) { put(g, body, x, 0.09, -4); put(new BoxGeometry(0.027, 0.002, 8), top, x, 0.181, 0); } }
{ // ствол
  const g = new CylinderGeometry(0.2, 0.27, 4, 48, 80), p = g.attributes.position!; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i), k = 1 + 0.05 * Math.sin(a * 5 + y * 1.4) + 0.03 * Math.sin(a * 11 - y * 3); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals();
  put(g, std(bark ?? { ...plank, color: '#b9a48c' }, {}), 2.2, 1.9, 0); }
{ // стена вагона: крашеная доска, железная полоса, навес
  const car = new Group(); car.position.set(-2.3, 0, 0); root.add(car); const o: WetOptions = { local: ask.has('local') };
  const w = put(new BoxGeometry(0.06, 2.2, 4), std({ ...side, color: '#6f8a72', roughness: 0.62 }, { ...o, porous: 0.55 }), 0, 1.3, 0, car); w.name = 'wall'; put(new BoxGeometry(0.03, 0.1, 4), std({ ...rust, color: '#5a5e62', metalness: 0.7, roughness: 0.5 }, { ...o, porous: 0.15 }), 0.045, 1.2, 0, car);
  put(new BoxGeometry(1.1, 0.06, 4.1), std(floor, { ...o, puddles: 0.55 }), 0.4, 0.32, 0, car); put(new BoxGeometry(0.75, 0.04, 4.2), std({ ...rust, metalness: 0.6, roughness: 0.6 }, { ...o, porous: 0.3 }), 0.25, 2.42, 0, car); }

scene.add(new HemisphereLight('#4a5a6a', '#14161a', 1.6));
const torch = new SpotLight('#fff0d2', view === 'bark' ? 9 : view === 'wall' ? 34 : 38, 30, 0.6, 0.6, 1.5); torch.castShadow = view !== 'bark' && view !== 'wall'; torch.shadow.mapSize.set(1024, 1024); torch.shadow.bias = -0.0008; torch.shadow.normalBias = 0.01; scene.add(torch, torch.target);
const lamp = new PointLight('#ffb46a', 3.2, 8, 1.8); lamp.position.set(-1.45, 2.1, view === 'wall' ? -0.6 : 1.3); scene.add(lamp); const back = new SpotLight('#ffe2b0', 60, 40, 0.3, 0.6, 1.5); back.position.set(0.2, 2.4, -9); back.target.position.set(0, 0, 0); scene.add(back, back.target);

const drips = createDrips({ edges: [{ a: new Vector3(-1.68, 2.4, -2), b: new Vector3(-1.68, 2.4, 2), ground: 0.35 }], perMetre: 7 }), leaf = createDrips({ around: 40 }); root.add(drips.root); scene.add(leaf.root);
const V: Record<string, number[]> = { rail: [0.02, 0.75, 1.5, 0.3, 0.12, 0], bark: [1.35, 1.7, 0.75, 2.2, 1.6, 0], wall: [-0.55, 1.6, 1.5, -2.2, 1.25, 0.2], puddle: [0.95, 0.8, 1.1, 0.8, 0, 0.1] }, a = V[view]!;
camera.position.set(a[0]!, a[1]!, a[2]!); camera.lookAt(a[3]!, a[4]!, a[5]!); torch.position.copy(camera.position).add(new Vector3(0.28, 0.22, 0)); torch.target.position.set(a[3]!, a[4]!, a[5]!);
wetness.level = num('wet', 1); wetness.rain = num('rain', 1); drips.power = leaf.power = num('drip', wetness.level);
const fit = () => { gl.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }; fit(); addEventListener('resize', fit);
const stats = { frame: 0, js: 0, calls: 0, tris: 0, dpr: gl.getPixelRatio(), programs: 0 }, fake = { camera, renderer: gl } as unknown as Engine;
const draw = () => { drips.update(0, fake); leaf.update(0, fake); gl.info.reset(); gl.render(scene, camera); stats.calls = gl.info.render.calls; stats.tris = gl.info.render.triangles; stats.programs = gl.info.programs?.length ?? 0; };
/** Первый вызов только что собранного шейдера видеокарта может потерять, и предмет пропадёт из снимка. Игру спасает engine.start(), здесь греем сами. */
const warm = async () => { await gl.compileAsync(scene, camera); for (let i = 0; i < 2; i++) { gl.render(scene, camera); await new Promise((r) => setTimeout(r, 30)); } };
shared.uTime.value = num('t', 12.3); await warm(); draw(); /** Цена мокрого: один слой щебня на весь экран, мс. */
const bench = (n = 150) => {
  const m = put(new PlaneGeometry(3, 3).rotateX(-Math.PI / 2), new MeshStandardMaterial({ ...gravel, roughness: 0.9 }), 0, 5, 0), ctx = gl.getContext(), px = new Uint8Array(4), out: Record<string, number> = {}, dry = m.material, soaked = std(gravel, { puddles: 0.6 });
  scene.traverse((o) => { if ((o as { isLight?: boolean }).isLight) o.layers.enable(2); }); m.layers.set(2); camera.layers.set(2); camera.position.set(0, 5.5, 0.1); camera.lookAt(0, 5, 0); gl.autoClear = false; gl.shadowMap.autoUpdate = false;
  const run = (k: number) => { const t = performance.now(); for (let i = 0; i < k; i++) gl.render(scene, camera); ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px); return performance.now() - t; };
  for (let round = 0; round < 14; round++) for (const [name, mat, w] of [['без wet', dry, 0], ['wet, сухо', soaked, 0], ['wet, ливень', soaked, 1]] as const) { m.material = mat; wetness.level = wetness.rain = w; run(10); out[name] = Math.min(out[name] ?? 9, Math.round(run(n) / n * 1e4) / 1e4); }
  return out;
};
(globalThis as Record<string, unknown>).karpaty = { bench, engine: { stats }, gl, scene, camera, draw, wetness };
if (ask.has('live')) { let last = performance.now(); gl.setAnimationLoop((t) => { shared.uTime.value += Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t; draw(); }); }
document.documentElement.dataset.ready = '1';
