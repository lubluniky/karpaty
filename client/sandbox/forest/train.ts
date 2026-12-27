/** Поезд издалека: два вагона и паровоз по размерам docs/client.md. Уступит место готовой модели. Начало — рельсы, вперёд +Z. */
import { CanvasTexture, Color, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { Geo, rng, V } from '../k1/geo.ts';
import { scan } from './mats.ts';

/** Окна вагона по z, центр по высоте. */
export const WINDOWS = [-3.5, -2.1, -0.7, 0.7, 2.1, 3.5], WIN_Y = 2.3, SIDE = 1.2;
/** Шесть разных окон одной картинкой: лампа под потолком, спинки скамей, занавески, запотевшее стекло. */
function panes(): CanvasTexture {
  const W = 256, H = 240, c = document.createElement('canvas'); c.width = W * 6; c.height = H; const g = c.getContext('2d')!, r = rng(5);
  for (let i = 0; i < 6; i++) {
    g.save(); g.beginPath(); g.rect(i * W, 0, W, H); g.clip(); g.translate(i * W, 0);
    const wall = g.createLinearGradient(0, 0, 0, H); wall.addColorStop(0, '#c88a45'); wall.addColorStop(0.3, '#b87433'); wall.addColorStop(0.75, '#74401a'); wall.addColorStop(1, '#3a1e0d'); g.fillStyle = wall; g.fillRect(0, 0, W, H);
    // дальняя стена в рейку и чёрное окно напротив
    g.strokeStyle = 'rgba(50,22,6,.35)'; g.lineWidth = 2; for (let x = 8 + r() * 10; x < W; x += 17) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    const ox = 60 + r() * 60; g.fillStyle = '#1a120d'; g.fillRect(ox, 46, 104, 92); g.strokeStyle = '#5a3114'; g.lineWidth = 7; g.strokeRect(ox, 46, 104, 92);
    if (i % 2 === 0) { const lx = 128 + (r() - 0.5) * 60, l = g.createRadialGradient(lx, 24, 2, lx, 24, 150); l.addColorStop(0, 'rgba(255,240,200,1)'); l.addColorStop(0.07, 'rgba(255,214,140,.95)'); l.addColorStop(0.3, 'rgba(255,170,80,.4)'); l.addColorStop(1, 'rgba(255,150,60,0)'); g.fillStyle = l; g.fillRect(0, 0, W, H); }
    g.fillStyle = '#2a1209'; for (const x of [20 + r() * 20, 170 + r() * 20]) { g.beginPath(); g.roundRect(x, 150, 62, 110, 12); g.fill(); }
    const cloth = (x: number, w: number) => { for (let k = 0; k < w; k += 7) { const t = 0.55 + 0.45 * Math.sin(k * 0.55 + i); g.fillStyle = `rgb(${96 * t + 24},${34 * t + 10},${20 * t + 6})`; g.fillRect(x + k, 0, 8, H); } };
    if (i !== 3) { cloth(0, 26 + r() * 22); cloth(W - 30 - r() * 20, 60); } else cloth(0, 150);
    // испарина по краям и снизу
    for (const [x0, y0, x1, y1] of [[0, H, 0, H - 80], [0, 0, 50, 0], [W, 0, W - 50, 0]] as const) { const f = g.createLinearGradient(x0, y0, x1, y1); f.addColorStop(0, 'rgba(226,160,96,.55)'); f.addColorStop(1, 'rgba(226,160,96,0)'); g.fillStyle = f; g.fillRect(0, 0, W, H); }
    for (let k = 0; k < 14; k++) { const x = r() * W, y = r() * H * 0.6; g.strokeStyle = 'rgba(70,34,12,.3)'; g.lineWidth = 1 + r() * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 5, y + 30 + r() * 90); g.stroke(); }
    g.restore();
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

/** side — с какого борта смотрим: второго не видно, досок на нём нет. */
export async function createTrain(side: 1 | -1): Promise<{ root: Group; cars: Group[]; glass: MeshStandardMaterial }> {
  const [wood, iron, roof] = await Promise.all([scan('weathered_planks', { scale: 1, color: '#5a6660', rough: 0.62, normal: 1.3, env: 0.9 }), scan('rusty_metal_04', { scale: 0.8, color: '#6a6a68', rough: 0.75, metal: 0.5, env: 0.9 }), scan('rusty_metal_05', { scale: 0.7, color: '#4c5054', rough: 0.55, metal: 0.3, env: 1 })]);
  const glass = new MeshStandardMaterial({ color: '#000', roughness: 0.15, emissive: new Color('#fff'), emissiveMap: panes(), emissiveIntensity: 2.2 }), root = new Group(), cars: Group[] = [];
  const car = (seed: number): Group => {
    const g = new Group(), W = new Geo(), I = new Geo(), R = new Geo(), r = rng(seed), y0 = 1.0, y1 = 3.22, wy0 = WIN_Y - 0.4, wy1 = WIN_Y + 0.4;
    for (const s of [side]) {
      const plank = (z0: number, z1: number, a: number, b: number) => { W.tint = 0.72 + r() * 0.45; W.box(Math.min(s * 1.14, s * SIDE), Math.max(s * 1.14, s * SIDE), a, b, z0 + 0.004, z1 - 0.004, 0.006); };
      // вагонка: вертикальные доски, под окнами и над ними
      for (let z = -4.3; z < 4.29; z += 0.1075) { const m = z + 0.054, hole = WINDOWS.some((w) => Math.abs(m - w) < 0.43); if (hole) { plank(z, z + 0.1075, y0, wy0); plank(z, z + 0.1075, wy1, y1); } else plank(z, z + 0.1075, y0, y1); }
      W.tint = 0.6; for (const w of WINDOWS) { const a = s * 1.19, b = s * 1.235, x0 = Math.min(a, b), x1 = Math.max(a, b); W.box(x0, x1, wy0 - 0.06, wy0, w - 0.49, w + 0.49, 0.008); W.box(x0, x1, wy1, wy1 + 0.05, w - 0.49, w + 0.49, 0.008); W.box(x0, x1, wy0, wy1, w - 0.48, w - 0.425, 0.008); W.box(x0, x1, wy0, wy1, w + 0.425, w + 0.48, 0.008); W.box(s * 1.17 - 0.012, s * 1.17 + 0.012, WIN_Y + 0.13, WIN_Y + 0.165, w - 0.43, w + 0.43, 0.005); }
      W.box(Math.min(s * 1.2, s * 1.225), Math.max(s * 1.2, s * 1.225), wy0 - 0.17, wy0 - 0.09, -4.32, 4.32, 0.008); I.box(s * 1.02 - 0.05, s * 1.02 + 0.05, 0.78, 1.0, -5.1, 5.1, 0.01);
      for (const e of [-1, 1]) { I.tube([V(s * 1.08, 1.0, e * 5.05), V(s * 1.08, 1.95, e * 5.05), V(s * 1.08, 3.3, e * 5.0)], 0.02, 6); I.tube([V(s * 1.08, 1.95, e * 5.05), V(s * 1.08, 1.95, e * 4.32)], 0.017, 6); for (let k = 0; k < 4; k++) I.tube([V(s * 1.08, 1.0, e * (4.45 + k * 0.15)), V(s * 1.08, 1.95, e * (4.45 + k * 0.15))], 0.009, 5); for (const y of [0.35, 0.68]) I.box(Math.min(s * 0.95, s * 1.25), Math.max(s * 0.95, s * 1.25), y, y + 0.035, e * 4.72 - 0.24, e * 4.72 + 0.24, 0.006); }
    }
    for (const e of [-1, 1]) { W.tint = 0.7; W.box(-1.2, -0.36, y0, y1, e * 4.27 - 0.03, e * 4.27 + 0.03, 0.01); W.box(0.36, 1.2, y0, y1, e * 4.27 - 0.03, e * 4.27 + 0.03, 0.01); W.box(-0.36, 0.36, 3.0, y1, e * 4.27 - 0.03, e * 4.27 + 0.03, 0.01); W.tint = 0.5; W.box(-0.36, 0.36, y0, 3.0, e * 4.25 - 0.02, e * 4.25 + 0.02, 0.01); W.box(-1.1, 1.1, 0.94, 1.02, e * 4.75 - 0.42, e * 4.75 + 0.42, 0.01); I.box(-0.3, 0.3, 0.62, 0.86, e * 5.15 - 0.08, e * 5.15 + 0.1, 0.02); }
    // крыша дугой с навесом, на ней вентиляторы
    { const n = 14, s0 = R.count; for (const z of [-5.2, 5.2]) for (let i = 0; i <= n; i++) { const a = (i / n - 0.5) * 1.72, x = Math.sin(a) * 1.78, y = 2.0 + Math.cos(a) * 1.72; R.v(x, y, z, Math.sin(a), Math.cos(a), 0, i / n * 2.6, z, 1); } for (let i = 0; i < n; i++) R.quad(s0 + i, s0 + n + 1 + i, s0 + n + 2 + i, s0 + i + 1); for (const e of [-1, 1]) { const c = R.count; R.v(0, 3.1, e * 5.2, 0, 0, e, 0, 0, 0.5); for (let i = 0; i <= n; i++) { const a = (i / n - 0.5) * 1.72; R.v(Math.sin(a) * 1.78, 2.0 + Math.cos(a) * 1.72, e * 5.2, 0, 0, e, i / n * 2, 0, 0.6); } for (let i = 1; i <= n; i++) if (e > 0) R.i.push(c, c + i + 1, c + i); else R.i.push(c, c + i, c + i + 1); } R.tint = 0.9; for (const z of [-2.8, 0, 2.8]) R.box(-0.11, 0.11, 3.66, 3.92, z - 0.11, z + 0.11, 0.03); }
    for (const e of [-1, 1]) { for (const z of [e * 3.3 - 0.55, e * 3.3 + 0.55]) { for (const s of [-1, 1]) { const c = I.count; I.at(null); I.lathe([[0.02, -0.04], [0.09, -0.05], [0.09, -0.02], [0.23, -0.015], [0.26, -0.05], [0.3, -0.05], [0.3, 0.02], [0.33, 0.05], [0.02, 0.05]], 20); for (let k = c; k < I.count; k++) { const [x, y, q] = [I.p[k * 3]!, I.p[k * 3 + 1]!, I.p[k * 3 + 2]!], [a, b, d] = [I.n[k * 3]!, I.n[k * 3 + 1]!, I.n[k * 3 + 2]!]; I.p[k * 3] = s * (0.42 - y); I.p[k * 3 + 1] = 0.33 + x; I.p[k * 3 + 2] = z + q * s; I.n[k * 3] = -s * b; I.n[k * 3 + 1] = a; I.n[k * 3 + 2] = d * s; } } } for (const s of [-1, 1]) { I.box(s * 0.56 - 0.04, s * 0.56 + 0.04, 0.26, 0.5, e * 3.3 - 0.85, e * 3.3 + 0.85, 0.02); I.box(s * 0.56 - 0.07, s * 0.56 + 0.07, 0.42, 0.78, e * 3.3 - 0.16, e * 3.3 + 0.16, 0.02); } }
    W.shade((_x, y, z) => (0.62 + 0.38 * Math.min(1, Math.max(0, (y - 1) / 0.9))) * (Math.abs(z) > 4.4 ? 0.8 : 1));
    for (const [q, m] of [[W, wood], [I, iron], [R, roof]] as const) { const e = new Mesh(q.build(), m); e.castShadow = e.receiveShadow = true; g.add(e); }
    const P = new Geo(); for (const s of [side]) WINDOWS.forEach((w, i) => { const k = (i * 5 + seed * 2 + (s > 0 ? 3 : 0)) % 6, x = s * 1.165, a = P.v(x, wy0, w - 0.43, s, 0, 0, (k + 0.01) / 6, 0), b = P.v(x, wy0, w + 0.43, s, 0, 0, (k + 0.99) / 6, 0), c = P.v(x, wy1, w + 0.43, s, 0, 0, (k + 0.99) / 6, 1), d = P.v(x, wy1, w - 0.43, s, 0, 0, (k + 0.01) / 6, 1); if (s > 0) P.quad(b, a, d, c); else P.quad(a, b, c, d); });
    g.add(new Mesh(P.build(), glass)); cars.push(g); return g;
  };
  // паровоз стоит в голове: котёл, труба, будка
  const loco = new Group(), B = new Geo(); { const s = B.count; B.lathe([[0.01, -1], [0.575, -1], [0.575, -1], [0.575, 2.9], [0.575, 2.9], [0.5, 2.98], [0.01, 3.02]], 28); for (let k = s; k < B.count; k++) { const y = B.p[k * 3 + 1]!, z = B.p[k * 3 + 2]!, ny = B.n[k * 3 + 1]!, nz = B.n[k * 3 + 2]!; B.p[k * 3 + 1] = 1.95 - z; B.p[k * 3 + 2] = y; B.n[k * 3 + 1] = -nz; B.n[k * 3 + 2] = ny; } }
  const up = (pr: [number, number][], y: number, z: number) => { const s = B.count; B.lathe(pr, 20); for (let k = s; k < B.count; k++) { B.p[k * 3 + 1]! += y; B.p[k * 3 + 2]! += z; } }; up([[0.16, 0], [0.14, 0.7], [0.14, 0.7], [0.24, 0.78], [0.24, 1.0], [0.2, 1.02], [0.17, 1.0]], 2.45, 2.4); up([[0.26, 0], [0.26, 0.3], [0.18, 0.44], [0.01, 0.48]], 2.45, 1.0);
  B.box(-1.1, 1.1, 0.7, 1.0, -3.6, 3.7, 0.02); for (const s of [-1, 1]) { B.box(s * 0.92 - 0.24, s * 0.92 + 0.24, 1.0, 1.95, -0.9, 1.9, 0.03); B.box(s * 1.14 - 0.02, s * 1.14 + 0.02, 1.0, 2.05, -3.3, -1.0, 0.01); B.box(s * 1.14 - 0.02, s * 1.14 + 0.02, 2.75, 3.25, -3.3, -1.0, 0.01); B.box(s * 1.14 - 0.02, s * 1.14 + 0.02, 2.0, 2.8, -1.25, -1.0, 0.01); B.box(s * 1.14 - 0.02, s * 1.14 + 0.02, 2.0, 2.8, -3.3, -3.0, 0.01); } B.box(-1.25, 1.25, 3.25, 3.33, -3.5, -0.8, 0.03); B.box(-1.1, 1.1, 1.0, 3.25, -1.02, -0.98, 0.01); B.box(-0.2, 0.2, 2.55, 2.95, 3.35, 3.62, 0.05);
  { const m = new Mesh(B.build(), iron); m.castShadow = true; loco.add(m); const w = new Mesh(new PlaneGeometry(1.7, 0.7), new MeshStandardMaterial({ color: '#000', emissive: '#ff7a2a', emissiveIntensity: 0.5 })); w.position.set(0, 2.4, -1.04); w.rotation.y = Math.PI; loco.add(w); }
  const a = car(1), b = car(2); a.position.z = -9.45; b.position.z = -20.3; root.add(loco, a, b); return { root, cars, glass };
}
