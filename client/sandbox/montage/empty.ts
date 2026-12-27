/**
 * Порожняк, набросок. ?s=место его носа на пути, &eye=x,y,z&at=x,y,z — от его носа (x влево, z вперёд по ходу), &fov, &k=0..1 фаза дыхания (без k дышит сам), &torch=сила, &n=вагонов, &sound нет.
 */
import { BoxGeometry, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RedFormat, Vector3, type Object3D } from 'three';
import { initArt, model } from '../../src/art/index.ts';
import { setMood } from '../../src/engine/mood/index.ts';
import { createPost } from '../../src/engine/post/index.ts';
import { createEngine, shared } from '../../src/engine/index.ts';
import { railAt } from '../../src/world/data.ts';
import { loadWorld } from '../../src/world/index.ts';

const ask = new URLSearchParams(location.search), num = (k: string, d: number) => Number(ask.get(k) ?? d), vec = (k: string, d: string) => new Vector3(...(ask.get(k) ?? d).split(',').map(Number) as [number, number, number]);
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { world, camera } = engine;
initArt({ renderer: engine.renderer, scene: engine.scene, base: new URL('../assets/', location.href).href, quality: engine.quality });
const w = await loadWorld(num('ch', 1)); engine.add(w); shared.uBake.value.set(0, 1, 0);

/** Дыхание на стекле: от краёв к середине, комками, с дорожками от капель. */
const N = 128, px = new Uint8Array(N * N), hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const u = x / N * 2 - 1, v = y / N * 2 - 1, r = Math.hypot(u * 0.92, v * 0.92), run = Math.max(0, 1 - Math.abs(noise(x * 0.11, 3.3) - 0.5) * 16) * Math.max(0, noise(x * 0.11, 9) * 1.4 - (v + 1) * 0.5);
  px[y * N + x] = 255 * Math.min(1, Math.max(0, 0.98 - 0.58 * r + 0.62 * (noise(x * 0.055, y * 0.055) - 0.5) + 0.26 * (noise(x * 0.13 + 40, y * 0.13) - 0.5) + 0.12 * (noise(x * 0.4, y * 0.4) - 0.5) - 0.8 * run));
}
const tex = new DataTexture(px, N, N, RedFormat); tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
const uBreath = { value: num('k', 1) }, pane = new MeshStandardMaterial({ name: 'breath', color: 0x5d6a6e, roughness: 0.95, map: tex });
pane.onBeforeCompile = (p) => {
  p.uniforms.uBreath = uBreath; p.fragmentShader = `uniform float uBreath;\n${p.fragmentShader}`.replace('#include <map_fragment>', `float fogged = smoothstep( 1.18 - uBreath, 1.62 - uBreath, texture2D( map, vMapUv ).r + 0.16 );
diffuseColor.rgb = mix( vec3( 0.006, 0.008, 0.009 ), diffuseColor.rgb, fogged );`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( 0.07, roughness, fogged );');
};
const black = new MeshBasicMaterial({ color: 0x010101 });
const glass = (o: Object3D, x: number, y: number, z: number, wd: number, h: number, yaw: number) => { const m = new Mesh(new PlaneGeometry(wd, h), pane); m.position.set(x, y, z); m.rotation.y = yaw; m.receiveShadow = true; o.add(m); };
const cars: { o: Group; at: number }[] = [], miss: string[] = [], add = async (id: string, at: number, tint?: [number, number, number]) => {
  const o = new Group(), m = await model(id); if (!m) { miss.push(id); return o; } const r = m.root.clone(true); r.traverse((q) => { const s = q as Mesh; if (s.isMesh && tint) (s.material as MeshStandardMaterial).color.setRGB(...tint); }); o.add(cars.some((c) => c.o.name === id) ? r : m.root); o.name = id; cars.push({ o, at }); world.add(o); return o;
};
const L = await add('loco-dead', -4.02);
for (const s of [-1, 1]) { glass(L, s * 0.83, 2.55, -0.938, 0.46, 0.74, 0); glass(L, s * 1.136, 2.305, -1.35, 0.5, 0.69, s * Math.PI / 2); }
{ const b = new Mesh(new BoxGeometry(2.2, 2.2, 2.2), black); b.position.set(0, 2.1, -2.08); L.add(b); }
for (let i = 0; i < num('n', 2); i++) {
  const o = await add('wagon-ext', -4.02 - 4.02 - 5.42 - 0.3 - i * 11.2, [0.52, 0.36, 0.28]); const b = new Mesh(new BoxGeometry(2.24, 2.1, 8.5), black); b.position.set(0, 2.15, 0); o.add(b);
  for (const z of [-3.5, -2.1, -0.7, 0.7, 2.1, 3.5]) for (const s of [-1, 1]) glass(o, s * 1.15, 2.3, z, 0.86, 0.82, s * Math.PI / 2);
}
const S = num('s', 120), P = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, put = (at: number) => railAt(w.data.rail, S + at, P);
for (const c of cars) { const p = put(c.at); c.o.position.set(p.x, p.y, p.z); c.o.rotation.set(-Math.atan(p.grade), p.yaw, 0, 'YXZ'); }
/** Точка у пути: z — метры вдоль рельса от носа, x — вбок, y — над головкой. */
const spot = (v: Vector3) => { const p = put(v.z), c = Math.cos(p.yaw), s = Math.sin(p.yaw); return new Vector3(p.x + v.x * c, p.y + v.y, p.z - v.x * s); };
const eye = spot(vec('eye', '0,1.7,40')), at = spot(vec('at', '0,1.9,0')), dir = at.sub(eye).normalize();
camera.fov = num('fov', 62); camera.near = 0.05; camera.updateProjectionMatrix();
engine.light({ kind: 'spot', pos: new Vector3(-0.22, -0.18, -0.1), dir: new Vector3(0.012, -0.008, -1), parent: camera, color: 0xfff0d2, intensity: num('torch', 45), range: num('range', 60), angle: 0.36, soft: 0.7, key: 1 });
engine.add({ update(_d, e) { camera.position.copy(eye); camera.rotation.set(Math.asin(dir.y), Math.atan2(-dir.x, -dir.z), 0, 'YXZ'); if (!ask.has('k')) uBreath.value = 0.5 - 0.5 * Math.cos(e.time * Math.PI * 2 / 5.2); } });
engine.post = createPost({ air: w.air }); setMood(engine, ask.get('mood') as 'ch1' ?? 'ch1', 1); if (ask.has('exp')) engine.mood.exposure = num('exp', 1);
(globalThis as Record<string, unknown>).karpaty = { engine, w }; await engine.start(); if (miss.length) console.error('нет моделей', miss.join(' '));
setTimeout(() => { document.documentElement.dataset.ready = '1'; }, 2500);
