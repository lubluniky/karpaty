/** Атлас частиц, нарисован кодом: 4×4 клетки по 128. rgb — светотень самой частицы, a — форма. */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';

export const CELL = {
  glow: 0, streak: 1, smokeA: 2, smokeB: 3, chip: 4, stone: 5, snow: 6, crystal: 7,
  leaf: 8, bark: 9, soot: 10, drop: 11, ice: 12, moss: 13, wispA: 14, wispB: 15,
} as const;

const S = 128;
let tex: CanvasTexture | undefined;

export function atlas(): CanvasTexture {
  if (tex) return tex;
  const cv = document.createElement('canvas'); cv.width = cv.height = S * 4;
  const g = cv.getContext('2d')!;
  let s = 7; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const cell = (i: number, f: () => void) => { g.save(); g.beginPath(); g.rect((i % 4) * S, (i >> 2) * S, S, S); g.clip(); g.translate((i % 4) * S + S / 2, (i >> 2) * S + S / 2); f(); g.restore(); };
  const radial = (r: number, stops: [number, number][], c = '255,255,255') => { const q = g.createRadialGradient(0, 0, 0, 0, 0, r); for (const [o, a] of stops) q.addColorStop(o, `rgba(${c},${a})`); g.fillStyle = q; g.fillRect(-S / 2, -S / 2, S, S); };
  const poly = (pts: number[][], fill: string) => { g.fillStyle = fill; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x!, y!) : g.moveTo(x!, y!))); g.closePath(); g.fill(); };
  const grey = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;

  cell(CELL.glow, () => radial(60, [[0, 1], [0.12, 0.85], [0.3, 0.36], [0.6, 0.08], [1, 0]]));
  cell(CELL.streak, () => { g.scale(0.34, 1); radial(60, [[0, 1], [0.25, 0.9], [0.55, 0.35], [1, 0]]); });
  // дым: клубы из мягких пятен, свет сверху; прозрачность неровная, чтобы его можно было разъедать
  for (const [i, n] of [[CELL.smokeA, 46], [CELL.smokeB, 60]] as const) cell(i, () => {
    for (let k = 0; k < n; k++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 34, r = 9 + rnd() * 17, x = Math.cos(a) * d, y = Math.sin(a) * d * 0.92;
      const v = Math.round(150 - y * 1.7 + rnd() * 40), q = g.createRadialGradient(x, y - r * 0.25, 0, x, y, r);
      q.addColorStop(0, `rgba(${v},${v},${v},0.34)`); q.addColorStop(0.55, `rgba(${v - 22},${v - 22},${v - 22},0.17)`); q.addColorStop(1, `rgba(${v - 40},${v - 40},${v - 40},0)`);
      g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  });
  cell(CELL.chip, () => {
    poly([[-9, -50], [5, -54], [13, -18], [10, 22], [2, 54], [-7, 40], [-14, 2]], grey(170));
    poly([[-9, -50], [-1, -46], [0, 48], [-7, 40], [-14, 2]], grey(235));
    g.strokeStyle = grey(95, 0.8); g.lineWidth = 2; for (const x of [-5, 1, 6]) { g.beginPath(); g.moveTo(x, -40); g.lineTo(x + 1, 34); g.stroke(); }
  });
  cell(CELL.stone, () => {
    poly([[-34, -10], [-14, -36], [20, -32], [38, -4], [26, 28], [-8, 36], [-36, 18]], grey(120));
    poly([[-34, -10], [-14, -36], [20, -32], [6, -8], [-16, 0]], grey(225)); poly([[20, -32], [38, -4], [26, 28], [6, -8]], grey(165));
  });
  cell(CELL.snow, () => { for (let k = 0; k < 26; k++) { const a = rnd() * 6.283, d = rnd() * 20, r = 8 + rnd() * 15; g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d); const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, grey(255, 0.4)); q.addColorStop(1, grey(235, 0)); g.fillStyle = q; g.fillRect(-r, -r, r * 2, r * 2); g.restore(); } });
  cell(CELL.crystal, () => {
    radial(56, [[0, 0.5], [0.4, 0.12], [1, 0]]); g.strokeStyle = '#fff'; g.lineCap = 'round';
    for (let k = 0; k < 6; k++) { g.rotate(Math.PI / 3); g.lineWidth = 6; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -50); g.stroke(); g.lineWidth = 4; for (const d of [22, 36]) { g.beginPath(); g.moveTo(-12, -d - 9); g.lineTo(0, -d); g.lineTo(12, -d - 9); g.stroke(); } }
  });
  cell(CELL.leaf, () => {
    const half = (sx: number, v: number) => { g.fillStyle = grey(v); g.beginPath(); g.moveTo(0, -54); g.bezierCurveTo(sx * 18, -42, sx * 44, -8, sx * 34, 14); g.bezierCurveTo(sx * 28, 30, sx * 12, 32, 0, 34); g.closePath(); g.fill(); };
    half(-1, 235); half(1, 165); g.strokeStyle = grey(110); g.lineWidth = 3; g.beginPath(); g.moveTo(0, -46); g.lineTo(0, 56); g.stroke();
    g.lineWidth = 1.6; for (let k = -26; k < 26; k += 11) for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(0, k + 6); g.lineTo(sx * (26 - Math.abs(k) * 0.3), k - 8); g.stroke(); }
  });
  cell(CELL.bark, () => {
    g.beginPath(); g.moveTo(-46, -20); g.bezierCurveTo(-20, -40, 24, -36, 48, -16); g.lineTo(44, 20); g.bezierCurveTo(18, 6, -18, 4, -42, 24); g.closePath();
    const q = g.createLinearGradient(0, -34, 0, 24); q.addColorStop(0, grey(255)); q.addColorStop(0.7, grey(215)); q.addColorStop(1, grey(120)); g.fillStyle = q; g.fill();
    g.fillStyle = grey(45); for (const [x, y, w] of [[-30, -10, 18], [2, -22, 22], [14, -2, 16], [-12, 2, 10], [28, 4, 10]] as const) g.fillRect(x, y, w, 3.4);
  });
  cell(CELL.soot, () => { const p: number[][] = []; for (let k = 0; k < 15; k++) { const a = (k / 15) * 6.283, r = 32 + Math.sin(a * 2 + 0.7) * 11 + rnd() * 10; p.push([Math.cos(a) * r, Math.sin(a) * r]); } poly(p, grey(200)); radial(20, [[0, 0.5], [1, 0]], '60,60,60'); });
  cell(CELL.drop, () => { g.fillStyle = grey(190, 0.8); g.beginPath(); g.moveTo(0, -52); g.bezierCurveTo(12, -20, 26, 4, 26, 22); g.arc(0, 22, 26, 0, Math.PI); g.bezierCurveTo(-26, 4, -12, -20, 0, -52); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-9, 18, 6, 12, 0.3, 0, 7); g.fill(); });
  cell(CELL.ice, () => { poly([[-4, -56], [16, -16], [12, 40], [-6, 54], [-20, 10]], grey(170, 0.75)); poly([[-4, -56], [2, -8], [-6, 54], [-20, 10]], grey(255, 0.9)); });
  cell(CELL.moss, () => { g.lineCap = 'round'; for (let k = 0; k < 70; k++) { const a = rnd() * 6.283, r = 12 + rnd() * 36, v = Math.round(120 + rnd() * 120); g.strokeStyle = grey(v); g.lineWidth = 2 + rnd() * 4; g.beginPath(); g.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2); g.quadraticCurveTo(Math.cos(a + 0.4) * r * 0.7, Math.sin(a + 0.4) * r * 0.7, Math.cos(a) * r, Math.sin(a) * r); g.stroke(); } });
  // дымка: тонкие рваные пряди, каждая вьётся по-своему и тает к концам
  for (const i of [CELL.wispA, CELL.wispB]) cell(i, () => {
    for (let k = 0; k < 7; k++) {
      const x0 = (rnd() - 0.5) * 34, lean = (rnd() - 0.5) * 26, bend = 7 + rnd() * 13, ph = rnd() * 6.283, from = -52 + rnd() * 34, to = 52 - rnd() * 30, wide = 3.5 + rnd() * 5;
      for (let y = from; y < to; y += 1.6) {
        const u = (y - from) / (to - from), end = Math.sin(u * Math.PI), hole = 0.55 + 0.45 * Math.sin(u * 17 + ph * 3), x = x0 + lean * u + Math.sin(u * 5.2 + ph) * bend * u, r = wide * (0.5 + end) * (0.7 + rnd() * 0.6), a = 0.085 * end * hole, q = g.createRadialGradient(x, y, 0, x, y, r);
        q.addColorStop(0, grey(225, a)); q.addColorStop(1, grey(190, 0)); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      }
    }
  });

  tex = new CanvasTexture(cv);
  tex.minFilter = LinearMipmapLinearFilter; tex.magFilter = LinearFilter; tex.generateMipmaps = true; tex.flipY = false; tex.premultiplyAlpha = false;
  return tex;
}
