/** Тоннели, залы, боковые ходы, порталы и виадуки по полям closed и spans. Всё собирается один раз при загрузке, на ходу работает только отсечение по кадру. */
import type { Mesh } from 'three';
import { heightAt, railAt, type RailPose, type WorldData } from '../data.ts';
import { clamp, fbm, mix, smooth } from '../flora/rand.ts';
import { DECK, FLOOR, galleries, halfAt, holesOf, PARAPET, topAt, type Closed, type Gallery, type Hole, type Shape, type Span } from './shape.ts';
import { Skin, type Dot, type K } from './skin.ts';
import { stoneMaterial } from './stone.ts';

const BASE = -1.25, CHUNK = 48, FACE = 0.4, P1 = 4096;
const noise = (x: number, y: number, seed: number) => fbm(x, y, P1, P1, 3, seed);
const ROCK: K = [0, 0, 0, 0], CUT: K = [1, 0, 0, 0];

export function buildStone(d: WorldData, b: Shape): Mesh[] {
  const pose: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, m = stoneMaterial(), out: Mesh[] = [];
  const at = (s: number, e: number, y: number) => { railAt(d.rail, s, pose); return { x: pose.x + Math.cos(pose.yaw) * e, y: pose.y + y, z: pose.z - Math.sin(pose.yaw) * e }; };
  const dot = (s: number, e: number, y: number, u: number, v: number, k: K): Dot => ({ ...at(s, e, y), u, v, k });
  const skin = (s: number, name: string, f: (q: Skin) => void) => { const p = at(s, 0, 0), q = new Skin(p.x, p.y, p.z); f(q); const o = q.mesh(m, name); if (o) out.push(o); };
  for (const c of b.closed ?? []) tunnel(c);
  for (const v of b.spans ?? []) viaduct(v);
  return out;

  /** Половины сечения: точки [d, y] от левой подошвы через свод к правой. */
  function arch(L: number, R: number, W: number, top: number, rows: number[], extra: number[] = []): [number, number][] {
    const p: [number, number][] = [], ys = [...new Set([BASE, -0.4, ...rows.filter((y) => y < W - 0.05), W])].sort((x, y) => x - y), mid = (R - L) / 2, hw = (R + L) / 2, N = Math.max(10, Math.round(hw * 3));
    for (const y of ys) p.push([-L, y]);
    const an = [...Array.from({ length: N - 1 }, (_, i) => Math.PI * (1 - (i + 1) / N)), ...extra].sort((x, y) => y - x); for (const t of an) p.push([mid + Math.cos(t) * hw, W + Math.sin(t) * (top - W)]);
    for (const y of ys.reverse()) p.push([R, y]); return p;
  }
  /** Точка сечения → край прямоугольника x0…x1 до y1: так кладка лба обходит свод. */
  function toRect(p: [number, number], mid: number, W: number, x0: number, x1: number, y1: number): [number, number] {
    if (p[1] <= W + 1e-6) return [p[0] < mid ? x0 : x1, p[1]];
    const dx = p[0] - mid, dy = p[1] - W, t = Math.min(dx > 1e-6 ? (x1 - mid) / dx : dx < -1e-6 ? (x0 - mid) / dx : 1e9, dy > 1e-6 ? (y1 - W) / dy : 1e9); return [mid + dx * t, W + dy * t];
  }
  /** Стена с дырой: от кромки inner до кромки outer. put раскладывает (поперёк, вверх, вдоль нормали) в мир. */
  function plate(q: Skin, inner: [number, number][], outer: [number, number][], put: (a: number, y: number) => Dot, face: { x: number; y: number; z: number }, rows = 3): void {
    q.grid(inner.length, rows, (i, j) => { const t = j / (rows - 1), a = inner[i]!, o = outer[i]!; return put(mix(a[0], o[0], t), mix(a[1], o[1], t)); }, face);
  }

  function tunnel(c: Closed): void {
    const holes = holesOf(c), halls = c.halls ?? [], cuts = [c.from, c.to, ...halls.flatMap((h) => [h.from, h.to])].sort((x, y) => x - y).filter((v, i, a) => !i || v > a[i - 1]! + 0.01), seed = Math.round(c.from) % 97;
    for (let g = 0; g < cuts.length - 1; g++) {
      const a = cuts[g]!, e = cuts[g + 1]!, mid = (a + e) / 2, L = halfAt(c, mid, -1), R = halfAt(c, mid, 1), top = topAt(c, mid), W = top > c.top ? Math.min(c.wall + 0.5, top - 1) : c.wall, own = holes.filter((h) => h.from >= a - 0.01 && h.to <= e + 0.01);
      const prof = arch(L, R, W, top, [0.6, ...own.map((h) => FLOOR + Math.min(h.tall, W - FLOOR - 0.06))]), len = [0]; for (let j = 1; j < prof.length; j++) len.push(len[j - 1]! + Math.hypot(prof[j]![0] - prof[j - 1]![0], prof[j]![1] - prof[j - 1]![1]));
      const m0 = (R - L) / 2, stops = [a, e, ...own.flatMap((h) => [h.from, h.to])].sort((x, y) => x - y), cols: number[] = []; for (let i = 0; i < stops.length - 1; i++) { const n = Math.max(1, Math.round((stops[i + 1]! - stops[i]!) / 0.72)); for (let k = 0; k < n; k++) cols.push(mix(stops[i]!, stops[i + 1]!, k / n)); } cols.push(e);
      /** Где кладка, а не скала: у порталов, у торцов зала, вокруг ниш. */
      const cut = (s: number, x: number, y: number) => {
        let k = Math.max(1 - smooth(7, 9, s - c.from), 1 - smooth(7, 9, c.to - s)); for (const h of halls) k = Math.max(k, 1 - smooth(1, 1.8, Math.min(Math.abs(s - h.from), Math.abs(s - h.to))));
        for (const h of own) if ((x > m0) === (h.side > 0)) k = Math.max(k, (1 - smooth(0.45, 1.1, Math.max(h.from - s, s - h.to))) * (1 - smooth(0.4, 1, y - FLOOR - h.tall))); return k;
      };
      const wall = (i: number, j: number): Dot => {
        const s = cols[i]!, [x, y] = prof[j]!, k = cut(s, x, y), v = len[j]!, q = (1 - k) * (0.03 + 0.5 * Math.max(0, noise(s * 0.45, v * 0.6, seed) - 0.3) + 0.14 * noise(s * 0.8, v * 1.3, seed + 5)) * smooth(-1.2, -0.5, y);
        const nx = y > W ? (x - m0) / ((R + L) / 2) : x < m0 ? -1 : 1, ny = y > W ? (y - W) / (top - W) : 0, soot = smooth(W + 0.5, top, y) * 0.5 * (1 - 0.6 * smooth(3, 8, Math.abs(x)));
        const f = x < m0 ? v : len[len.length - 1]! - v; return dot(s, x + nx * q, y + ny * q, s, f + BASE, [k, 0, 0, soot]);
      };
      for (let i0 = 0; i0 < cols.length - 1;) {
        let i1 = i0 + 1; while (i1 < cols.length - 1 && cols[i1]! - cols[i0]! < CHUNK) i1++;
        const from = i0, s = (cols[i0]! + cols[i1]!) / 2;
        skin(s, `${c.id}-${Math.round(cols[i0]!)}`, (q) => {
          q.grid(i1 - from + 1, prof.length, (i, j) => wall(from + i, j), at(s, m0, 1.2), (i, j) => { const u = (cols[from + i]! + cols[from + i + 1]!) / 2, x = (prof[j]![0] + prof[j + 1]![0]) / 2, y = (prof[j]![1] + prof[j + 1]![1]) / 2; return own.some((h) => u > h.from && u < h.to && y < FLOOR + h.tall && y < W && (x - m0) * h.side > 0 && Math.abs(prof[j]![0] - prof[j + 1]![0]) < 1e-6); });
          for (const h of own) if (h.from >= cols[from]! - 0.01 && h.from < cols[i1]!) opening(q, h, h.side > 0 ? R : L, W);
          cable(q, cols[from]!, cols[i1]!, L, W, own);
        });
        i0 = i1;
      }
    }
    for (const h of halls) for (const [s, dir] of [[h.from, 1], [h.to, -1]] as const) endWall(c, s, dir);
    for (const g of galleries(c)) drift(g, seed);
    portal(c, c.from, -1); if (!c.dark) { portal(c, c.to, 1); return; }
    // Дальше поезд не едет: вместо второго портала — темнота, иначе сквозь гору светится край мира.
    skin(c.to - 1, `${c.id}-dark`, (q) => { const ring = arch(c.half + 0.6, c.half + 0.6, c.wall, c.top + 0.6, []); plate(q, ring.map(() => [0, BASE] as [number, number]), ring, (x, y) => dot(c.to - 1, x, y, x, y, [0, 0, 0, 0.93]), at(c.to - 4, 0, 1), 2); });
  }
  /** Ниша: спина, бока, потолок и белёная рамка. У проёма хода — только рамка. */
  function opening(q: Skin, h: Hole, w: number, W: number): void {
    const y1 = FLOOR + Math.min(h.tall, W - FLOOR - 0.06), s0 = h.from, s1 = h.to, S = h.side, F = at((s0 + s1) / 2, S * (w - 2), 0.3), z = w + h.deep;
    if (h.deep) {
      const k: K = [0.9, 0, 0, 0.25];
      q.grid(3, 3, (i, j) => dot(mix(s0, s1, i / 2), S * z, mix(BASE, y1, j / 2), mix(s0, s1, i / 2), mix(BASE, y1, j / 2), k), F);
      for (const s of [s0, s1]) q.grid(2, 3, (i, j) => dot(s, S * mix(w, z, i), mix(BASE, y1, j / 2), i * h.deep, mix(BASE, y1, j / 2), k), at((s0 + s1) / 2, S * (w + h.deep / 2), 0));
      q.grid(2, 2, (i, j) => dot(mix(s0, s1, i), S * mix(w, z, j), y1, mix(s0, s1, i), j * h.deep, k), at((s0 + s1) / 2, S * (w + h.deep / 2), 0));
    }
    const B = 0.24, T = 0.05, k: K = [1, 0, h.deep ? 1 : 0.35, 0], quad = (a: number, e: number, y0: number, y2: number) => {
      q.grid(2, 3, (i, j) => dot(i ? e : a, S * (w - T), mix(y0, y2, j / 2), i ? e : a, mix(y0, y2, j / 2), k), F);
      for (const s of [a, e]) q.grid(2, 2, (i, j) => dot(s, S * (w - T + i * (T + 0.02)), j ? y2 : y0, i * T, j ? y2 : y0, k), at(s + (s === a ? -1 : 1), S * w, 0));
      for (const y of [y0, y2]) q.grid(2, 2, (i, j) => dot(j ? e : a, S * (w - T + i * (T + 0.02)), y, j ? e : a, i * T, k), at((a + e) / 2, S * w, y + (y === y0 ? -1 : 1)));
    };
    quad(s0 - B, s0, BASE, y1 + B); quad(s1, s1 + B, BASE, y1 + B); quad(s0, s1, y1, y1 + B);
  }
  /** Кабель на крюках вдоль левой стены, провисает между ними. */
  function cable(q: Skin, a: number, e: number, w: number, W: number, own: Hole[]): void {
    const n = Math.max(2, Math.round((e - a) / 0.8)), y0 = Math.min(W - 0.12, 1.95), sag = (s: number) => { const t = (((s / 3.6) % 1) + 1) % 1; return y0 - 0.34 * t * (1 - t); };
    if (own.some((h) => h.side < 0 && FLOOR + h.tall > y0 - 0.1)) return;
    for (const [o, r] of [[0, 0.028], [-0.09, 0.02]] as const) q.grid(n + 1, 4, (i, j) => { const s = mix(a, e, i / n), t = j / 3 * Math.PI - Math.PI / 2; return dot(s, -w + 0.05 + Math.cos(t) * r * 1.4, sag(s) + o + Math.sin(t) * r, s, t, [0, 0, 0, 0.93]); }, at((a + e) / 2, 0, 1.5));
  }
  function endWall(c: Closed, s: number, dir: 1 | -1): void {
    const L = halfAt(c, s + dir * 0.1, -1), R = halfAt(c, s + dir * 0.1, 1), top = topAt(c, s + dir * 0.1), l = halfAt(c, s - dir * 0.1, -1), r = halfAt(c, s - dir * 0.1, 1), inner = arch(l, r, c.wall, topAt(c, s - dir * 0.1), []), W = Math.min(c.wall + 0.5, top - 1), mid = (R - L) / 2, hw = (R + L) / 2 + 0.5;
    skin(s, `${c.id}-end`, (q) => plate(q, inner, inner.map(([x, y]) => {
      // Луч из проёма до большого свода с запасом: за край скалы заходим, щели нет.
      if (y <= c.wall + 1e-6) return [x < 0 ? -L - 0.5 : R + 0.5, y]; const dx = x / Math.hypot(x, y - c.wall), dy = (y - c.wall) / Math.hypot(x, y - c.wall); let t = 0; while (t < 30) { const X = dx * t, Y = c.wall + dy * t; if (((X - mid) / hw) ** 2 + (Math.max(0, Y - W) / (top + 0.5 - W)) ** 2 > 1) break; t += 0.1; } return [dx * t, c.wall + dy * t];
    }), (x, y) => dot(s, x, y, x, y, [1, 0, 0, 0.15 + 0.4 * smooth(2.5, top, y)]), at(s + dir * 3, mid, 1), 6));
  }

  function drift(g: Gallery, seed: number): void {
    const { q: D, line, run } = g, H = D.half, W = FLOOR + D.top - 0.55, n = line.length, w = line.map(([s, e]) => at(s, e, 0));
    const doors = g.gaps.map((o) => ({ ...o, y1: W - 0.12 })), prof = arch(H, H, W, FLOOR + D.top, [0.2, ...doors.map((o) => o.y1)]), v = [0]; for (let j = 1; j < prof.length; j++) v.push(v[j - 1]! + Math.hypot(prof[j]![0] - prof[j - 1]![0], prof[j]![1] - prof[j - 1]![1]));
    const way = (i: number) => { const a = w[Math.max(0, i - 1)]!, e = w[Math.min(n - 1, i + 1)]!; return Math.atan2(e.x - a.x, e.z - a.z); };
    const put = (i: number, x: number, y: number, u: number, vv: number, k: K): Dot => { const c = w[i]!, t = way(i); return { x: c.x + Math.cos(t) * x, y: c.y + y, z: c.z - Math.sin(t) * x, u, v: vv, k }; };
    skin(line[0]![0], `drift-${D.id}`, (q) => {
      // Лицом внутрь: у кривой нет одной точки, видной отовсюду, поэтому кусками.
      for (let a = 0; a < n - 1; a += 6) { const e = Math.min(n - 1, a + 6), mid = w[(a + e) >> 1]!; q.grid(e - a + 1, prof.length, (i, j) => {
        const c = a + i, [x, y] = prof[j]!, end = Math.min(run[c]!, run[n - 1]! - run[c]!), k = Math.max(g.ends[0].on === 'blind' && g.ends[1].on === 'blind' ? 0 : 1 - smooth(0.4, 1, end), ...doors.map((o) => (x > 0) === (o.side > 0) ? 1 - smooth(0.3, 0.8, Math.max(o.from - run[c]!, run[c]! - o.to)) : 0)), r = (1 - k) * (0.02 + 0.34 * Math.max(0, noise(run[c]! * 0.6 + 40, v[j]! * 0.8, seed + 9) - 0.3) + 0.12 * noise(run[c]! * 2, v[j]! * 2, seed + 3)) * smooth(-1.2, -0.5, y), up = y > W ? (y - W) / 0.55 : 0;
        return put(c, x + (y > W ? x / H : Math.sign(x)) * r, y + up * r, run[c]!, (x < 0 ? v[j]! : v[v.length - 1]! - v[j]!) + BASE, [k * 0.8, 0, 0, up * 0.3]);
      }, { x: mid.x, y: mid.y + 0.6, z: mid.z }, (i, j) => doors.some((o) => run[a + i]! > o.from - 0.01 && run[a + i + 1]! < o.to + 0.01 && (prof[j]![1] + prof[j + 1]![1]) / 2 < o.y1 && prof[j]![0] * o.side > 0 && Math.abs(prof[j]![0] - prof[j + 1]![0]) < 1e-6)); }
      g.ends.forEach((e, z) => {
        const i = z ? n - 1 : 0, back = z ? n - 2 : 1, F = w[back]!, inside = { x: F.x, y: F.y + 0.5, z: F.z }, o = { x: 2 * w[i]!.x - F.x, y: F.y + 0.5, z: 2 * w[i]!.z - F.z };
        if (e.on === 'blind') { const c = prof.map(() => [0, 0.2] as [number, number]); plate(q, c, prof.map(([x, y]) => [x * 1.25, y > W ? y + 0.3 : y]), (x, y) => put(i, x, y, x, y, ROCK), inside, 4); }
        else {
          // Проём: снаружи прямоугольник, внутри сечение хода. У двери сечение шире дыры, у зала уже.
          const hole = e.on === 'wall' ? prof.map((p) => toRect(p, 0, W, -H, H, FLOOR + D.top)) : prof.map(([x, y]) => [clamp(x, -e.half, e.half), Math.min(y, W - 0.12)] as [number, number]);
          plate(q, prof, hole, (x, y) => put(i, x, y, x, y, CUT), e.on === 'wall' ? o : inside, 3);
        }
      });
    });
  }

  /** Портал: лоб из тёсаного камня, кольцо клиньев, скала вокруг и крыша горы за ней. dir — куда смотрит: −1 навстречу ходу. */
  function portal(c: Closed, s0: number, dir: 1 | -1): void {
    const L = c.lining + 2.8, X = c.half + 1.7, Y = c.top + 1.5, W = c.wall, h = c.half, s = (o: number) => s0 + dir * o, corner = Math.atan2(Y - W, X), prof = arch(h, h, W, c.top, [], [corner, Math.PI - corner].filter((t) => Math.abs((t / Math.PI * 10) % 1) > 0.02)), eye = at(s(30), 0, 2);
    const len = [0]; for (let j = 1; j < prof.length; j++) len.push(len[j - 1]! + Math.hypot(prof[j]![0] - prof[j - 1]![0], prof[j]![1] - prof[j - 1]![1]));
    const soot = (x: number, y: number) => 0.55 * (1 - smooth(0.2, 2.2, Math.abs(y - c.top) + Math.abs(x) * 0.5)) + 0.1;
    skin(s0, `${c.id}-portal`, (q) => {
      plate(q, prof, prof.map((p) => toRect(p, 0, W, -X, X, Y)), (x, y) => dot(s(FACE), x, y, x, y, [1, 0, 0, soot(x, y)]), eye, 5);
      // Кольцо клиньев выступает из лба и уходит в тоннель.
      const ring = (j: number, o: number): [number, number] => { const [x, y] = prof[j]!; return y > W ? [x * (1 + o / h), W + (y - W) * (1 + o / (c.top - W))] : [x + Math.sign(x) * o, y]; }, k = (x: number, y: number): K => [1, 0, 0, soot(x, y) * 0.8];
      q.grid(prof.length, 3, (i, j) => { const [x, y] = ring(i, j * 0.31); return dot(s(FACE + 0.14), x, y, j * 0.31, len[i]!, k(x, y)); }, eye);
      q.grid(prof.length, 2, (i, j) => { const [x, y] = ring(i, 0.62); return dot(s(FACE + 0.14 * j), x, y, j * 0.14, len[i]!, k(x, y)); }, at(s(FACE), 0, 40));
      q.grid(prof.length, 2, (i, j) => { const [x, y] = prof[i]!; return dot(s((FACE + 0.14) * j), x, y, j * 0.54, len[i]!, k(x, y)); }, at(s(0.2), 0, 1));
      // Карниз над лбом.
      const lip: [number, number][] = [[FACE, Y - 0.05], [FACE + 0.24, Y], [FACE + 0.24, Y + 0.34], [-0.9, Y + 0.46]];
      for (let j = 0; j < 3; j++) q.grid(9, 2, (i, t) => { const [o, y] = lip[j + t]!, x = mix(-X - 0.2, X + 0.2, i / 8); return dot(s(o), x, y, x, y + o, [1, 0, 0, 0.12]); }, j === 0 ? at(s(1), 0, -9) : j === 1 ? eye : at(s0, 0, 40));
      for (const e of [-1, 1]) { q.grid(2, 5, (i, j) => dot(s(mix(-1.5, FACE, i)), e * X, mix(BASE, Y, j / 4), i * 1.9, mix(BASE, Y, j / 4), CUT), at(s0, e * 20, 2)); q.grid(2, 2, (i, j) => dot(s(mix(-0.9, FACE + 0.24, i)), e * (X + 0.2), Y + j * 0.4, i, j, CUT), at(s0, e * 20, 2)); }
    });
    // Скала: колонки d с ровными краями у лба, ряды до верха выемки; дальше крыша горы.
    const g = (o: number, e: number) => { const p = at(s(o), e, 0), y0 = p.y; return heightAt(d, p.x, p.z) - y0; }, side: number[] = []; for (let i = 0, n = Math.round((L - X) / 0.95); i <= n; i++) side.push(mix(X, L, i / n));
    const ds = [...side.map((x) => -x).reverse(), ...[-0.5, 0, 0.5].map((t) => t * X), ...side], up = [BASE, 0, 1.2, 2.4, 3.6, 4.8, Y], more = 11, seed = Math.round(s0) % 89;
    const crown = (x: number, o: number) => { const t = (x / L + 1) / 2, a = g(-3 - o, -L), e = g(-3 - o, L); return Math.max(Y + 1.5, mix(a, e, smooth(0, 1, t)) + (1 - (x / L) ** 2) * 2.2 + (noise(x * 0.3 + 60, o * 0.3, seed) - 0.5) * 2.2 * smooth(L, L - 3, Math.abs(x)) - (Math.abs(x) > L - 0.01 ? 0.5 : 0)); };
    const rock = (x: number, y: number) => { const o = Math.max(Math.abs(x) - X, y - Y, 0); return -0.15 - 0.05 * Math.max(0, y - 2) - 1.5 * noise(x * 0.35 + 9, y * 0.35, seed + 2) * smooth(0, 1.6, o) + 0.5 * (noise(x * 1.1, y * 1.1, seed + 4) - 0.5) * smooth(0, 0.8, o); };
    skin(s0, `${c.id}-cliff`, (q) => {
      q.grid(ds.length, up.length + more, (i, j) => { const x = ds[i]!, C = crown(x, 0), y = j < up.length ? up[j]! : mix(Y, C, (j - up.length + 1) / more), edge = smooth(C - 1.6, C, y) * 1.2; return dot(s(rock(x, y) - edge), x, y, x, y, [0, smooth(Y, Y + 3, y), 0, 0]); }, eye, (i, j) => j < up.length - 1 && Math.abs((ds[i]! + ds[i + 1]!) / 2) < X);
      q.grid(ds.length, 16, (i, j) => { const x = ds[i]!, o = j * j * 0.17, C = crown(x, o); return dot(s(rock(x, crown(x, 0)) - 1.2 - o), x, j ? C + 0.02 : C, x, 60 + o, [0, 1, 0, 0]); }, at(s0, 0, 300));
    });
  }

  /** Виадук: полотно, парапеты, арки, опоры до земли. */
  function viaduct(v: Span): void {
    const bays = Math.max(1, Math.round((v.to - v.from) / v.bay)), B = (v.to - v.from) / bays, r = (B - v.pier) / 2, IN = v.half, OUT = v.half + PARAPET.thick, TOP = PARAPET.top, crown = -1.75, spring = crown - r, N = 14, drop = (s: number, e: number) => { const p = at(s, e, 0); return heightAt(d, p.x, p.z) - p.y; };
    const step = 5;
    for (let c0 = 0; c0 < bays; c0 += step) {
      const c1 = Math.min(bays, c0 + step), a = v.from + c0 * B, e = v.from + c1 * B, s0 = (a + e) / 2, n = Math.round((e - a) / 1.4), S = (i: number) => mix(a, e, i / n);
      skin(s0, `${v.id}-${c0}`, (q) => {
        // Сечение полотна: щебень, парапет внутри, верх, снаружи карниз.
        const strip = (p: [number, number], w: [number, number], k: K, look: { x: number; y: number; z: number }, m2 = 2) => q.grid(n + 1, m2, (i, j) => { const t = j / (m2 - 1), x = mix(p[0], w[0], t), y = mix(p[1], w[1], t); return dot(S(i), x, y, S(i), Math.abs(w[1] - p[1]) > 0.1 ? y : x, k); }, look);
        strip([-IN, DECK], [IN, DECK], [0, -1, 0, 0], at(s0, 0, 60), 6);
        for (const E of [-1, 1]) {
          const out_ = at(s0, E * 60, -2), up = at(s0, E * (IN + 0.2), 60), dn = at(s0, E * 6, -60);
          strip([E * IN, DECK - 0.2], [E * IN, TOP], CUT, at(s0, 0, 0)); strip([E * (IN - 0.05), TOP], [E * (OUT + 0.08), TOP], CUT, up); strip([E * (OUT + 0.08), TOP], [E * (OUT + 0.08), TOP - 0.2], CUT, out_); strip([E * (OUT + 0.08), TOP - 0.2], [E * OUT, TOP - 0.2], CUT, dn); strip([E * (IN - 0.05), TOP], [E * (IN - 0.05), TOP - 0.2], CUT, at(s0, 0, 0)); strip([E * (IN - 0.05), TOP - 0.2], [E * IN, TOP - 0.2], CUT, dn);
          strip([E * OUT, TOP - 0.2], [E * OUT, -0.85], CUT, out_); strip([E * OUT, -0.85], [E * (OUT + 0.18), -0.85], CUT, up); strip([E * (OUT + 0.18), -0.85], [E * (OUT + 0.18), -1.1], CUT, out_); strip([E * (OUT + 0.18), -1.1], [E * OUT, -1.1], CUT, dn);
          for (let c = c0; c < c1; c++) {
            const m0 = v.from + (c + 0.5) * B, X = (i: number) => (i === 0 ? -B / 2 : i === N + 2 ? B / 2 : -Math.cos((i - 1) / N * Math.PI) * r), low = (i: number) => (i === 0 || i === N + 2 ? spring : spring + Math.sqrt(Math.max(0, r * r - X(i) ** 2)));
            q.grid(N + 3, 5, (i, j) => { const y = mix(-1.1, low(i), j / 4); return dot(m0 + X(i), E * OUT, y, m0 + X(i), y, CUT); }, out_);
            // Клинья арки чуть выступают.
            q.grid(N + 1, 2, (i, j) => { const t = i / N * Math.PI, R = r + j * 0.6; return dot(m0 - Math.cos(t) * R, E * (OUT + 0.07), spring + Math.sin(t) * R, j * 0.6, t * r, CUT); }, out_);
            q.grid(N + 1, 2, (i, j) => { const t = i / N * Math.PI, R = r + 0.6; return dot(m0 - Math.cos(t) * R, E * (OUT + 0.07 * j), spring + Math.sin(t) * R, j * 0.07, t * r, CUT); }, at(m0, E * OUT, 60));
          }
        }
        for (let c = c0; c < c1; c++) { const m0 = v.from + (c + 0.5) * B; q.grid(N + 1, 5, (i, j) => { const t = i / N * Math.PI, x = mix(-OUT - 0.07, OUT + 0.07, j / 4); return dot(m0 - Math.cos(t) * r, x, spring + Math.sin(t) * r, x, t * r, [1, 0, 0, 0.2]); }, at(m0, 0, spring)); }
        // Опоры: книзу шире, стоят на земле.
        for (let c = c0; c <= c1; c++) {
          if (c === c1 && c1 !== bays) continue; const s = v.from + c * B, y1 = Math.min(drop(s, 0), drop(s, -OUT), drop(s, OUT)) - 1.2; if (y1 > spring - 0.2) continue;
          const rows = Math.max(2, Math.ceil((spring - y1) / 3) + 1), y = (j: number) => mix(spring, y1, j / (rows - 1)), wide = (j: number) => v.pier / 2 + (spring - y(j)) * 0.035, deep = (j: number) => OUT + (spring - y(j)) * 0.045;
          for (const E of [-1, 1]) { q.grid(4, rows, (i, j) => dot(s + mix(-1, 1, i / 3) * wide(j), E * deep(j), y(j), mix(-1, 1, i / 3) * wide(j), y(j), CUT), at(s, E * 90, -8)); q.grid(5, rows, (i, j) => dot(s + E * wide(j), mix(-1, 1, i / 4) * deep(j), y(j), mix(-1, 1, i / 4) * deep(j), y(j), CUT), at(s + E * 90, 0, -8));
            q.grid(2, 2, (i, j) => dot(s + E * (v.pier / 2 + 0.16) * i, mix(-1, 1, j) * (OUT + 0.16), spring, i, j, CUT), at(s, 0, 60)); }
        }
      });
    }
  }
}
