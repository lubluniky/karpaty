/** Снаружи: узкая колея в мокром щебне, насыпь, старые ели, столбы, нос паровоза и тот, кто стоит на путях. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector3, type SpotLight, type Texture } from 'three';
import { Geo, V, curve, fbm3, noise3, rng } from './geo.ts';
import { scan } from './mats.ts';
import { signalman } from './sdf.ts';

/** Ось пути: 32 м прямо, дальше уходит влево. s — метры вперёд, вперёд это −Z. */
export const track = (s: number) => (s < 32 ? 0 : -((s - 32) ** 2) / 95);
const dir = (s: number) => { const d = (track(s + 0.1) - track(s - 0.1)) / 0.2, l = Math.hypot(d, 1); return [d / l, -1 / l] as const; };
const side = (x: number, z: number) => Math.abs(x - track(-z));
export function landY(x: number, z: number): number {
  const d = side(x, z), r = Math.min(1, Math.max(0, (d - 1.5) / 1.6)), bank = Math.min(1, Math.max(0, (d - 3.2) / 9)), n = fbm3(x * 0.16, 3, z * 0.16, 4) - 0.5;
  return -0.16 - r * 0.42 + n * 1.1 * r + bank * bank * (x < track(-z) ? 3.4 : 1.5) + (noise3(x * 1.4, 1, z * 1.4) - 0.5) * 0.16 * r;
}
export function createTrack(env: Texture): Group {
  const G = new Group(), rail = new Geo(), wood = new Geo(), r = rng(4), N = 90, S = (i: number) => -4 + i * 0.9;
  // профиль рельса: головка, шейка, подошва
  const P: [number, number][] = [[-0.022, -0.004], [-0.018, 0], [0.018, 0], [0.022, -0.004], [0.022, -0.02], [0.006, -0.028], [0.006, -0.072], [0.036, -0.08], [0.036, -0.086], [-0.036, -0.086], [-0.036, -0.08], [-0.006, -0.072], [-0.006, -0.028], [-0.022, -0.02]];
  for (const g of [-0.396, 0.396]) for (let k = 0; k < P.length; k++) { const a = P[k]!, b = P[(k + 1) % P.length]!, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l; let o = -1; const top = k <= 2 ? 1 : 0.55; for (let i = 0; i <= N; i++) { const s = S(i), [tx, tz] = dir(s), rx = -tz, rz = tx, q = (p: [number, number], t: number) => rail.v(track(s) + rx * (g + p[0]), p[1], -s + rz * (g + p[0]), rx * nx, ny, rz * nx, s, t, top); const v = [q(a, 0), q(b, l * 6)]; if (o >= 0) rail.quad(o, v[0]!, v[1]!, o + 1); o = v[0]!; } }
  const m = new Matrix4(), ob = new Object3D(); for (let s = -3; s < 74; s += 0.62) { const [tx, tz] = dir(s); ob.position.set(track(s) + (r() - 0.5) * 0.05, -0.145 + r() * 0.012, -s); ob.rotation.set((r() - 0.5) * 0.03, Math.atan2(-tx, -tz) + (r() - 0.5) * 0.05, (r() - 0.5) * 0.02); ob.updateMatrix(); wood.at(m.copy(ob.matrix)); wood.tint = 0.65 + r() * 0.5; wood.box(-0.7, 0.7, -0.07, 0.055, -0.105, 0.105, 0.014, 0.9); for (const g of [-0.396, 0.396]) { wood.tint = 0.3; for (const e of [-0.06, 0.06]) wood.box(g + e - 0.014, g + e + 0.014, 0.05, 0.085, -0.02, 0.02, 0.005, 3); } }
  const metal = scan('Metal053C', { scale: 1, env, envPower: 1.7, rough: 0.6, color: '#74787d', normal: 1.0 }), wm = scan('weathered_planks', { scale: 1.2, env, envPower: 0.9, rough: 0.6, color: '#2a2623', wet: 0.8, normal: 1.8 });
  const a = new Mesh(rail.build(), metal), b = new Mesh(wood.build(), wm); G.add(a, b);
  // щебень: гребёнка вершин мельче у пути, чтобы край не был ровным
  const bal = new Geo(), W = 22, id: number[] = []; for (let i = 0; i <= 150; i++) { const s = -4 + i * 0.52, [tx, tz] = dir(s); for (let j = 0; j <= W; j++) { const w = (j / W * 2 - 1) * 2.25, d = Math.abs(w), x = track(s) - tz * w, z = -s + tx * w, h = -0.115 - Math.max(0, d - 0.95) ** 1.5 * 0.34 + (noise3(x * 5, 0, z * 5) - 0.5) * 0.07 + (noise3(x * 15, 2, z * 15) - 0.5) * 0.035 - (d < 0.34 ? 0.0 : 0) + 0.02 * noise3(x * 2, 4, z * 2); id.push(bal.v(x, h, z, 0, 1, 0, x, z, 0.8 + 0.4 * noise3(x * 0.8, 5, z * 0.8))); } }
  for (let i = 0; i < 150; i++) for (let j = 0; j < W; j++) { const o = i * (W + 1) + j; bal.quad(id[o]!, id[o + 1]!, id[o + W + 2]!, id[o + W + 1]!); } const bg = bal.build(); bg.computeVertexNormals(); const bm = new Mesh(bg, scan('gravel_stones', { scale: 0.95, env, envPower: 0.4, rough: 1, color: '#4b4d50', wet: 0.55, normal: 1.7 })); G.add(bm);
  for (const q of [a, b, bm]) { q.receiveShadow = true; q.castShadow = q === b; } return G;
}
export function createLand(env: Texture): Mesh {
  const g = new Geo(), A = 74, B = 84; for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const u = i / A * 2 - 1, x = Math.sign(u) * Math.abs(u) ** 1.5 * 46 - 6 * (j / B) ** 2, z = 8 - (j / B) ** 1.15 * 100; g.v(x, landY(x, z), z, 0, 1, 0, x, z, 0.7 + 0.6 * noise3(x * 0.5, 8, z * 0.5)); }
  for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const o = j * (A + 1) + i; g.quad(o, o + 1, o + A + 2, o + A + 1); } const b = g.build(); b.computeVertexNormals(); const m = new Mesh(b, scan('forest_leaves_04', { scale: 0.42, env, envPower: 0.35, rough: 0.85, metal: 0, color: '#8a8478', normal: 1.6, wet: 0.4 })); m.receiveShadow = true; return m;
}
/** Еловая лапа из отсканированных веточек: ветка идёт слева направо, вторичные веточки свисают. */
function bough(img: CanvasImageSource, W0: number): Texture {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, r = rng(21);
  const R = [[0.307, 0.398, 0.645, 0.777, 0.485, 0.775], [0.637, 0.45, 0.96, 0.832, 0.79, 0.828], [0.655, 0.04, 0.94, 0.37, 0.81, 0.367], [0.193, 0.045, 0.43, 0.312, 0.309, 0.31]] as const;
  const put = (x: number, y: number, a: number, L: number, dark: number) => { const q = R[r() * 4 | 0]!, w = (q[2] - q[0]) * W0, h = (q[3] - q[1]) * W0, k = L / h; g.save(); g.translate(x, y); g.rotate(a + Math.PI / 2); g.scale(k * (r() < 0.5 ? -1 : 1), k); g.filter = `brightness(${dark})`; g.drawImage(img, q[0] * W0, q[1] * W0, w, h, -(q[4] - q[0]) * W0, -(q[5] - q[1]) * W0, w, h); g.restore(); };
  const stem = (t: number) => [6 + t * 900, 200 + t * t * 60] as const;
  for (const pass of [0, 1, 2]) for (let i = 0; i < 26; i++) { const t = 0.05 + i / 26 * 0.9, [x, y] = stem(t), L = (150 + 90 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.15))) * (0.75 + r() * 0.45) * (pass === 2 ? 0.7 : 1); for (const s of [-1, 1]) put(x, y, s > 0 ? 0.95 + r() * 0.5 : -(0.75 + r() * 0.4), L * (s > 0 ? 1.12 : 0.8), 0.55 + pass * 0.22 + r() * 0.15); }
  g.strokeStyle = '#2a2018'; g.lineCap = 'round'; for (let i = 0; i < 30; i++) { const a = stem(i / 30), b = stem((i + 1) / 30); g.lineWidth = 11 * (1 - i / 32); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); } put(890, 252, 0.1, 180, 0.9);
  // край без светлой каймы: цвет растекается под прозрачное
  const d = document.createElement('canvas'); d.width = W; d.height = H; const f = d.getContext('2d')!; f.fillStyle = '#20281a'; f.fillRect(0, 0, W, H); f.drawImage(c, 0, 0); const A = g.getImageData(0, 0, W, H), B = f.getImageData(0, 0, W, H); for (let k = 0; k < W * H; k++) { for (let e = 0; e < 3; e++) A.data[k * 4 + e] = B.data[k * 4 + e]!; } g.putImageData(A, 0, 0);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; t.minFilter = LinearMipmapLinearFilter; t.premultiplyAlpha = false; return t;
}
function spruce(seed: number, H: number, bare: number, R: number): { wood: BufferGeometry; leaf: BufferGeometry } {
  const r = rng(seed), w = new Geo(), l = new Geo(), bx = (r() - 0.5) * 0.5, bz = (r() - 0.5) * 0.5, at = (y: number) => V(bx * (y / H) ** 2 * 1.6 + Math.sin(y * 0.4 + seed) * 0.05, y, bz * (y / H) ** 2 * 1.6 + Math.cos(y * 0.33 + seed) * 0.05);
  const N = 13; w.tube(Array.from({ length: N + 1 }, (_, i) => at((i / N) ** 1.3 * H * 0.97 - 0.3)), (t) => { const y = t ** 1.3; return R * (1 - y * 0.95) + R * 0.9 * Math.exp(-y * H * 1.9); }, 11, 1, (t) => 0.5 + 0.5 * Math.min(1, t ** 1.3 * H / 1.4), false);
  for (let i = 0; i < bare * 3; i++) { const y = 0.9 + r() * (bare + 0.5), a = r() * 6.28, L = 0.35 + r() * r() * 1.5, b = at(y), c = Math.cos(a), s = Math.sin(a), dr = -0.05 - r() * 0.3; w.tube([b, V(b.x + c * L * 0.5, y + dr * L * 0.35, b.z + s * L * 0.5), V(b.x + c * L, y + dr * L * 1.1, b.z + s * L)], (t) => 0.016 * (1 - t * 0.8), 4, 1, () => 0.55, false); }
  const T = Math.floor((H - bare) / 0.56); for (let k = 0; k < T; k++) { const f = k / T, y = bare + (H - bare) * f, n = f > 0.9 ? 3 : 5, Lm = (0.55 + 2.3 * (1 - f) ** 0.8) * Math.min(1, 0.55 + f * 4); for (let j = 0; j < n; j++) { const a = j / n * 6.283 + k * 2.1 + r() * 0.5, L = Lm * (0.75 + r() * 0.5), wd = L * 0.46 + 0.1, dr = -(0.32 - f * 0.55) - r() * 0.16, c = Math.cos(a), s = Math.sin(a), b = at(y), t = 0.55 + r() * 0.6, P: number[] = [];
    for (let e = 0; e < 3; e++) { const q = e / 2, x = L * q, h = dr * L * (q * 1.25 - q * q * 0.5), sag = -0.24 * L * q; for (const g of [-1, 0, 1]) { const o = g * wd * 0.5, yy = b.y + h + (g ? sag * 0.55 - 0.05 : 0); P.push(l.v(b.x + c * x - s * o, yy, b.z + s * x + c * o, c * 0.45 - s * g * 0.35, 0.75, s * 0.45 + c * g * 0.35, q, 0.5 + g * 0.5, t * (0.5 + q * 0.6))); } }
    for (let e = 0; e < 2; e++) for (let g = 0; g < 2; g++) l.quad(P[e * 3 + g]!, P[e * 3 + g + 1]!, P[e * 3 + g + 4]!, P[e * 3 + g + 3]!); } }
  return { wood: w.build(), leaf: l.build() };
}
export function createForest(twigs: Texture, env: Texture): Group {
  const G = new Group(), r = rng(31), im = twigs.image as HTMLImageElement, card = bough(im, im.width), o = new Object3D(), bark = scan('pine_bark', { scale: 0.85, env, envPower: 0.3, rough: 0.8, metal: 0, color: '#77706a', normal: 1.6 });
  bark.map!.repeat.set(1.1, 0.8);
  const leaf = new MeshStandardMaterial({ map: card, alphaTest: 0.45, side: DoubleSide, roughness: 0.62, vertexColors: true, color: '#7e8a78', envMap: env, envMapIntensity: 0.25 }); leaf.alphaToCoverage = true;
  leaf.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', 'normal = normalize(vNormal);'); };
  const big: number[][] = [], young: number[][] = [];
  // первые стволы расставлены руками: они режут луч и держат края кадра
  for (const q of [[-2.75, 9.5], [2.9, 11.5], [-3.3, 16.5], [3.1, 19.5], [-2.9, 23.5], [2.75, 27.5], [-4.6, 13], [4.8, 15], [3.6, 33], [1.9, 38], [-3.6, 30], [4.4, 24.5], [0.9, 47], [3.2, 43]] as const) big.push([q[0], q[1], r() * 6, 0.85 + r() * 0.3]);
  for (let k = 0; k < 900 && big.length < 62; k++) { const s = 3 + r() * 80, x = track(s) + (r() < 0.5 ? -1 : 1) * (4.4 + r() * r() * 26); if ([...big, ...young].some((q) => Math.hypot(q[0]! - x, q[1]! - s) < 2.1)) continue; if (side(x, -s) > 3.6) big.push([x, s, r() * 6, 0.75 + r() * 0.5]); }
  for (let k = 0; k < 400 && young.length < 34; k++) { const s = 6 + r() * 62, x = track(s) + (r() < 0.5 ? -1 : 1) * (3.4 + r() * 11); if (side(x, -s) > 3) young.push([x, s, r() * 6, 0.45 + r() * 0.75]); }
  const put = (list: number[][], K: number, make: (k: number) => ReturnType<typeof spruce>, cast: boolean) => { for (let k = 0; k < K; k++) { const L = list.filter((_, i) => i % K === k), t = make(k); for (const [g, m] of [[t.wood, bark], [t.leaf, leaf]] as const) { const q = new InstancedMesh(g, m, L.length); L.forEach((e, i) => { o.position.set(e[0]!, landY(e[0]!, -e[1]!) - 0.05, -e[1]!); o.rotation.set((Math.sin(e[2]! * 7)) * 0.025, e[2]!, Math.sin(e[2]! * 11) * 0.03); o.scale.setScalar(e[3]!); o.updateMatrix(); q.setMatrixAt(i, o.matrix); }); q.castShadow = cast; q.receiveShadow = cast; q.frustumCulled = false; G.add(q); } } };
  const near = (e: number[]) => e[1]! < 44 && Math.abs(e[0]!) < 7.5; put(big.filter(near), 2, (k) => spruce(k + 5, 19 + k * 2.4, 4.6 + k * 1.3, 0.19 + k * 0.03), true); put(big.filter((e) => !near(e)), 1, () => spruce(9, 21, 6, 0.24), false); put(young.filter(near), 1, () => spruce(40, 5.2, 0.35, 0.055), true); return G;
}
/** Телеграфные столбы вдоль пути: провода ведут взгляд к фигуре. */
export function createPoles(env: Texture): Group {
  const G = new Group(), w = new Geo(), k = new Geo(), at: Vector3[] = []; for (const s of [-6, 13.5, 33, 52]) { const [tx, tz] = dir(s), x = track(s) - tz * 2.55, z = -s + tx * 2.55, y = landY(x, z); w.tint = 0.8; w.tube([V(x, y - 0.3, z), V(x + 0.05, y + 3, z), V(x + 0.09, y + 6.1, z)], (t) => 0.1 - t * 0.025, 10, 1); w.box(x - 0.55, x + 0.72, y + 5.5, y + 5.6, z - 0.05, z + 0.05, 0.01, 1); w.box(x - 0.4, x + 0.57, y + 5.0, y + 5.09, z - 0.045, z + 0.045, 0.01, 1); at.push(V(x + 0.08, y + 5.6, z)); for (const d of [-0.5, -0.25, 0.4, 0.64]) w.tube([V(x + d, y + 5.6, z), V(x + d, y + 5.74, z)], 0.028, 7, 1, () => 1.8); }
  for (let i = 0; i < at.length - 1; i++) for (const d of [-0.58, -0.33, 0.32, 0.56]) { const a = at[i]!.clone(), b = at[i + 1]!.clone(); a.x += d; b.x += d; a.y += 0.14; b.y += 0.14; k.tube(Array.from({ length: 13 }, (_, j) => { const t = j / 12, p = a.clone().lerp(b, t); p.y -= Math.sin(Math.PI * t) * 0.42; return p; }), 0.006, 4, 1, () => 1, false); }
  const m = new Mesh(w.build(), scan('weathered_planks', { scale: 0.8, env, envPower: 0.12, rough: 1, metal: 0, color: '#4a433b', normal: 1.6 })), q = new Mesh(k.build(), new MeshStandardMaterial({ color: '#0a0b0c', roughness: 0.4, metalness: 0.6 })); m.castShadow = true; m.receiveShadow = true; G.add(m, q); return G;
}
/** Нос паровоза, каким он виден из окна: спина котла, сухопарник, труба, поручни, кожух прожектора. */
export function createNose(env: Texture): Group {
  const G = new Group(), b = new Geo(), t = new Geo(), Y = 1.36, R = 0.42, rot = (x: number, y: number, z: number) => new Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, y, z);
  b.at(rot(0, Y, -0.95)).lathe([[R, 0], [R, 3.35]], 56, 1); for (const z of [0.12, 1.05, 2.05, 3.0]) b.lathe([[R, z], [R + 0.012, z + 0.002], [R + 0.012, z + 0.002], [R + 0.012, z + 0.06], [R + 0.012, z + 0.06], [R, z + 0.062]], 56, 1);
  b.lathe([[R + 0.03, 3.3], [R + 0.03, 3.3], [R + 0.03, 3.42], [R + 0.01, 3.45], [0, 3.47]], 56, 1);
  b.at(new Matrix4().setPosition(0, Y + R - 0.04, -2.2)).lathe([[0.22, 0], [0.19, 0.04], [0.18, 0.07], [0.178, 0.12], [0.155, 0.17], [0.09, 0.2], [0, 0.205]], 36, 1);
  b.at(new Matrix4().setPosition(0, Y + R - 0.04, -3.75)).lathe([[0.15, 0], [0.11, 0.04], [0.092, 0.09], [0.092, 0.3], [0.115, 0.315], [0.12, 0.34], [0.11, 0.36], [0.088, 0.36], [0.08, 0.2]], 30, 1);
  b.at(null); for (const s of [-1, 1]) { b.tube(curve([V(s * 0.43, 1.70, -0.9), V(s * 0.43, 1.70, -2.4), V(s * 0.4, 1.70, -3.9), V(s * 0.2, 1.74, -4.32)], 20), 0.0125, 8, 1); for (const z of [-1.4, -2.6, -3.7]) b.tube([V(s * 0.36, 1.60, z), V(s * 0.43, 1.70, z)], 0.012, 7, 1); }
  // прожектор: жестяной кожух, видно только спину и обод
  b.at(rot(0, 1.80, -4.06)).lathe([[0, -0.02], [0.06, 0], [0.095, 0.03], [0.11, 0.08], [0.112, 0.2], [0.126, 0.21], [0.126, 0.25], [0.11, 0.25]], 34, 1); b.at(null).box(-0.05, 0.05, 1.74, 1.72, -4.2, -4.06, 0.008); b.tube(curve([V(0.05, 1.88, -4.0), V(0.14, 1.80, -3.7), V(0.24, 1.74, -3.2), V(0.27, 1.72, -2.2), V(0.27, 1.72, -0.95)], 24), 0.011, 7, 1, () => 0.6);
  t.tube(curve([V(-0.15, 1.82, -2.2), V(-0.24, 1.76, -1.9), V(-0.27, 1.72, -1.3), V(-0.27, 1.72, -0.9)], 16), 0.016, 9, 1); t.at(new Matrix4().setPosition(0.12, Y + R - 0.03, -1.7)).lathe([[0.026, 0], [0.026, 0.04], [0.014, 0.05], [0.019, 0.07], [0.028, 0.11], [0.029, 0.135], [0.018, 0.155], [0, 0.16]], 20, 1);
  const m = new Mesh(b.build(), scan('Metal046B', { scale: 1.1, env, envPower: 0.22, rough: 0.75, color: '#8d9298', wet: 0.5 })), q = new Mesh(t.build(), scan('Metal042B', { scale: 2, env, envPower: 0.3, rough: 0.8, color: '#b98d4c' })); G.add(m, q); return G;
}
export function createSignalman(env: Texture): { root: Group; lamp: Vector3 } {
  const G = new Group(), s = 20.5, body = new Mesh(signalman(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, envMap: env, envMapIntensity: 0.15 })); G.add(body); // тень в тумане выглядела вторым человеком
 
  const k = new Geo(), c = V(0.31, 0.6, 0.06); k.at(new Matrix4().setPosition(c.x, c.y - 0.13, c.z)).lathe([[0, 0], [0.07, 0], [0.07, 0], [0.07, 0.03], [0.055, 0.035]], 16).lathe([[0.055, 0.17], [0.07, 0.175], [0.066, 0.2], [0.03, 0.235], [0.026, 0.26], [0, 0.262]], 16); k.at(null); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.78; k.tube([V(c.x + Math.cos(a) * 0.062, c.y - 0.1, c.z + Math.sin(a) * 0.062), V(c.x + Math.cos(a) * 0.062, c.y + 0.045, c.z + Math.sin(a) * 0.062)], 0.005, 5); } k.tube([V(c.x - 0.05, c.y + 0.07, c.z), V(c.x - 0.03, c.y + 0.2, c.z), V(c.x + 0.03, c.y + 0.2, c.z), V(c.x + 0.05, c.y + 0.07, c.z)], 0.004, 5);
  G.add(new Mesh(k.build(), new MeshStandardMaterial({ color: '#17181a', roughness: 0.5, metalness: 0.7 }))); const g = new Geo(); g.at(new Matrix4().setPosition(c.x, c.y - 0.1, c.z)).lathe([[0.048, 0], [0.056, 0.05], [0.056, 0.09], [0.046, 0.14]], 18); G.add(new Mesh(g.build(), new ShaderMaterial({ vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(26., 1.5, .55, 1.); }' })));
  G.position.set(track(s) - 0.02, -0.02, -s); G.updateMatrixWorld(); return { root: G, lamp: c.clone().applyMatrix4(G.matrixWorld) };
}
/** Морось в луче: короткие штрихи, видны только там, где есть свет. */
export function createDrizzle(beam: SpotLight, n = 900): Mesh {
  const g = new InstancedBufferGeometry(), p = new PlaneGeometry(1, 1), r = rng(6), a = new Float32Array(n * 4).map(() => r()); g.index = p.index; g.setAttribute('position', p.attributes.position!); g.setAttribute('uv', p.attributes.uv!); g.setAttribute('aR', new InstancedBufferAttribute(a, 4)); g.instanceCount = n;
  const m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uT: { value: 0 }, uL: { value: beam.position }, uC: { value: Math.cos(beam.angle) } }, vertexShader: `attribute vec4 aR; uniform float uT, uC; uniform vec3 uL; varying vec2 vQ; varying float vA; void main(){ vQ = uv * 2. - 1.; vec3 p = vec3((aR.x - .5) * 13., mod(aR.y * 6. - uT * (2.2 + aR.w), 6.) - .3, -5.2 - aR.z * aR.z * 26.); vec3 l = p - uL; float r = length(l), q = dot(l / r, vec3(0., -.045, -1.)); vA = smoothstep(uC, .985, q) * 3.4 / (1. + r * r * .1) * (.3 + aR.w); vec4 c = viewMatrix * vec4(p, 1.); float s = .0035 + aR.w * .003; c.xy += vec2(position.x * s + position.y * .012, position.y * (.05 + aR.x * .05)); gl_Position = projectionMatrix * c; }`, fragmentShader: 'varying vec2 vQ; varying float vA; void main(){ gl_FragColor = vec4(vec3(1., .94, .84) * vA * (1. - vQ.y * vQ.y) * (1. - abs(vQ.x)), 1.); }' });
  const q = new Mesh(g, m); q.frustumCulled = false; q.onBeforeRender = () => { m.uniforms.uT!.value = performance.now() / 1000; }; return q;
}
void BufferAttribute; void Color;
