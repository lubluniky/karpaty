/**
 * Место как данные: типы data/biomes/chN.json и форма земли вокруг тоннелей и виадуков.
 * Файл без three: его читают и клиент, и tools/worldgen, поэтому стены в мире и стены на экране не расходятся.
 * s — метры вдоль пути, d — вбок (+d = местный +x), y — высота от головки рельса.
 */

export interface Niches { /** шаг, м */ every: number; wide: number; tall: number; deep: number }
/** Расширение тоннеля в зал: на стороне side (1 это +d) стена стоит в wide метрах от оси. */
export interface Hall { from: number; to: number; side: 1 | -1; wide: number; top: number }
/** Боковой ход по точкам [s, d]. Конец на стене тоннеля или зала — проём, на другом ходе — дверной проём, иначе глухая стена. Углы скругляются сами. */
export interface Drift { id: string; pts: [number, number][]; half: number; top: number; /** ширина двери в другой ход, м; без неё 1,24 */ door?: number }
/** Закрытое место: тоннель, галерея. half — от оси до стены, wall — где начинается свод, top — верх свода, lining — полуширина горы без рельефа. */
export interface Closed { id: string; from: number; to: number; half: number; wall: number; top: number; lining: number; niches?: Niches; halls?: Hall[]; drifts?: Drift[]; /** настроение под горой из engine/mood, по умолчанию tunnel; light — доля его рассеянного света, fog — дымка на метр, beam — доля лучей в воздухе */ mood?: string; light?: number; fog?: number; beam?: number; /** дальний конец глухой и чёрный: глава кончается раньше него */ dark?: boolean }
/** Каменный виадук: bay — шаг арок, pier — толщина опоры, half — от оси до парапета. */
export interface Span { id: string; from: number; to: number; half: number; bay: number; pier: number }
export interface Shape { closed?: Closed[]; spans?: Span[] }

export interface Sound { forest?: number; tunnel?: number; wind?: number; bridge?: number }
/** Как место выглядит из глаз. Чего нет — то как в view главы. */
export interface View {
  /** имя из engine/mood */ mood?: string;
  ambient?: number; moonPower?: number; fogLow?: number; fogAll?: number; fogHeight?: number; exposure?: number;
  moonGlow?: string; zenith?: string;
  mist?: number; beam?: number; halo?: number; tall?: number;
  /** ветер не слабее этого */ gust?: number;
  sound?: Sound;
}
export interface Zone { id: string; from: number; to: number; /** метров перехода по обе стороны границы */ fade: number; view: View }
/** Снег на земле и ветках: less до from, more после to, между ними плавно. */
export interface Snow { from: number; to: number; less: number; more: number }
export interface Flora { cap?: [number, number, number]; needle?: [number, number, number]; moss?: number }
export interface Biome extends Shape {
  chapter: number;
  /** [yaw, высота] луны и [yaw, сила] рассвета, градусы; yaw 0 смотрит на +Z */ moon: [number, number]; dawn: [number, number];
  view: View; snowy?: boolean; snow?: Snow; flora?: Flora; zones?: Zone[];
}

/** Земля у стены тоннеля и дорожка на виадуке, от головки рельса. */
export const FLOOR = -0.95, DECK = -0.55;
/** Парапет виадука: толщина и верх. */
export const PARAPET = { thick: 0.45, top: 0.45 };

export const closedAt = (b: Shape, s: number, more = 0) => b.closed?.find((c) => s > c.from - more && s < c.to + more);
export const spanAt = (b: Shape, s: number, more = 0) => b.spans?.find((c) => s > c.from - more && s < c.to + more);
const mix = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Ось бокового хода: точки [s, d] не реже 1,2 м, углы срезаны. */
function driftLine(q: Drift): [number, number][] {
  let p = q.pts; const out: [number, number][] = [];
  for (let k = 0; k < 3; k++) { const n: [number, number][] = [p[0]!]; for (let i = 0; i < p.length - 1; i++) { const a = p[i]!, b = p[i + 1]!; if (i) n.push([mix(a[0], b[0], 0.25), mix(a[1], b[1], 0.25)]); if (i < p.length - 2) n.push([mix(a[0], b[0], 0.75), mix(a[1], b[1], 0.75)]); } n.push(p[p.length - 1]!); p = n; }
  for (let i = 0; i < p.length - 1; i++) { const a = p[i]!, b = p[i + 1]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.2)); for (let j = 0; j < n; j++) out.push([mix(a[0], b[0], j / n), mix(a[1], b[1], j / n)]); }
  out.push(p[p.length - 1]!); return out;
}
/** Сколько метров от (s, d) до ломаной. */
function toLine(p: [number, number][], s: number, d: number): number {
  let b = 1e9; for (let i = 0; i < p.length - 1; i++) { const [x, y] = p[i]!, u = p[i + 1]![0] - x, v = p[i + 1]![1] - y, t = clamp(((s - x) * u + (d - y) * v) / (u * u + v * v || 1)); b = Math.min(b, Math.hypot(s - x - u * t, d - y - v * t)); } return b;
}
/** Чем кончается ход: проём в стене тоннеля, дверь в другой ход, тупик. half — полуширина проёма. */
export interface End { on: 'wall' | 'drift' | 'blind'; half: number }
/** Готовый боковой ход: ось, метры вдоль неё, двери в его стенах (side как у пути: +1 — справа от направления x, z по ходу оси). */
export interface Gallery { q: Drift; line: [number, number][]; run: number[]; ends: [End, End]; gaps: { side: 1 | -1; from: number; to: number }[] }
const plans = new WeakMap<Closed, Gallery[]>();
export function galleries(c: Closed): Gallery[] {
  let all = plans.get(c); if (all) return all;
  const raw = (c.drifts ?? []).map((q) => ({ q, line: driftLine(q) }));
  all = raw.map(({ q, line }) => {
    let p = line; const ends = [0, 1].map((k): End => {
      const [s, d] = k ? p[p.length - 1]! : p[0]!; if (Math.abs(Math.abs(d) - halfAt(c, s, Math.sign(d))) < 0.6) return { on: 'wall', half: q.half };
      const other = raw.find((o) => o.q !== q && toLine(o.line, s, d) < o.q.half + 0.3); if (!other) return { on: 'blind', half: 0 };
      // Начинаем от стены чужого хода, а не от его оси.
      const dense: [number, number][] = []; for (let i = 0; i < p.length - 1; i++) for (let j = 0; j < 12; j++) dense.push([mix(p[i]![0], p[i + 1]![0], j / 12), mix(p[i]![1], p[i + 1]![1], j / 12)]); dense.push(p[p.length - 1]!); if (k) dense.reverse();
      const at = dense.find((o) => toLine(other.line, o[0], o[1]) >= other.q.half) ?? dense[0]!; const rest = p.filter((o) => toLine(other.line, o[0], o[1]) > other.q.half + 0.25); p = k ? [...rest, at] : [at, ...rest];
      return { on: 'drift', half: Math.min((q.door ?? 1.24) / 2, q.half) };
    }) as [End, End];
    return { q, line: p, run: [], ends, gaps: [] };
  });
  // Двери в стенах: в ось хозяина добавляем точки по краям проёма, чтобы дыра на экране вышла ровной.
  for (const g of all) g.ends.forEach((e, k) => {
    if (e.on !== 'drift') return; const [s, d] = k ? g.line[g.line.length - 1]! : g.line[0]!, host = all!.find((o) => o !== g && toLine(o.line, s, d) < o.q.half + 0.3); if (!host) return;
    let run = 0, best = 1e9, at = 0, side: 1 | -1 = 1; const L = host.line;
    for (let i = 0; i < L.length - 1; i++) { const [x, y] = L[i]!, u = L[i + 1]![0] - x, v = L[i + 1]![1] - y, l = Math.hypot(u, v), t = clamp(((s - x) * u + (d - y) * v) / (l * l || 1)), o = Math.hypot(s - x - u * t, d - y - v * t); if (o < best) { best = o; at = run + l * t; side = u * (d - y) - v * (s - x) > 0 ? 1 : -1; } run += l; }
    host.gaps.push({ side, from: at - e.half, to: at + e.half });
  });
  for (const g of all) {
    const marks = g.gaps.flatMap((o) => [o.from, o.to]).sort((a, b) => a - b), out: [number, number][] = []; let run = 0;
    for (let i = 0; i < g.line.length; i++) {
      const p = g.line[i]!; out.push(p); g.run.push(run); const n = g.line[i + 1]; if (!n) break; const l = Math.hypot(n[0] - p[0], n[1] - p[1]);
      for (const m of marks) if (m > run + 0.02 && m < run + l - 0.02) { out.push([mix(p[0], n[0], (m - run) / l), mix(p[1], n[1], (m - run) / l)]); g.run.push(m); }
      run += l;
    }
    g.line = out;
  }
  plans.set(c, all); return all;
}
/** От оси пути до стены на этой стороне. */
export function halfAt(c: Closed, s: number, side: number): number { let w = c.half; for (const h of c.halls ?? []) if (h.side === side && s > h.from && s < h.to) w = Math.max(w, h.wide); return w; }
export function topAt(c: Closed, s: number): number { let t = c.top; for (const h of c.halls ?? []) if (s > h.from && s < h.to) t = Math.max(t, h.top); return t; }
/** Полуширина плоского пола под горой в s: шире зала и хода, если они рядом. */
function reach(c: Closed, s: number): number { let w = c.lining; for (const h of c.halls ?? []) if (s > h.from - 6 && s < h.to + 6) w = Math.max(w, h.wide + 5); for (const q of c.drifts ?? []) if (q.pts.some((p, i) => { const n = q.pts[i + 1] ?? p; return s > Math.min(p[0], n[0]) - 8 && s < Math.max(p[0], n[0]) + 8; })) for (const p of q.pts) w = Math.max(w, Math.abs(p[1]) + 6); return w; }

/** Дыра в стене: ниша глубиной deep или проём хода (deep 0). tall — от пола. */
export interface Hole { side: 1 | -1; from: number; to: number; tall: number; deep: number }
/** Ниши через every метров на чередующихся сторонах, где стена обычная, и проёмы боковых ходов. */
export function holesOf(c: Closed): Hole[] {
  const out: Hole[] = [], n = c.niches;
  for (const g of galleries(c)) g.ends.forEach((e, k) => { if (e.on !== 'wall') return; const p = k ? g.line[g.line.length - 1]! : g.line[0]!; out.push({ side: p[1] > 0 ? 1 : -1, from: p[0] - e.half, to: p[0] + e.half, tall: g.q.top, deep: 0 }); });
  if (n) {
    const count = Math.floor((c.to - c.from - 16) / n.every), first = (c.from + c.to) / 2 - (count * n.every) / 2;
    for (let i = 0; i <= count; i++) {
      const s = first + i * n.every, side = i % 2 ? 1 : -1, w = n.wide / 2;
      const near = c.halls?.some((h) => h.side === side && s > h.from - w - 1 && s < h.to + w + 1) || out.some((h) => h.side === side && s > h.from - w - 1 && s < h.to + w + 1) || galleries(c).some((g) => toLine(g.line, s, side * (c.half + n.deep)) < g.q.half + 1);
      if (!near) out.push({ side, from: s - w, to: s + w, tall: n.tall, deep: n.deep });
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

/** Высота земли h в (s, d) → с выемкой под тоннель: внутри горы пола хватает до lining, дальше гора прежняя. y — головка рельса. */
export function carve(b: Shape, s: number, d: number, y: number, h: number): number {
  const c = closedAt(b, s, -2.5), a = Math.abs(d); if (!c || a < 4.6) return h;
  return mix(y + FLOOR, h, clamp((a - reach(c, s)) / 2));
}
/** Где нельзя ставить деревья и камни: пустота в горе, порталы, полотно виадука. */
export function occupied(b: Shape, s: number, d: number): boolean {
  const c = closedAt(b, s, 3), v = spanAt(b, s, 1), a = Math.abs(d); return !!c && a < reach(c, s) + 2.5 || !!v && a < v.half + 1.5;
}
/** Под горой ни мха, ни хвои: веса земли [мох, хвоя, грязь, щебень] или undefined. */
export const bareAt = (b: Shape, s: number, d: number): [number, number, number, number] | undefined => { const c = closedAt(b, s, 1); return c && Math.abs(d) < reach(c, s) ? [0, 0, 0.6, 0.4] : undefined; };
/** Можно ли идти: в тоннеле, залах, нишах и ходах, на виадуке до парапета. Точную границу держат стены. undefined — решает земля. */
export function walkableAt(b: Shape, s: number, d: number): boolean | undefined {
  const c = closedAt(b, s), v = spanAt(b, s), a = Math.abs(d);
  if (v) return a < v.half + 0.7;
  if (c) return a < halfAt(c, s, Math.sign(d)) + (c.niches ? c.niches.deep : 0) + 0.7 || galleries(c).some((g) => toLine(g.line, s, d) < g.q.half + 0.7);
  return undefined;
}

interface Box { x: number; z: number; hx: number; hz: number; yaw: number }
export interface Built { walls: (Box & { y0: number; y1: number })[]; floors: (Box & { y: number })[]; points: Record<string, { x: number; z: number; yaw: number; r: number; y?: number }> }
/** Стены, полы и точки для файла мира. at(s, d) — место на пути в координатах мира. */
export function build(b: Shape, at: (s: number, d: number) => { x: number; y: number; z: number; yaw: number }): Built {
  const out: Built = { walls: [], floors: [], points: {} }, r3 = (v: number) => Math.round(v * 1000) / 1000, T = 1.2;
  /** Полоса вдоль пути кусками не длиннее 9 м: на кривой радиуса 230 хорда уходит от дуги на 4 см. */
  const strip = (a: number, e: number, d0: number, d1: number, put: (box: Box, y: number) => void) => {
    if (e - a < 0.01) return;
    const n = Math.max(1, Math.ceil((e - a) / 9)), l = (e - a) / n;
    for (let i = 0; i < n; i++) { const m = at(a + (i + 0.5) * l, (d0 + d1) / 2); put({ x: r3(m.x), z: r3(m.z), hx: r3(Math.abs(d1 - d0) / 2), hz: r3(l / 2 + 0.05), yaw: r3(m.yaw) }, m.y); }
  };
  for (const c of b.closed ?? []) {
    const holes = holesOf(c), solid = (a: number, e: number, d0: number, d1: number) => strip(a, e, d0, d1, (q, y) => out.walls.push({ ...q, y0: r3(y - 1.5), y1: r3(y + c.top) }));
    for (const side of [1, -1] as const) {
      const cuts = [c.from, c.to]; for (const h of c.halls ?? []) if (h.side === side) { cuts.push(h.from, h.to); solid(h.from - T, h.from, side * c.half, side * h.wide); solid(h.to, h.to + T, side * c.half, side * h.wide); }
      cuts.sort((p, q) => p - q);
      for (let i = 0; i < cuts.length - 1; i++) {
        const a = cuts[i]!, e = cuts[i + 1]!, w = halfAt(c, (a + e) / 2, side); let from = a;
        for (const h of holes) if (h.side === side && h.from >= a && h.to <= e) { solid(from, h.from, side * w, side * (w + T)); if (h.deep) solid(h.from - 0.2, h.to + 0.2, side * (w + h.deep), side * (w + h.deep + T)); from = h.to; }
        solid(from, e, side * w, side * (w + T));
      }
      // Лоб портала: от стены до склона выемки.
      solid(c.from - 0.4, c.from + T, side * c.half, side * (c.half + 4)); solid(c.to - T, c.to + 0.4, side * c.half, side * (c.half + 4));
    }
    for (const g of galleries(c)) {
      const { q, line: sd, run } = g, p = sd.map(([s, d]) => at(s, d)), n = p.length - 1;
      const box = (x: number, z: number, y: number, hx: number, hz: number, yaw: number) => out.walls.push({ x: r3(x), z: r3(z), hx: r3(hx), hz: r3(hz), yaw: r3(yaw), y0: r3(y - 1.5), y1: r3(y + q.top) });
      for (let i = 0; i < n; i++) for (const side of [1, -1]) {
        const a = p[i]!, e = p[i + 1]!, l = Math.hypot(e.x - a.x, e.z - a.z), yaw = Math.atan2(e.x - a.x, e.z - a.z), o = side * (q.half + 0.3), ds = sd[i + 1]![0] - sd[i]![0], dd = sd[i + 1]![1] - sd[i]![1], k = Math.hypot(ds, dd) || 1, mid = (run[i]! + run[i + 1]!) / 2;
        if (g.gaps.some((w) => w.side === side && mid > w.from && mid < w.to)) continue;
        // На внутренней стороне поворота кусок стены залезает в соседний: такой не ставим.
        if (toLine(sd, (sd[i]![0] + sd[i + 1]![0]) / 2 - dd / k * o, (sd[i]![1] + sd[i + 1]![1]) / 2 + ds / k * o) < q.half + 0.22) continue;
        const door = g.gaps.some((w) => w.side === side && Math.min(Math.abs(run[i]! - w.to), Math.abs(run[i + 1]! - w.from)) < 0.05);
        box((a.x + e.x) / 2 + Math.cos(yaw) * o, (a.z + e.z) / 2 - Math.sin(yaw) * o, a.y, 0.3, l / 2 + (door ? 0 : 0.12), yaw);
      }
      // Торцы: тупик глухой, у двери стена по бокам проёма.
      g.ends.forEach((e, k) => {
        if (e.on === 'wall') return; const a = k ? p[n]! : p[0]!, w = k ? p[n - 1]! : p[1]!, l = Math.hypot(a.x - w.x, a.z - w.z) || 1, ux = (a.x - w.x) / l, uz = (a.z - w.z) / l, yaw = Math.atan2(ux, uz), t = e.on === 'blind' ? 0.3 : 0.1, x = a.x + ux * (e.on === 'blind' ? t : -t), z = a.z + uz * (e.on === 'blind' ? t : -t);
        if (e.on === 'blind') box(x, z, a.y, q.half + 0.3, t, yaw); else for (const side of [1, -1]) { const h = (q.half - e.half) / 2; if (h > 0.05) box(x + Math.cos(yaw) * side * (e.half + h), z - Math.sin(yaw) * side * (e.half + h), a.y, h, t, yaw); }
      });
    }
    let i = 0; for (const h of holes) if (h.deep) { const p = at((h.from + h.to) / 2, h.side * (c.half + h.deep * 0.45)); out.points[`niche_${c.id}_${++i}`] = { x: r3(p.x), z: r3(p.z), yaw: r3(p.yaw - h.side * Math.PI / 2), r: 0.5 }; }
    for (const [k, s] of [['in', c.from], ['out', c.to]] as const) { const p = at(s, 0); out.points[`${c.id}_${k}`] = { x: r3(p.x), z: r3(p.z), yaw: r3(p.yaw), r: 1.5 }; }
  }
  for (const v of b.spans ?? []) {
    strip(v.from - 0.5, v.to + 0.5, -v.half, v.half, (q, y) => out.floors.push({ ...q, y: r3(y + DECK) }));
    for (const side of [1, -1]) strip(v.from, v.to, side * v.half, side * (v.half + PARAPET.thick), (q, y) => out.walls.push({ ...q, y0: r3(y - 1.5), y1: r3(y + PARAPET.top) }));
  }
  return out;
}
