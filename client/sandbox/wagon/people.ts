/** Заглушки людей: напарник, рука с билетом, тот, кто снаружи. Уйдут, когда ляжут partner-sit.glb, hands.glb и безбилетник montage. */
import { BufferAttribute, CanvasTexture, Color, DoubleSide, Euler, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type BufferGeometry } from 'three';
import { fbm3, noise3 } from './geo.ts';
import { mat } from './mats.ts';
import { box, cap, ell, sdfMesh, type Field, type P3, type Prim } from './sdf.ts';

const C = (s: string) => new Color(s), W = C('#ffffff');
/** Развёртки у полей нет: кладём ткань по высоте и окружности. */
function wrap(g: BufferGeometry): BufferGeometry { const p = g.attributes.position!, u = g.attributes.uv as BufferAttribute; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) + p.getZ(i) * 0.8, p.getY(i) + p.getZ(i) * 0.35); return g; }
const turned = (d: Field, m: Matrix4): Field => { const e = m.clone().invert().elements; return (x, y, z) => d(e[0]! * x + e[4]! * y + e[8]! * z + e[12]!, e[1]! * x + e[5]! * y + e[9]! * z + e[13]!, e[2]! * x + e[6]! * y + e[10]! * z + e[14]!); };

/** Спит, привалившись к окну. Местные оси: таз в нуле, лицом в −Z, окно со стороны −X. */
export function partner(): Group {
  const o = new Group(), jacket: Prim[] = [], jeans: Prim[] = [], skin: Prim[] = [], knit: Prim[] = [], add = (l: Prim[], d: Field, k = 0.02, c = W) => l.push({ d, c, k });
  const chest: P3 = [-0.05, 0.4, 0.1], neck: P3 = [-0.075, 0.52, 0.06];
  add(jacket, cap([0.0, 0.02, 0.03], chest, 0.19, 0.175), 0.05); add(jacket, box([-0.035, 0.22, 0.055], [0.12, 0.2, 0.055], 0.1), 0.07); add(jacket, cap([-0.21, 0.44, 0.085], [0.13, 0.475, 0.075], 0.082, 0.082), 0.09);
  add(jacket, cap([-0.2, 0.5, 0.13], [0.05, 0.515, 0.12], 0.075, 0.075), 0.03); add(jacket, cap([-0.17, 0.535, 0.02], [0.02, 0.545, 0.0], 0.045, 0.045), 0.025); add(jacket, cap([-0.075, 0.5, -0.02], [-0.08, 0.565, 0.0], 0.095, 0.075), 0.03);
  for (const [s, e, h] of [[[0.165, 0.43, 0.08], [0.265, 0.17, 0.0], [0.06, 0.12, -0.21]], [[-0.245, 0.4, 0.085], [-0.275, 0.15, -0.01], [-0.06, 0.105, -0.21]]] as P3[][]) { add(jacket, cap(s!, e!, 0.088, 0.078), 0.075); add(jacket, cap(e!, h!, 0.078, 0.056), 0.045); add(skin, ell([h![0] * 0.72, h![1] - 0.004, h![2] - 0.05], [0.045, 0.034, 0.05]), 0.02, C('#c79a80')); for (let i = 0; i < 4; i++) add(skin, cap([h![0] * 0.5 - Math.sign(h![0]) * 0.012, h![1] + 0.012 - i * 0.017, h![2] - 0.075 + i * 0.004], [-h![0] * 0.25, h![1] + 0.004 - i * 0.017, h![2] - 0.072 + i * 0.006], 0.0098, 0.0084), 0.006, C('#c79a80')); }
  for (const s of [-1, 1]) add(jacket, box([s * 0.105 - 0.03, 0.12, -0.155], [0.045, 0.04, 0.004], 0.008), 0.008);
  add(jacket, cap([-0.15, -0.02, 0.0], [0.15, -0.02, 0.0], 0.15, 0.15), 0.06);
  for (const s of [-1, 1]) { const k: P3 = [s * 0.12 + 0.06, 0.0, -0.44]; add(jeans, cap([s * 0.1, 0.0, -0.02], k, 0.095, 0.072), 0.03); add(jeans, cap(k, [s * 0.13 + 0.07, -0.4, -0.38], 0.068, 0.052), 0.03); add(jeans, ell([s * 0.13 + 0.07, -0.45, -0.43], [0.05, 0.045, 0.13]), 0.02, C('#3a3430')); }
  const H = new Matrix4().makeRotationFromEuler(new Euler(-0.34, 0.3, -0.34, 'YXZ')).setPosition(-0.115, 0.66, -0.01), on = (d: Field) => turned(d, H), f = C('#d3a78c'), lip = C('#b0705f');
  add(skin, on(ell([0, 0.02, 0], [0.074, 0.1, 0.092])), 0.02, f); add(skin, on(ell([0, -0.052, -0.026], [0.052, 0.052, 0.058])), 0.03, f); add(skin, on(cap([0, 0.012, -0.088], [0, -0.022, -0.108], 0.0085, 0.013)), 0.014, f); for (const s of [-1, 1]) { add(skin, on(ell([s * 0.032, -0.02, -0.066], [0.022, 0.02, 0.02])), 0.02, f); add(skin, on(cap([s * 0.014, 0.024, -0.083], [s * 0.05, 0.024, -0.07], 0.0075, 0.006)), 0.012, f); add(skin, on(ell([s * 0.031, 0.008, -0.078], [0.014, 0.007, 0.007])), 0.006, C('#a87866')); add(skin, on(ell([s * 0.076, 0.0, 0.01], [0.01, 0.028, 0.018])), 0.008, f); add(skin, on(ell([s * 0.012, -0.025, -0.1], [0.0085, 0.007, 0.009])), 0.008, f); }
  add(skin, on(cap([-0.02, -0.051, -0.083], [0.02, -0.051, -0.083], 0.0055, 0.0055)), 0.006, lip); add(skin, on(cap([-0.014, -0.061, -0.08], [0.014, -0.061, -0.08], 0.0065, 0.0065)), 0.006, lip); add(skin, on(ell([0, -0.085, -0.068], [0.022, 0.018, 0.018])), 0.02, f); add(skin, cap(neck, [-0.1, 0.62, 0.02], 0.052, 0.05), 0.02, f);
  const cap1 = on(ell([0, 0.06, 0.012], [0.089, 0.092, 0.106])); add(knit, (x, y, z) => Math.max(cap1(x, y, z), -(on(box([0, -0.05, 0], [0.2, 0.1, 0.2], 0))(x, y, z))), 0.01); add(knit, on((x, y, z) => { const r = Math.hypot(x / 0.086, z / 0.103); return Math.hypot((r - 1) * 0.09, Math.max(0, Math.abs(y - 0.062) - 0.016)) - 0.0085; }), 0.008);
  // плотная ткань: крупные мягкие складки, у локтей мельче; гребни на поле дают глину, поэтому без них
  const line = (x: number, y: number) => Math.abs(x + 0.04 + (y - 0.3) * 0.1), fold = (x: number, y: number, z: number) => { const w = noise3(x * 4, y * 4, z * 4) * 5, arm = Math.min(1, Math.max(0, Math.abs(x + 0.03) - 0.13) * 9); return -Math.sin(y * 44 + x * (x < -0.03 ? 26 : -26) + w) * (0.0022 + 0.0034 * arm) - (noise3(x * 13, y * 10, z * 13) - 0.5) * 0.016 + (z < 0.02 ? 0.0035 * Math.exp(-((line(x, y) - 0.02) ** 2) / 0.000012) - 0.0035 * Math.exp(-(line(x, y) ** 2) / 0.000006) : 0); };
  const put = (g: BufferGeometry, m: MeshStandardMaterial) => { const q = new Mesh(wrap(g), m); q.castShadow = q.receiveShadow = true; o.add(q); };
  put(sdfMesh(jacket, [-0.42, -0.2, -0.32], [0.42, 0.68, 0.3], 0.0095, fold), mat('cloth', { color: '#ffc233', gain: 2.3, metres: 0.2, rough: 0.72, normal: 0.45 })); put(sdfMesh(jeans, [-0.3, -0.52, -0.62], [0.32, 0.14, 0.12], 0.013, (x, y, z) => Math.sin(z * 60 + noise3(x * 12, y * 12, z * 12) * 8) * 0.003), mat('cloth', { color: '#7f9cc4', metres: 0.3 }));
  put(sdfMesh(skin, [-0.25, 0.06, -0.33], [0.14, 0.82, 0.14], 0.0048), new MeshStandardMaterial({ vertexColors: true, roughness: 0.52 })); put(sdfMesh(knit, [-0.27, 0.56, -0.2], [0.08, 0.86, 0.18], 0.0052, (x, y, z) => Math.sin(Math.atan2(z, x + 0.11) * 46) * 0.0016), mat('cloth', { color: '#9fc0b4', metres: 0.12, normal: 1.6 }));
  return o;
}

/** Половина старого картонного билета: правый край целый, левый порван. */
function ticketTexture(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 576; const g = c.getContext('2d')!, S = 'Georgia, "Liberation Serif", "Times New Roman", serif';
  g.beginPath(); g.moveTo(1010, 14); g.lineTo(1010, 562); let x = 70; const edge: [number, number][] = []; for (let y = 562; y >= 14; y -= 6) { x = 74 + (fbm3(y * 0.012, 3, 1, 4) - 0.5) * 150 + (noise3(y * 0.21, 7, 2) - 0.5) * 16; edge.push([x, y]); g.lineTo(x, y); } g.closePath(); g.fillStyle = '#d6bf91'; g.fill();
  g.save(); g.clip(); for (let i = 0; i < 1500; i++) { const a = noise3(i, 1, 1) * 1024, b = noise3(i, 2, 1) * 576, q = noise3(i, 3, 1); g.fillStyle = q > 0.5 ? `rgba(90,60,25,${0.02 + 0.06 * q})` : 'rgba(255,240,205,.05)'; g.fillRect(a, b, 2 + q * 22, 1 + q * 2); }
  g.lineWidth = 16; g.strokeStyle = '#efe0be'; g.beginPath(); edge.forEach(([a, b], i) => (i ? g.lineTo(a + 5, b) : g.moveTo(a + 5, b))); g.stroke();
  g.strokeStyle = '#6e2a22'; g.lineWidth = 5; g.strokeRect(-20, 40, 1000, 494); g.lineWidth = 2; g.strokeRect(-20, 52, 988, 470); for (let y = 60; y < 520; y += 9) { g.strokeStyle = 'rgba(140,60,45,.13)'; g.beginPath(); for (let a = 0; a < 970; a += 8) g.lineTo(a, y + Math.sin(a * 0.05 + y) * 5); g.stroke(); }
  g.fillStyle = '#2c2019'; g.textAlign = 'right'; g.font = `600 40px ${S}`; g.fillText('КВИТОК  НА  ДВОХ', 940, 112); g.font = `30px ${S}`; g.fillText('до станції', 940, 178); g.font = `700 128px ${S}`; g.fillText('Світанок', 940, 296); g.lineWidth = 3; g.strokeStyle = '#2c2019'; g.beginPath(); g.moveTo(230, 330); g.lineTo(940, 330); g.stroke(); g.font = `30px ${S}`; g.fillText('вагон 2   місця 5, 6   в один бік', 940, 380); g.fillStyle = '#8c2a20'; g.font = `700 58px "Liberation Mono", Menlo, monospace`; g.fillText('№ 000333', 940, 474);
  g.globalAlpha = 0.5; g.strokeStyle = '#5a2430'; g.lineWidth = 6; g.translate(300, 430); g.rotate(-0.25); g.beginPath(); g.arc(0, 0, 74, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, 54, 0, 7); g.stroke(); g.font = `700 30px ${S}`; g.textAlign = 'center'; g.fillStyle = '#5a2430'; g.fillText('НІЧ', 0, 10); g.restore();
  g.save(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(886, 210, 0, 0, 7); g.fill(); g.restore();
  g.save(); g.globalCompositeOperation = 'source-atop'; const v = g.createLinearGradient(0, 0, 0, 576); v.addColorStop(0, 'rgba(60,35,10,.28)'); v.addColorStop(0.2, 'rgba(60,35,10,0)'); v.addColorStop(0.8, 'rgba(60,35,10,0)'); v.addColorStop(1, 'rgba(60,35,10,.35)'); g.fillStyle = v; g.fillRect(0, 0, 1024, 576); g.strokeStyle = 'rgba(70,45,20,.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(560, 0); g.lineTo(590, 576); g.stroke(); g.strokeStyle = 'rgba(255,245,215,.35)'; g.beginPath(); g.moveTo(564, 0); g.lineTo(594, 576); g.stroke(); g.restore();
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Правая рука держит билет снизу: большой палец сверху. Нуль — середина билета, билет в плоскости XY лицом к +Z. */
export function handWithTicket(): Group {
  const o = new Group(), w = 0.118, h = 0.0664, g = new PlaneGeometry(w, h, 24, 14), p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, 0.0035 * Math.cos(x * 26) + 0.002 * Math.sin(y * 40 + x * 20) - (x > 0.03 ? (x - 0.03) * 0.05 : 0)); } g.computeVertexNormals();
  const paper = new Mesh(g, new MeshStandardMaterial({ map: ticketTexture(), alphaTest: 0.5, side: DoubleSide, roughness: 0.88 })); o.add(paper);
  const P: Prim[] = [], s = C('#cfa088'), nail = C('#dcb9a6'), add = (d: Field, k = 0.007, c = s) => P.push({ d, c, k });
  // большой палец лежит на билете, остальные под ним
  add(cap([0.074, -0.052, 0.006], [0.056, -0.03, 0.0135], 0.0135, 0.0112), 0.01); add(cap([0.056, -0.03, 0.0135], [0.0385, -0.0125, 0.0108], 0.0108, 0.0088), 0.006); add(ell([0.0395, -0.0135, 0.0185], [0.0065, 0.0078, 0.0022]), 0.0015, nail);
  add(cap([0.105, -0.092, -0.006], [0.074, -0.052, 0.004], 0.021, 0.0145), 0.016); add(ell([0.085, -0.09, -0.02], [0.036, 0.044, 0.02]), 0.02);
  for (const [i, [x, y]] of ([[0.0, -0.012], [-0.006, -0.03], [0.0, -0.047], [0.016, -0.062]] as const).entries()) { const b: P3 = [0.066 + i * 0.004, -0.048 - i * 0.019, -0.026], m: P3 = [0.034 + x * 0.5, y - 0.006, -0.03]; add(cap(b, m, 0.0118, 0.0102), 0.008); add(cap(m, [x + 0.002, y + 0.002, -0.0125], 0.0098, 0.0078), 0.005); }
  add(cap([0.1, -0.11, -0.022], [0.14, -0.18, -0.03], 0.029, 0.03), 0.02);
  const crease = (x: number, y: number, z: number) => (noise3(x * 420, y * 420, z * 420) - 0.5) * 0.0004 + (noise3(x * 90, y * 90, z * 90) - 0.5) * 0.0012;
  const hand = new Mesh(wrap(sdfMesh(P, [-0.03, -0.22, -0.075], [0.185, 0.012, 0.034], 0.00235, crease)), new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
  const S: Prim[] = [{ d: cap([0.127, -0.158, -0.028], [0.143, -0.186, -0.03], 0.0385, 0.041), c: C('#4a4f5c'), k: 0.004 }, { d: cap([0.15, -0.2, -0.03], [0.32, -0.5, -0.06], 0.052, 0.072), c: W, k: 0.006 }];
  const sleeve = new Mesh(wrap(sdfMesh(S, [0.05, -0.56, -0.15], [0.42, -0.1, 0.07], 0.0058, (x, y, z) => (y > -0.192 ? Math.sin(Math.atan2(z + 0.03, x - 0.14) * 40) * 0.0011 : Math.sin(y * 90 + noise3(x * 18, y * 18, z * 18) * 7) * 0.0045))), mat('cloth', { color: '#5f86d0', metres: 0.25, rough: 0.85 }));
  o.add(hand, sleeve); return o;
}

/** Тот, кто снаружи: голова, плечи, стёртое лицо. Свет вписан в вершины: тёплый из окна, холодный сверху. */
export function stranger(): { root: Group; light(warm: number, cold: number): void } {
  const P: Prim[] = [], f = C('#b9b4aa'), dark = C('#26282b'), add = (d: Field, k = 0.02, c = f) => P.push({ d, c, k });
  add(ell([0, 0.03, 0], [0.076, 0.112, 0.094]), 0.02); add(ell([0, -0.055, 0.022], [0.05, 0.062, 0.058]), 0.035); add(cap([0, 0.02, 0.09], [0, -0.022, 0.098], 0.008, 0.0115), 0.03); for (const s of [-1, 1]) { add(ell([s * 0.044, -0.012, 0.058], [0.024, 0.016, 0.024]), 0.03); add(cap([s * 0.014, 0.037, 0.083], [s * 0.055, 0.034, 0.066], 0.009, 0.007), 0.02); add(ell([s * 0.079, 0.0, -0.01], [0.009, 0.03, 0.018]), 0.01); }
  add(cap([0, -0.09, -0.02], [0, -0.2, -0.04], 0.052, 0.058), 0.02); const hair = ell([0, 0.052, -0.016], [0.083, 0.106, 0.098]); add((x, y, z) => Math.max(hair(x, y, z), -(y - 0.062 + Math.max(0, -z + 0.02) * 0.9)), 0.004, dark);
  add(cap([-0.17, -0.3, -0.05], [0.17, -0.3, -0.05], 0.085, 0.085), 0.08, dark); add(ell([0, -0.5, -0.05], [0.23, 0.32, 0.14]), 0.08, dark); for (const s of [-1, 1]) add(cap([s * 0.2, -0.3, -0.05], [s * 0.235, -0.75, -0.04], 0.07, 0.06), 0.05, dark);
  add((x, y, z) => Math.max(Math.abs(Math.hypot(x / 1.0, (z + 0.03) / 1.05) - (0.086 - (y + 0.17) * 0.12)) - 0.009, Math.abs(y + 0.165) - 0.065 - Math.max(0, -z) * 0.25), 0.012, dark);
  const base = sdfMesh(P, [-0.34, -0.8, -0.24], [0.34, 0.2, 0.16], 0.0085, (x, y, z) => { let d = 0; for (const s of [-1, 1]) d += 0.0135 * Math.exp(-(((x - s * 0.031) / 0.0165) ** 2 + ((y - 0.012) / 0.0125) ** 2)) * (z > 0.02 ? 1 : 0); d += 0.0035 * Math.exp(-((x / 0.026) ** 2 + ((y + 0.058) / 0.0045) ** 2)) * (z > 0.02 ? 1 : 0); return d; });
  const g = base, n = g.attributes.normal!, p = g.attributes.position!, c = g.attributes.color as BufferAttribute, own = Float32Array.from(c.array), root = new Group(), v = new Vector3(), m = new Mesh(g, new MeshBasicMaterial({ vertexColors: true })); root.add(m);
  const key = new Vector3(0.35, 0.12, 0.93).normalize();
  return { root, light(warm, cold) { for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(n, i); const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let hole = 0; for (const s of [-1, 1]) hole += Math.exp(-(((x - s * 0.031) / 0.02) ** 2 + ((y - 0.014) / 0.017) ** 2)) * (z > 0.02 ? 1 : 0); const smear = 0.82 + 0.36 * fbm3(x * 34, y * 9, z * 20), a = Math.max(0, v.dot(key)) ** 1.3 * (1 - 0.86 * Math.min(1, hole)) * smear * (y < -0.12 ? Math.max(0.12, 1 + (y + 0.12) * 5) : 1), b = Math.max(0, v.y * 0.6 + 0.35 + v.x * 0.25); c.setXYZ(i, own[i * 3]! * (warm * a + cold * b * 0.7), own[i * 3 + 1]! * (warm * a * 0.78 + cold * b * 0.9), own[i * 3 + 2]! * (warm * a * 0.55 + cold * b * 1.1)); } c.needsUpdate = true; } };
}
