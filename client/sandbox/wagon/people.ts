/** Заглушки людей: напарник, рука с билетом, тот, кто снаружи. Уйдут, когда ляжут partner-sit.glb, hands.glb и готовый безбилетник. */
import { BufferAttribute, CanvasTexture, Color, DoubleSide, Euler, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type BufferGeometry } from 'three';
import { fbm3, noise3 } from './geo.ts';
import { mat } from './mats.ts';
import { box, cap, ell, sdfMesh, type Field, type P3, type Prim } from './sdf.ts';

const C = (s: string) => new Color(s), W = C('#ffffff');
/** Развёртки у полей нет: кладём ткань по высоте и окружности. */
function wrap(g: BufferGeometry): BufferGeometry { const p = g.attributes.position!, u = g.attributes.uv as BufferAttribute; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) + p.getZ(i) * 0.8, p.getY(i) + p.getZ(i) * 0.35); return g; }
const turned = (d: Field, m: Matrix4): Field => { const e = m.clone().invert().elements; return (x, y, z) => d(e[0]! * x + e[4]! * y + e[8]! * z + e[12]!, e[1]! * x + e[5]! * y + e[9]! * z + e[13]!, e[2]! * x + e[6]! * y + e[10]! * z + e[14]!); };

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
  const hand = new Mesh(wrap(sdfMesh(P, [-0.03, -0.22, -0.075], [0.185, 0.012, 0.034], 0.00235, crease)), new MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }));
  const S: Prim[] = [{ d: cap([0.127, -0.158, -0.028], [0.143, -0.186, -0.03], 0.0385, 0.041), c: C('#4a4f5c'), k: 0.004 }, { d: cap([0.15, -0.2, -0.03], [0.32, -0.5, -0.06], 0.052, 0.072), c: W, k: 0.006 }];
  const sleeve = new Mesh(wrap(sdfMesh(S, [0.05, -0.56, -0.15], [0.42, -0.1, 0.07], 0.0058, (x, y, z) => (y > -0.192 ? Math.sin(Math.atan2(z + 0.03, x - 0.14) * 40) * 0.0011 : Math.sin(y * 90 + noise3(x * 18, y * 18, z * 18) * 7) * 0.0045))), mat('cloth', { color: '#5f86d0', metres: 0.25, rough: 0.85 }));
  o.add(hand, sleeve); return o;
}
