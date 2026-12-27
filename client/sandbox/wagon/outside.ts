/** Ночь за окном до forge-2-flora: ели тремя рядами, нарисованы один раз на холсте, глубину даёт туман движка. Один вызов. */
import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { rng } from './geo.ts';
function firs(): CanvasTexture {
  const c = document.createElement('canvas'), W = 1024, H = 1024, r = rng(5); c.width = W; c.height = H; const g = c.getContext('2d')!; g.lineCap = 'round';
  for (let k = 0; k < 2; k++) { // справа живая ель, слева голый ствол с сучьями
    const cx = 256 + k * 512, dead = k === 0; g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.beginPath(); g.moveTo(cx - 17, H); g.lineTo(cx - 4, 0); g.lineTo(cx + 4, 0); g.lineTo(cx + 17, H); g.fill();
    for (let i = 0; i < (dead ? 46 : 90); i++) { const y = 20 + (i / (dead ? 46 : 90)) * (dead ? 900 : 760), s = i % 2 ? 1 : -1, l = dead ? 20 + r() ** 2 * 150 : 26 + (y / 780) * 190 * (0.6 + r() * 0.5), d = dead ? 0.25 + r() * 0.4 : 0.3 + r() * 0.25; g.lineWidth = dead ? 1.5 + r() * 2 : 2.5; g.beginPath(); g.moveTo(cx, y); g.quadraticCurveTo(cx + s * l * 0.6, y + l * d * 0.5, cx + s * l, y + l * d); g.stroke(); if (dead) continue; for (let q = 0.12; q < 1; q += 0.028) { const x = cx + s * l * q, b = y + l * d * q * (0.6 + 0.4 * q), hang = (10 + r() * 26) * (1.1 - q * 0.6); g.lineWidth = 1.2 + r() * 1.4; g.beginPath(); g.moveTo(x, b); g.lineTo(x + (r() - 0.5) * 9 + s * 5, b + hang); g.stroke(); } }
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}
export function outside(): Group {
  const o = new Group(), r = rng(21), pos: number[] = [], uv: number[] = [], col: number[] = [], ix: number[] = [];
  const put = (x: number, z: number, h: number, dead: boolean) => { const w = h * 0.5, i = pos.length / 3, a = Math.atan2(-0.5 - x, 1.5 - z), cx = Math.cos(a), sz = -Math.sin(a), u0 = dead ? 0 : 0.5, t = 0.5 + r() * 0.5; for (const [s, y, u, v] of [[-1, -1.2, 0, 0], [1, -1.2, 1, 0], [1, h - 1.2, 1, 1], [-1, h - 1.2, 0, 1]] as const) { pos.push(x + s * w * 0.5 * cx, y, z + s * w * 0.5 * sz); uv.push(u0 + u * 0.5, v); const k = t * (0.0042 + 0.004 * v); col.push(k, k * 1.15, k * 1.2); } ix.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  for (const [d, n, dead] of [[22, 26, 0.2], [13, 16, 0.35], [7.5, 9, 0.55], [4.4, 5, 0.9]] as const) for (let i = 0; i < n; i++) { const a = -0.35 + ((i + r() * 0.8) / n) * 2.5; put(-1.2 - Math.sin(a + 0.2) * d * (0.85 + r() * 0.3), 1.5 + Math.cos(a + 0.2) * d * 1.05, 13 + r() * 9, r() < dead); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); g.setIndex(ix);
  o.add(new Mesh(g, new MeshBasicMaterial({ map: firs(), alphaTest: 0.35, vertexColors: true, side: DoubleSide })));
  const e = new Mesh(new PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#0a0c0b' })); e.position.set(-41.4, -0.35, 0); o.add(e);
  return o;
}
