/** Кадр K1 «кабина». Свои заготовки, пока не пришли части соседей. ?shot=cab */
import { Color, DepthTexture, DirectionalLight, HalfFloatType, HemisphereLight, Matrix4, PCFShadowMap, PerspectiveCamera, PointLight, Scene, SpotLight, UnsignedIntType, Vector3, Vector4, WebGLRenderTarget, WebGLRenderer } from 'three';
import { createPost, type PostFrame } from '../../src/engine/post/index.ts';
import { shared } from '../../src/engine/shared.ts';
import type { Engine } from '../../src/engine/types.ts';
import { createAir } from './air.ts';
import { FRONT, PANES, createCab } from './cab.ts';
import { V } from './geo.ts';
import { environments, loaded, tex } from './mats.ts';
import { createWoods } from './forest.ts';
import { createDrizzle, createForest, createLand, createNose, createPoles, createRails, createSignalman } from './world.ts';

const T0 = performance.now(), marks: Record<string, number> = {}, mark = (n: string) => { marks[n] = Math.round(performance.now() - T0); }, breathe = () => new Promise((k) => setTimeout(k, 0));
await new Promise<void>((k) => { if (document.readyState === 'complete') k(); else addEventListener('load', () => k(), { once: true }); setTimeout(k, 400); });
const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d), canvas = document.getElementById('view') as HTMLCanvasElement;
const r = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }), scene = new Scene(), PHONE = innerWidth / innerHeight > 1.8, cam = new PerspectiveCamera(num('fov', PHONE ? 54 : 70), innerWidth / innerHeight, 0.05, 260);
r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; r.info.autoReset = false; scene.background = new Color(0.0035, 0.0048, 0.0068);
cam.position.set(num('x', -0.62), num('y', 1.62 + 1.05), num('z', 0)); cam.rotation.order = 'YXZ'; cam.rotation.set(num('pitch', PHONE ? -0.12 : -0.095), num('yaw', -0.085), 0); cam.updateMatrixWorld();
const env = environments(r), twigs = tex('fir_twigs', true);
const beam = new SpotLight(new Color(1, 0.93, 0.8), num('beam', 780), 0, 0.47, 0.7, 1.7); beam.position.set(0, 1.9, -4.36); beam.target.position.set(-0.3, 1.5, -34); beam.castShadow = true; beam.shadow.mapSize.set(1024, 1024); beam.shadow.camera.near = 0.6; beam.shadow.camera.far = 90; beam.shadow.bias = -0.0008; beam.shadow.radius = 2; scene.add(beam, beam.target);
const moonDir = V(-0.62, 0.6, -0.75).normalize(), moon = new DirectionalLight(new Color(0.5, 0.64, 0.86), 0.24); moon.position.copy(moonDir).multiplyScalar(40); scene.add(moon, new HemisphereLight(new Color(0.42, 0.55, 0.75), new Color(0.16, 0.19, 0.24), num('amb', 0.2)));
const fire = new PointLight(new Color(1, 0.33, 0.07), num('fire', 4.4), 4.6, 1.55); fire.position.set(-0.4, 1.5, -0.2); const fill = new PointLight(new Color(0.74, 0.8, 0.86), 1.25, 3, 1.1); fill.position.set(-0.55, 2.95, -0.42); const fill2 = new PointLight(new Color(0.66, 0.78, 0.92), 0.9, 2.4, 1.2); fill2.position.set(0.62, 2.95, -0.45); scene.add(fire, fill, fill2);
await loaded(); mark('scans'); await breathe();
const man = createSignalman(env.out, num('man', PHONE ? 15.5 : 19)), red = new PointLight(new Color(1, 0.05, 0.02), 14, 10, 1.7); red.position.copy(man.lamp).add(V(0, 0, 0.12)); scene.add(red, man.root);
mark('man'); await breathe();
const cab = createCab(env.cab); mark('cab'); await breathe();
const drizzle = createDrizzle(beam); scene.add(await createRails(env.out, r, cam), createLand(env.out), ...(q.has('old') ? [createForest(twigs, env.out)] : []), createPoles(env.out), createNose(env.out), cab.root, drizzle);
shared.uMoon.value.set(moonDir.x, moonDir.y, moonDir.z, 0.5); const woods = q.has('old') ? null : await createWoods(r, scene, cam, beam, q.get('q') ?? 'high'); mark('world'); await loaded(); // часть сканов просят уже при сборке
const air = createAir(beam, { pos: man.lamp, color: new Vector3(1.1, 0.035, 0.014), soft: 0.09 }, { density: num('fog', 0.03), ground: 0.05, moonDir, moon: new Vector3(0.1, 0.13, 0.17), ambient: new Vector3(0.0085, 0.0115, 0.0155), beamPower: num('shaft', 46) });
const post = createPost({ air }); post.glass = { inverse: new Matrix4(), z: FRONT, panes: PANES, rain: num('rain', 1), wipe: new Vector4(-0.56, 2.62, 0.3, 0.17) };
if (q.has('out')) { post.glass = null; cab.root.visible = false; } post.setBrightness(num('bright', 0.5));
const stats = { frame: 0, js: 0, calls: 0, tris: 0, dpr: 1 }, engine = { renderer: r, camera: cam, scene, quality: q.get('q') ?? 'high', time: 3.33, mood: { exposure: num('exp', 1.25) }, stats } as unknown as Engine;
let rt: WebGLRenderTarget | null = null; const f = {} as PostFrame;
function fit(): void {
  const d = devicePixelRatio, w = Math.round(innerWidth * d), h = Math.round(innerHeight * d); r.setPixelRatio(1); r.setSize(w, h, false); rt?.dispose(); rt = new WebGLRenderTarget(w, h, { type: HalfFloatType, samples: w * h < 1.4e6 ? 4 : 2 }); rt.depthTexture = new DepthTexture(w, h, UnsignedIntType); Object.assign(f, { color: rt.texture, depth: rt.depthTexture, width: w, height: h, outWidth: w, outHeight: h }); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); post.resize(f); stats.dpr = d;
}
addEventListener('resize', fit); fit();
function frame(): void { const t = performance.now(); engine.time += 1 / 60; woods?.update(1 / 60, engine.time); cab.tick(engine.time); fire.intensity = num('fire', 4.4) * (0.9 + 0.1 * Math.sin(engine.time * 11) * Math.sin(engine.time * 7.3)); r.info.reset(); r.setRenderTarget(rt); r.render(scene, cam); post.render(f, engine, 1 / 60); stats.calls = r.info.render.calls; stats.tris = r.info.render.triangles; stats.js = performance.now() - t; }
Object.assign(globalThis, { karpaty: { marks, get mb() { let n = 0; const seen = new Set<unknown>(), t = (x: unknown) => { const q = x as { isTexture?: boolean; image?: { width: number; height: number }; type?: number } | null; if (!q?.isTexture || seen.has(q)) return; seen.add(q); if (q.image?.width) n += q.image.width * q.image.height * (q.type === HalfFloatType ? 8 : 4) * 1.33; }; scene.traverse((o) => { const m = o as unknown as { isMesh?: boolean; geometry: { attributes: Record<string, { array: { byteLength: number } }>; index: { array: { byteLength: number } } | null }; material: Record<string, unknown> }; if (!m.isMesh || seen.has(m.geometry)) return; seen.add(m.geometry); for (const a of Object.values(m.geometry.attributes)) n += a.array.byteLength; n += m.geometry.index?.array.byteLength ?? 0; for (const v of Object.values(m.material)) t(v); }); const px = f.width * f.height; return { textures_geometry: Math.round(n / 1048576), frame: Math.round((px * (12 * (px < 1.4e6 ? 5 : 3) + 8) + px / 4 * 8 * 1.33 + px / 16 * 8 + 1024 * 1024 * 4) / 1048576) }; }, get heavy() { const o: [string, number][] = []; scene.traverse((m) => { const q = m as unknown as { isMesh?: boolean; count?: number; castShadow: boolean; geometry: { index: { count: number } }; material: { map?: { source: { data: { src?: string } } } } }; if (q.isMesh) o.push([`${q.material.map?.source.data.src?.split('/').pop() ?? ''}${q.castShadow ? ' тень' : ''}`, Math.round(q.geometry.index.count / 3 * (q.count ?? 1))]); }); return o.sort((a, b) => b[1] - a[1]).slice(0, 12); }, engine, post, scene, frame } });
if (q.has('live')) r.setAnimationLoop(frame); else { frame(); mark('frame1'); await breathe(); frame(); }
r.getContext().finish(); mark('done'); document.documentElement.dataset.ready = '1';
