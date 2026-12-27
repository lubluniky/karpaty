/**
 * Песочница движка: земля и берёзы-заглушки из fakeWorld, костёр, двое, глаза в темноте.
 * ?view=0..3 — откуда смотрим; ?q=low|mid|high; ?dpr=1; ?still=1 — без надписи; ?lamps=12 — сколько огней разбросать.
 */
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { fakeWorld, heightAt } from '../world/data.ts';
import { createEngine, type PointLight } from './index.ts';

const ask = new URLSearchParams(location.search), num = (k: string, d: number) => Number(ask.get(k) ?? d);
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement);
const { scene, camera, focus } = engine, d = fakeWorld(), up = new Vector3(0, 1, 0);

// земля кусками по 32 м, чтобы работало отсечение
const ground = new MeshLambertMaterial({ vertexColors: true }), paint = ['#5f7f4a', '#6b5a3c', '#7a6a50', '#a89a78'].map((c) => new Color(c)), S = 32, N = d.size + 1;
for (let cz = 0; cz < d.size; cz += S) for (let cx = 0; cx < d.size; cx += S) {
  const g = new BufferGeometry(), p = new Float32Array((S + 1) ** 2 * 3), c = new Float32Array(p.length), n = new Float32Array(p.length), ix: number[] = [], col = new Color(), v = new Vector3();
  for (let j = 0, k = 0; j <= S; j++) for (let i = 0; i <= S; i++, k += 3) {
    const x = cx + i, z = cz + j, h = (a: number, b: number) => d.heights[Math.min(d.size, Math.max(0, b)) * N + Math.min(d.size, Math.max(0, a))]!, q = (Math.min(d.size - 1, z) * d.size + Math.min(d.size - 1, x)) * 4;
    p.set([x - d.size / 2, h(x, z), z - d.size / 2], k); v.set(h(x - 1, z) - h(x + 1, z), 2, h(x, z - 1) - h(x, z + 1)).normalize().toArray(n, k);
    col.setRGB(0, 0, 0); for (let m = 0; m < 4; m++) { const w = d.splat[q + m]! / 255; col.r += paint[m]!.r * w; col.g += paint[m]!.g * w; col.b += paint[m]!.b * w; }
    col.multiplyScalar(0.75 + 0.4 * Math.abs(Math.sin(x * 12.9 + z * 78.2))).toArray(c, k);
    if (i < S && j < S) { const a = j * (S + 1) + i; ix.push(a, a + S + 1, a + 1, a + 1, a + S + 1, a + S + 2); }
  }
  g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('normal', new BufferAttribute(n, 3)); g.setAttribute('color', new BufferAttribute(c, 3)); g.setIndex(ix);
  const m = new Mesh(g, ground); m.receiveShadow = true; scene.add(m);
}

// предметы инстансами
const at = (i: number, dy: number, sx: number, sy: number, sz: number) => new Matrix4().compose(new Vector3(d.x[i]!, d.y[i]! + dy * d.scale[i]!, d.z[i]!), new Quaternion().setFromAxisAngle(up, d.yaw[i]!), new Vector3(sx, sy, sz).multiplyScalar(d.scale[i]!));
function crowd(type: string, geo: BufferGeometry, mat: MeshLambertMaterial | MeshStandardMaterial, dy: number, sx = 1, sy = 1, sz = 1): void {
  const t = d.types.indexOf(type), ids = Array.from(d.type.keys()).filter((i) => d.type[i] === t && Math.hypot(d.x[i]!, d.z[i]!) < 95);
  const m = new InstancedMesh(geo, mat, ids.length); ids.forEach((i, k) => m.setMatrixAt(k, at(i, dy, sx, sy, sz)));
  m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m);
}
const bark = new MeshLambertMaterial({ color: '#d9d6c8' }), leaf = new MeshLambertMaterial({ color: '#8c9a45', flatShading: true }), needle = new MeshLambertMaterial({ color: '#2f5344', flatShading: true }), stone = new MeshStandardMaterial({ color: '#77807c', roughness: 0.8, flatShading: true });
crowd('birch', new CylinderGeometry(0.1, 0.19, 7, 7, 1, true), bark, 3.5);
crowd('birch', new IcosahedronGeometry(1.5, 1), leaf, 6.6, 1, 1.35, 1);
crowd('pine', new CylinderGeometry(0.14, 0.28, 3, 6, 1, true), bark, 1.5);
crowd('pine', new ConeGeometry(2.1, 7, 8), needle, 5.6);
crowd('rock', new IcosahedronGeometry(0.9, 1), stone, 0.2, 1.2, 0.8, 1);
crowd('bush', new IcosahedronGeometry(0.7, 1), leaf, 0.35, 1.2, 0.8, 1.2);
crowd('log', new CylinderGeometry(0.3, 0.34, 3, 8), bark, 0.3, 1, 0.3, 1);

// костёр
const y0 = heightAt(d, 0, 0), fire = new Group(), flames: Mesh[] = [];
for (let i = 0; i < 4; i++) { const l = new Mesh(new CylinderGeometry(0.09, 0.12, 1.3, 7), new MeshStandardMaterial({ color: '#3a2417' })); l.rotation.set(1.15, (i * Math.PI) / 2, 0, 'YXZ'); l.position.y = 0.25; l.castShadow = true; fire.add(l); }
for (let i = 0; i < 3; i++) { const f = new Mesh(new ConeGeometry(0.34 - i * 0.08, 1.2 - i * 0.2, 9, 1, true), new MeshBasicMaterial({ color: new Color(['#e24217', '#ff8a2a', '#ffd37a'][i]!).multiplyScalar(2.2 + i), transparent: true, opacity: 0.75, blending: AdditiveBlending, depthWrite: false })); f.position.y = 0.62; flames.push(f); fire.add(f); }
fire.position.set(0, y0, 0); scene.add(fire);
const burn: PointLight = { pos: new Vector3(0, y0 + 1.1, 0), color: 0xff7a2c, intensity: 60, range: 19, flicker: 0.8 };
engine.light(burn);

// двое
const people = [0, 1].map((i) => {
  const g = new Group(), coat = new MeshStandardMaterial({ color: i ? '#7c3b2c' : '#35596b', roughness: 0.75 }), skin = new MeshStandardMaterial({ color: '#d9a27f', roughness: 0.6 });
  const body = new Mesh(new CapsuleGeometry(0.28, 0.75, 6, 14), coat), head = new Mesh(new SphereGeometry(0.21, 18, 12), skin), pack = new Mesh(new BoxGeometry(0.36, 0.45, 0.22), coat);
  body.position.y = 0.72; head.position.y = 1.5; pack.position.set(0, 0.95, -0.32); g.add(body, head, pack); g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  scene.add(g); engine.moving(g); return g;
});
const lantern: PointLight = { pos: new Vector3(), color: 0xffa24a, intensity: 9, range: 9, flicker: 0.25 };
engine.light(lantern);

// чужие глаза и лишние огни: отбору есть из чего выбирать
const eye = new MeshBasicMaterial({ color: new Color('#ffcf6a').multiplyScalar(3) }), eyes = new InstancedMesh(new SphereGeometry(0.05, 8, 6), eye, 12), M = new Matrix4();
for (let i = 0; i < 6; i++) { const a = -2.2 + i * 0.32, r = 13 + (i % 3) * 2.5, x = Math.sin(a) * r, z = Math.cos(a) * r * -1; for (const s of [0, 1]) { const w = s * 0.24 - 0.12; eyes.setMatrixAt(i * 2 + s, M.makeTranslation(x + Math.cos(a) * w, heightAt(d, x, z) + 0.75 + (i % 2) * 0.2, z + Math.sin(a) * w)); } }
scene.add(eyes);
for (let i = 0; i < num('lamps', 6); i++) { const a = i * 2.4, r = 22 + i * 5, x = Math.sin(a) * r, z = -Math.abs(Math.cos(a) * r); engine.light({ pos: new Vector3(x, heightAt(d, x, z) + 0.8, z), color: 0x49e0c0, intensity: 8, range: 8 }); }

const VIEW = [[7.5, 2.3, 9.5, 0, 1.6, -1], [0.5, 26, 34, 0, 0, -4], [-4, 1.1, 3.4, 1, 1.4, -3], [16, 3.5, 24, 0, 2, 0]][num('view', 0)]!;
engine.add({
  update(dt, e) {
    const t = e.time, x = Math.sin(t * 0.35) * 2.6, z = 1.4 + Math.cos(t * 0.35) * 1.4;
    people[0]!.position.set(x, heightAt(d, x, z), z); people[0]!.rotation.y = t * 0.35 + Math.PI / 2;
    people[1]!.position.set(-2.2, heightAt(d, -2.2, -0.8), -0.8); people[1]!.rotation.y = 1.2;
    lantern.pos.set(x + 0.4, people[0]!.position.y + 1, z + 0.2);
    focus.set(0, y0, 0); if (ask.has('walk')) focus.z = -t * 4;
    camera.position.set(VIEW[0]!, y0 + VIEW[1]!, VIEW[2]! + focus.z); camera.lookAt(VIEW[3]!, y0 + VIEW[4]!, VIEW[5]! + focus.z);
    for (let i = 0; i < 3; i++) { const f = flames[i]!; f.scale.set(1 + Math.sin(t * 9 + i) * 0.12, 1 + Math.sin(t * 13 + i * 2) * 0.18, 1 + Math.cos(t * 11 + i) * 0.12); f.rotation.y += dt * (2 + i); }
  },
});

(globalThis as Record<string, unknown>).karpaty = { engine };
await engine.start();
const say = document.getElementById('say')!, s = engine.stats;
if (!ask.has('still')) setInterval(() => { say.textContent = `${engine.quality}  ${s.dpr.toFixed(2)}x  ${s.frame.toFixed(1)} мс, скрипт ${s.js.toFixed(1)}\nвызовов ${s.calls}, ${(s.tris / 1000).toFixed(0)} тыс. треугольников, шейдеров ${s.programs}`; }, 500);
setTimeout(() => { document.documentElement.dataset.ready = '1'; }, 300);
