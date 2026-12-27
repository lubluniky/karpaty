/**
 * Лес: ели, молодняк, камни, валежник, пни и подлесок вокруг глаз.
 * Всё лежит в готовых массивах главы, поэтому на ходу ничего не грузится: раз в несколько кадров собираем списки видимого, один список — один вызов.
 * Полная модель до ~10 м, упрощённая до ~32, дальше картинка; уровень меняется с запасом и растворяется за полсекунды.
 */
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Frustum, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, MeshBasicMaterial, Vector4, type Material, type Texture } from 'three';
import { shared } from '../../engine/shared.ts';
import type { Engine, Quality, System } from '../../engine/types.ts';
import { heightAt, tileAt, EDGE, TILE, type WorldData } from '../data.ts';
import { shootFar } from './far.ts';
import { createNeedles } from './needles.ts';
import { common, farMaterial, FADE, NEVER, plantDepth, plantMaterial, STRIDE } from './material.ts';
import { Mesh3, sharing } from './mesh.ts';
import * as P from './plants.ts';
import { rng, smooth, tileNoise } from './rand.ts';
import { textures } from '../../engine/textures.ts';
import { loadAtlas } from './textures.ts';

export interface Flora extends System {
  /** 0 — стоит, 1 — срублено или собрано. Ель падает от того, кто ближе, остаются пень и бревно. */
  setObject(i: number, state: number, hp: number): void;
  /** Удар: ствол вздрагивает, сыплется хвоя. dx, dz — куда бьют. */
  hit(i: number, dx?: number, dz?: number): void;
  /** Предмет этого вида рисует кто-то другой: звать, когда его модель уже загружена. Целый и распиленный вид, тень и брёвна лес больше не рисует, щепки от hit остаются. */
  hide(type: string, on?: boolean): void;
  readonly stats: { near: number; mid: number; far: number; under: number; cells: number };
}

/** Один вызов отрисовки: геометрия и список экземпляров. */
class List {
  readonly mesh: Mesh; readonly geo: InstancedBufferGeometry; readonly data: Float32Array; private readonly buf: InstancedInterleavedBuffer; private readonly span = { start: 0, count: 0 }; n = 0;
  constructor(geo: InstancedBufferGeometry, mat: Material, readonly cap: number, name: string) {
    this.geo = geo; this.data = new Float32Array(cap * STRIDE); this.buf = new InstancedInterleavedBuffer(this.data, STRIDE); this.buf.setUsage(DynamicDrawUsage);
    ['iA', 'iB', 'iC', 'iD'].forEach((k, i) => geo.setAttribute(k, new InterleavedBufferAttribute(this.buf, i < 3 ? 4 : 2, i * 4)));
    geo.instanceCount = 0; this.mesh = new Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.name = name; this.mesh.matrixAutoUpdate = false;
  }
  push(src: Float32Array, i: number): number { if (this.n >= this.cap) return -1; const o = this.n++ * STRIDE, k = i * STRIDE, d = this.data; for (let q = 0; q < STRIDE; q++) d[o + q] = src[k + q]!; return o; }
  copy(src: Float32Array, n: number): void { const m = Math.min(n, this.cap - this.n); for (let q = 0, o = this.n * STRIDE, e = m * STRIDE; q < e; q++) this.data[o + q] = src[q]!; this.n += m; }
  flush(): void { this.geo.instanceCount = this.n; if (!this.n) return; this.buf.updateRanges.length = 0; this.span.count = this.n * STRIDE; this.buf.updateRanges.push(this.span); this.buf.needsUpdate = true; }
}
interface Kind { full: List[]; mid: List[]; shade: List[]; tree: boolean; tall: boolean; far: number; radius: number; slope: number; sink: number }

/** near/mid — границы уровней, far — докуда картинки, under — радиус подлеска, dense — его густота, cast — докуда тени. */
const LEVEL: Record<Quality, { near: number; mid: number; far: number; under: number; dense: number; cast: number }> = {
  low: { near: 7, mid: 22, far: 110, under: 15, dense: 0.5, cast: 24 }, mid: { near: 9, mid: 29, far: 130, under: 20, dense: 0.8, cast: 30 }, high: { near: 10, mid: 32, far: 150, under: 26, dense: 1, cast: 34 },
};
const CELL = 8, RING = 9;
/** Ближе — папоротник со всеми вайями, дальше — простой. */
const FERN = 7;
/** Подлесок: что, сколько на клетку 8×8 м, вес по видам земли [мох, подстилка, грязь, щебень], размер, кучность, доля радиуса. */
const UNDER = [
  { make: () => P.fern(0), lite: () => P.fern(2), n: 58, w: [0.85, 1, 0.05, 0], s: [0.55, 1.5], noise: 0.4, scale: 0.13, reach: 1 }, { make: () => P.bilberry(), n: 84, w: [1, 0.75, 0.03, 0], s: [0.5, 1.2], noise: 0.36, scale: 0.17, reach: 0.9 },
  { make: () => P.grass(), n: 30, w: [0.7, 0.25, 0.35, 0.07], s: [0.6, 1.3], noise: 0.45, scale: 0.21, reach: 1 }, { make: () => P.tuft(), n: 60, w: [1, 0.55, 0.05, 0.04], s: [0.5, 1.2], noise: 0.34, scale: 0.29, reach: 0.62 },
  { make: () => P.flat(0), n: 30, w: [0.5, 1, 0.5, 0.18], s: [0.7, 1.5], noise: 0.2, scale: 0.4, reach: 0.6 }, { make: () => P.flat(1), n: 16, w: [1, 0.35, 0.02, 0], s: [0.7, 1.4], noise: 0.58, scale: 0.19, reach: 0.6 },
  { make: () => P.stick(), n: 7, w: [0.6, 1, 0.3, 0.08], s: [0.5, 1.5], noise: 0.42, scale: 0.23, reach: 0.8 },
] as const;
/** Как называются предметы в файле мира. Сухостой — та же ель четвёртого вида, без хвои. */
/** variant в файле мира: EDGY — ель опушки с лапами от земли, EDGY + 1 — такая же, но крона с пяти метров. Не заданы — опушку находим сами. */
export const EDGY = 64;
const DEAD = new Set(['deadspruce', 'deadwood']);
const ALIAS: Record<string, string> = { pine: 'spruce', birch: 'spruce', deadspruce: 'spruce', deadwood: 'spruce', mossrock: 'rock', bush: 'sapling' };

export function createFlora(d: WorldData): Flora {
  const N = d.count, S = new Float32Array(N * STRIDE), kinds = new Map<string, Kind>(), kindOf: (Kind | null)[] = [], variant = new Uint8Array(N), state = new Uint8Array(N), hidden = new Uint8Array(d.types.length), gone = new Float64Array(N).fill(NEVER), lev = new Uint8Array(N).fill(9), old = new Uint8Array(N), since = new Float32Array(N).fill(-99), lists: List[] = [];
  const lods = { tree: new Vector4(-2, -1, 1e8, 1e9), far: new Vector4(0, 0, 130, 150), small: new Vector4(-2, -1, 40, 46) }, underLod = UNDER.map(() => new Vector4(-2, -1, 20, 26));
  const depth = plantDepth(), nothing = new MeshBasicMaterial({ colorWrite: false, depthWrite: false }), frustum = new Frustum(), M = new Matrix4(), F = frustum.planes, stats = { near: 0, mid: 0, far: 0, under: 0, cells: 0 };
  const needles = createNeedles(); let farList: List | null = null, picture: Texture | null = null, engine: Engine | null = null, dirty = true, wake = NEVER, qual: Quality | null = null, lx = 1e9, ly = 0, lz = 0, fx = 0, fy = 0, fz = 0, age = 0, fov = 0, trees: { geo: BufferGeometry; r: number; h: number }[] = [];
  const under: List[] = [], lite: (List | null)[] = [], liteLod = new Vector4(FERN, FERN + 2, 20, 26), slots = Array.from({ length: RING * RING }, () => ({ cx: 1e9, cz: 1e9, n: new Uint16Array(UNDER.length), data: UNDER.map((u) => new Float32Array(u.n * STRIDE)) }));

  const slopeAt = (x: number, z: number, o: number, k: number) => { S[o] = (heightAt(d, x + 0.6, z) - heightAt(d, x - 0.6, z)) / 1.2 * k; S[o + 1] = (heightAt(d, x, z + 0.6) - heightAt(d, x, z - 0.6)) / 1.2 * k; };
  function count(name: string): number { let n = 0; for (let t = 0; t < d.types.length; t++) if ((ALIAS[d.types[t]!] ?? d.types[t]) === name) for (let i = 0; i < N; i++) if (d.type[i] === t) n++; return n; }

  function build(e: Engine): void {
    const mat = { tree: plantMaterial(lods.tree), small: plantMaterial(lods.small), low: plantMaterial(lods.small, true), far: farMaterial(lods.far) }, scene = e.scene;
    const list = (m: Mesh3 | InstancedBufferGeometry, material: Material, cap: number, name: string) => { const l = new List(m instanceof Mesh3 ? m.geometry() as InstancedBufferGeometry : m, material, cap, name); l.mesh.receiveShadow = true; lists.push(l); scene.add(l.mesh); return l; };
    // тень рисует упрощённая форма: в обычном проходе у неё ноль экземпляров, в проходе тени — сколько надо
    const shade = (src: List, cap: number) => { const l = list(sharing(src.geo), nothing, cap, `${src.mesh.name}:тень`), m = l.mesh; m.castShadow = true; m.receiveShadow = false; m.customDepthMaterial = depth; m.onBeforeRender = () => { l.geo.instanceCount = 0; }; m.onBeforeShadow = () => { l.geo.instanceCount = l.n; }; m.onAfterRender = () => { l.geo.instanceCount = l.n; }; return l; };
    const add = (name: string, o: { v: number; full: (v: number) => Mesh3; mid?: (v: number) => Mesh3; far?: number; slope?: number; sink?: number; shade?: boolean; low?: boolean; extra?: number; radius: number }) => {
      const n = count(name) + (o.extra ?? 0); if (!n) return; const k: Kind = { full: [], mid: [], shade: [], tree: name === 'spruce', tall: !!o.mid, far: o.far ?? 0, radius: o.radius, slope: o.slope ?? 0, sink: o.sink ?? 0 };
      for (let v = 0; v < o.v; v++) {
        const f = o.full(v), a = list(f, o.mid ? mat.tree : o.low ? mat.low : mat.small, Math.min(n, 96), `${name}${v}`); k.full.push(a);
        const b = o.mid ? list(o.mid(v), mat.tree, Math.min(n, 220), `${name}${v}:упр`) : a; if (o.mid) k.mid.push(b); if (o.shade !== false) k.shade.push(shade(b, Math.min(n, 120)));
        if (k.tree) { const q = f.bounds(); trees.push({ geo: f.into(new BufferGeometry()), r: q.r * 1.02, h: q.y + 0.2 }); }
      }
      kinds.set(name, k);
    };
    add('spruce', { v: 6, full: (v) => P.spruce(v, 0), mid: (v) => P.spruce(v, 1), radius: 14 });
    add('sapling', { v: 3, full: (v) => P.sapling(v, 0), mid: (v) => P.sapling(v, 1), radius: 2.2 });
    add('rock', { v: 4, full: P.rock, far: 46, slope: 0.7, sink: 0.12, radius: 1.8 });
    add('log', { v: 1, full: () => P.log(0), far: 46, slope: 1, radius: 3.6 });
    add('fallen', { v: 1, full: () => P.log(2), far: 60, slope: 0.5, radius: 9 });
    add('fern', { v: 2, full: P.fern, low: true, far: 30, slope: 1, radius: 1.2, shade: false });
    add('timber', { v: 1, full: () => P.log(1), far: 46, slope: 1, extra: 40, radius: 2.4 });
    add('stump', { v: 2, full: P.stump, far: 46, extra: 60, radius: 1 });
    add('branch', { v: 1, full: () => P.stick(), far: 30, slope: 1, radius: 1.2, shade: false });
    farList = list(quad(), mat.far, Math.min(count('spruce'), 2600), 'ели вдали'); farList.mesh.receiveShadow = false;
    UNDER.forEach((u, i) => { lite.push('lite' in u ? list(u.lite(), plantMaterial(liteLod, true), u.n * RING * RING, `подлесок${i}:упр`) : null); under.push(list(u.make(), plantMaterial(underLod[i]!, true), u.n * RING * RING, `подлесок${i}`)); });
    for (let t = 0; t < d.types.length; t++) kindOf[t] = kinds.get(ALIAS[d.types[t]!] ?? d.types[t]!) ?? null;
    for (let i = 0; i < N; i++) {
      const k = kindOf[d.type[i]!]; if (!k) continue; const o = i * STRIDE, h = Math.imul(i + 1, 2654435761) >>> 0; let v = d.variant[i]!; if (k.tree) v = h % 17 === 0 || DEAD.has(d.types[d.type[i]!]!) ? 3 : v >= EDGY ? 4 + (v - EDGY) % 2 : brink(i) || young(d.x[i]!, d.z[i]!, v);
      variant[i] = v % k.full.length; S[o] = d.x[i]!; S[o + 1] = d.y[i]! - k.sink * d.scale[i]!; S[o + 2] = d.z[i]!; S[o + 3] = d.scale[i]! || 1; S[o + 4] = d.yaw[i]!; S[o + 5] = (h % 997) / 997; S[o + 6] = -99; S[o + 7] = NEVER; if (k.slope) slopeAt(d.x[i]!, d.z[i]!, o + 8, k.slope); S[o + 10] = d.yaw[i]!; S[o + 11] = 0;
      if (k.tall) { const g = ((h >>> 9) % 1009) / 1009, a = ((h >>> 5) % 628) / 100, q = 0.012 + 0.05 * g * g + (g > 0.94 ? 0.09 : 0); S[o + 8] = Math.cos(a) * q; S[o + 9] = Math.sin(a) * q; S[o + 11] = 1; }
    }
    // сервер успел прислать срубленное раньше, чем построился лес
    for (let i = 0; i < N; i++) if (state[i] && kindOf[d.type[i]!]) { const o = i * STRIDE; gone[i] = S[o + 7] = -60; if (!kindOf[d.type[i]!]!.tall) S[o + 11] = 2; }
    near.clear(); scene.add(needles.mesh);
  }

  /** Опушка: рядом рельсы или с одной стороны пусто. 0 — глубина леса, 4 — ярусы до земли, 5 — крона выше паровоза. Каждая пятая остаётся голой, чтобы край не вышел стеной. */
  const near = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / 10) * 100003 + Math.floor(z / 10);
  function brink(i: number): number {
    if (!near.size) { const put = (x: number, z: number, n: number) => { const k = key(x, z), a = near.get(k); if (a) a.push(n); else near.set(k, [n]); }; for (let q = 0; q < N; q++) if ((ALIAS[d.types[d.type[q]!]!] ?? d.types[d.type[q]!]) === 'spruce') put(d.x[q]!, d.z[q]!, q); for (let q = 0; q < d.rail.length; q += 3) put(d.rail[q]!, d.rail[q + 2]!, -1 - q); }
    const x = d.x[i]!, z = d.z[i]!; let rail = 99, seen = 0;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of near.get(key(x + a * 10, z + b * 10)) ?? []) {
      const dx = (q < 0 ? d.rail[-1 - q]! : d.x[q]!) - x, dz = (q < 0 ? d.rail[1 - q]! : d.z[q]!) - z, e = Math.hypot(dx, dz); if (q < 0) rail = Math.min(rail, e); else if (q !== i && e < 9) seen |= 1 << (Math.floor((Math.atan2(dz, dx) / 6.2832 + 1) * 12) % 12);
    }
    let gap = 0, run = 0; for (let k = 0; k < 24; k++) { run = seen >> (k % 12) & 1 ? 0 : run + 1; if (run > gap) gap = run; }
    if ((rail > 9.5 && gap < 5) || i % 5 === 3) return 0; return rail < 2.2 + 3.7 * d.scale[i]! ? 5 : 4;
  }

  /** Возраст пятнами: старые ели держатся своих, тонкие жердинки — своих. */
  function young(x: number, z: number, v: number): number { const g = tileNoise(x * 0.055 + 40, z * 0.055, 4096, 4096, 5); return g > 0.56 ? (v % 4 ? 2 : 1) : g < 0.42 ? (v % 4 ? 0 : 1) : v % 3; }

  function level(q: Quality): void {
    qual = q; common.uEdge.value = q === 'low' ? 0.5 : 0.04; const l = LEVEL[q]; lods.far.set(0, 0, l.far * 0.85, l.far); lods.small.set(-2, -1, l.mid * 0.8, l.mid);
    UNDER.forEach((u, i) => { const far = l.under * u.reach; if ('lite' in u) { underLod[i]!.set(-2, -1, FERN, FERN + 2); liteLod.set(FERN, FERN + 2, far * 0.72, far); } else underLod[i]!.set(-2, -1, far * 0.72, far); }); for (const s of slots) s.cx = 1e9; dirty = true;
  }

  /** Под полом дома и под настилом трава не растёт. У папоротника запас больше: его ваи достают сквозь стену. Близкие полы отбираем раз на клетку. */
  const floors = d.floors.map((f) => ({ x: f.x, z: f.z, hx: f.hx, hz: f.hz, c: Math.cos(f.yaw), s: Math.sin(f.yaw), far: Math.hypot(f.hx, f.hz) + 1.2 + CELL * 0.71 })), close: typeof floors = [];
  const indoors = (x: number, z: number, gap: number) => { for (const f of close) { const dx = x - f.x, dz = z - f.z; if (Math.abs(dx * f.c - dz * f.s) < f.hx + gap && Math.abs(dx * f.s + dz * f.c) < f.hz + gap) return true; } return false; };

  /** Рассадка одной клетки подлеска: одно и то же место всегда выглядит одинаково. */
  function sow(s: (typeof slots)[number], cx: number, cz: number, dense: number): void {
    s.cx = cx; s.cz = cz; const r = rng(Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)), E2 = EDGE * EDGE;
    close.length = 0; for (const f of floors) if (Math.hypot(f.x - (cx + 0.5) * CELL, f.z - (cz + 0.5) * CELL) < f.far) close.push(f);
    for (let u = 0; u < UNDER.length; u++) {
      const U = UNDER[u]!, out = s.data[u]!; let n = 0;
      for (let k = 0; k < U.n; k++) {
        const x = (cx + r()) * CELL, z = (cz + r()) * CELL, a = r(), b = r(), c = r(), e = r(), t = tileAt(d, x, z); if (t < 0 || a > dense || (close.length && indoors(x, z, 'lite' in U ? 0.85 : 0.3))) continue;
        const i = Math.min(TILE, Math.max(0, Math.round(x - d.tileX[t]!))), j = Math.min(TILE, Math.max(0, Math.round(z - d.tileZ[t]!))), q = (t * E2 + j * EDGE + i) * 4, sp = d.splat, w = (sp[q]! * U.w[0] + sp[q + 1]! * U.w[1] + sp[q + 2]! * U.w[2] + sp[q + 3]! * U.w[3]) / 255;
        if (b > w) continue; const g = tileNoise(x * U.scale + u * 31, z * U.scale, 4096, 4096, u), p = w * smooth(U.noise - 0.14, U.noise + 0.16, g); if (b > p) continue;
        const o = n++ * STRIDE, y = heightAt(d, x, z); out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = (U.s[0] + (U.s[1] - U.s[0]) * c) * (0.7 + 0.3 * p); out[o + 4] = e * 6.283; out[o + 5] = (b * 7.3) % 1; out[o + 6] = -99; out[o + 7] = NEVER;
        out[o + 8] = (heightAt(d, x + 0.5, z) - y) * 2 + (a / dense - 0.5) * 0.4; out[o + 9] = (heightAt(d, x, z + 0.5) - y) * 2 + (c - 0.5) * 0.4; out[o + 10] = 0; out[o + 11] = 0;
      }
      s.n[u] = n;
    }
  }

  // Дробные числа между функциями ходят через V и PL: переданные напрямую, они каждый раз ложились в кучу мусором.
  /** V: x, y, z, радиус или полуширина, высота. PL: пять плоскостей взгляда подряд. */
  const V = new Float64Array(5), PL = new Float64Array(20);
  const sees = () => { for (let i = 0; i < 20; i += 4) if (PL[i]! * V[0]! + PL[i + 1]! * V[1]! + PL[i + 2]! * V[2]! + PL[i + 3]! < -V[3]!) return false; return true; };

  /** Ель узкая и высокая: коробка вместо шара отсекает лишние по бокам экрана. */
  const tower = () => { for (let i = 0; i < 20; i += 4) { const a = PL[i]!, b = PL[i + 1]!, c = PL[i + 2]!; if (a * V[0]! + c * V[2]! + b * (b > 0 ? V[1]! + V[4]! : V[1]! - 1) + PL[i + 3]! < -V[3]! * (Math.abs(a) + Math.abs(c))) return false; } return true; };

  /** Тень нужна только тем, кто стоит в луче с тенью: он первый в shared.uBeam*. Дерево меряем по стволу. */
  const inBeam = () => {
    const P0 = shared.uBeamPos.value[0]!, D = shared.uBeamDir.value[0]!; if (P0.w <= 0) return false; const r = V[3]!, dx = V[0]! - P0.x, dz = V[2]! - P0.z, h = Math.sqrt(D.x * D.x + D.z * D.z) || 1, a = (dx * D.x + dz * D.z) / h, b = Math.abs(dx * D.z - dz * D.x) / h;
    return a > -r && a < P0.w + r && b < r + 1 + Math.max(0, a) * Math.sqrt(1 - D.w * D.w) / Math.max(0.2, D.w) * 1.15;
  };

  function place(k: Kind, v: number, i: number, level: number, at: number, way: number): void {
    const q = level === 0 ? k.full[v]! : level === 1 ? k.mid[v]! : k.tree ? farList : null; if (!q) return; const a = q.push(S, i); if (a < 0) return;
    q.data[a + 12] = at; q.data[a + 13] = way; if (level === 2) { q.data[a + 11] = v; stats.far++; } else if (level) stats.mid++; else stats.near++;
  }

  /** Бревно от предмета i: на away метров по направлению an, по рельефу. */
  function lay(k: Kind, i: number, an: number, away: number, size: number): void {
    const f = k.full[0]!, b = f.push(S, i), D = f.data, o = i * STRIDE; if (b < 0) return; const x = S[o]! + Math.sin(an) * away, z = S[o + 2]! + Math.cos(an) * away;
    D[b] = x; D[b + 1] = heightAt(d, x, z); D[b + 2] = z; D[b + 3] = size; D[b + 4] = an; D[b + 7] = NEVER; D[b + 11] = 0; D[b + 8] = (heightAt(d, x + 0.8, z) - heightAt(d, x - 0.8, z)) / 1.6; D[b + 9] = (heightAt(d, x, z + 0.8) - heightAt(d, x, z - 0.8)) / 1.6;
  }

  function collect(e: Engine, ex: number, ey: number, ez: number): void {
    const l = LEVEL[qual!], now = shared.uTime.value, O = shared.uOrigin.value; for (const q of lists) q.n = 0; wake = NEVER; stats.near = stats.mid = stats.far = stats.under = 0;
    const c = e.camera; M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); frustum.setFromProjectionMatrix(M); for (let i = 0; i < 5; i++) { const p = F[i]!; PL[i * 4] = p.normal.x; PL[i * 4 + 1] = p.normal.y; PL[i * 4 + 2] = p.normal.z; PL[i * 4 + 3] = p.constant; }
    const r0 = Math.max(0, Math.floor((ez - l.far) / TILE) - d.z0), r1 = Math.min(d.rows - 1, Math.floor((ez + l.far) / TILE) - d.z0), timber = kinds.get('timber'), stump = kinds.get('stump');
    for (let i = r0 <= r1 ? d.objFirst[r0]! : 0, end = r0 <= r1 ? d.objFirst[r1 + 1]! : 0; i < end; i++) {
      const o = i * STRIDE, dx = S[o]! - ex, dz = S[o + 2]! - ez, k = kindOf[d.type[i]!]; if (!k || hidden[d.type[i]!]) continue; const y = S[o + 1]!, dy = y - ey, d2 = dx * dx + dz * dz + dy * dy, lim = k.far || (k.tree ? l.far : l.mid + 4); if (d2 > lim * lim) continue;
      const dist = Math.sqrt(d2), rad = k.radius * S[o + 3]!, x = S[o]! - O.x, z = S[o + 2]! - O.z, cut = state[i] === 1, falls = cut && k.tree && now < gone[i]! + 6.3;
      // запас по углу: между сборами камера успевает повернуться
      const slim = k.tree && !cut, v = variant[i]!; V[0] = x; V[2] = z; V[4] = 27 * S[o + 3]!;
      if (slim) { V[1] = y; V[3] = 3.4 * S[o + 3]! + 0.4 + 26 * Math.sqrt(S[o + 8]! * S[o + 8]! + S[o + 9]! * S[o + 9]!) + dist * 0.06; } else { V[1] = y + (k.tree ? 11 * S[o + 3]! : 0); V[3] = rad + 1.5 + dist * 0.07; }
      const seen = dist < 5 || (slim ? tower() : sees());
      if (cut) {
        if (falls) { if (gone[i]! + 6.35 < wake) wake = gone[i]! + 6.35; if (gone[i]! + 3.2 > now && gone[i]! + 3.2 < wake) wake = gone[i]! + 3.2; }
        if (k.tree && seen && dist < l.mid) {
          const w = 0, p = stump!.full[w]!, a = p.push(S, i); if (a >= 0) { p.data[a + 7] = NEVER; p.data[a + 8] = p.data[a + 9] = p.data[a + 11] = 0; if (stump!.shade[w] && dist < l.cast) stump!.shade[w]!.copy(p.data.subarray(a, a + STRIDE), 1); }
          if (now > gone[i]! + 3.2) lay(timber!, i, S[o + 10]!, 2.9, 1);
        }
        // распилили ель поперёк пути: комель и вершина лежат по сторонам, рельсы свободны
        if (k === kinds.get('fallen') && seen && dist < l.mid) { lay(timber!, i, S[o + 4]!, 4.9, 1.15); lay(timber!, i, S[o + 4]! + 0.12, -5.2, 1.3); }
        if (k.tree ? !falls : now > gone[i]! + 0.5) continue; if (!k.tree && gone[i]! + 0.55 < wake) wake = gone[i]! + 0.55;
      }
      if (seen) {
        if (!k.tall) k.full[v]!.push(S, i);
        else {
          // уровень меняется с запасом и растворяется по времени: пока стоишь, ни одно дерево не в крапинку
          const was = lev[i]!, w = dist < l.near - 0.7 ? 0 : dist > l.mid + 1.2 ? 2 : dist > l.near + 0.7 && dist < l.mid - 1.2 ? 1 : was < 3 ? was : dist < l.near ? 0 : dist < l.mid ? 1 : 2;
          if (w !== was) { lev[i] = w; old[i] = was; since[i] = was > 2 || age < 0.5 ? -99 : now; }
          if (now < since[i]! + FADE) { place(k, v, i, old[i]!, since[i]!, -1); place(k, v, i, w, since[i]!, 1); if (since[i]! + FADE < wake) wake = since[i]! + FADE; } else place(k, v, i, w, 0, 0);
        }
      }
      if (k.shade.length && dist < l.cast) { V[3] = k.tree ? 1.2 : rad; if (inBeam()) k.shade[v]!.push(S, i); }
    }
    let cells = 0; const R = l.under + CELL * 0.71;
    for (const s of slots) {
      if (s.cx > 1e8) continue; const x = (s.cx + 0.5) * CELL, z = (s.cz + 0.5) * CELL, q = Math.sqrt((x - ex) * (x - ex) + (z - ez) * (z - ez)); if (q > R) continue; V[0] = x - O.x; V[1] = ey - 1; V[2] = z - O.z; V[3] = 6.5 + q * 0.07; if (q > 9 && !sees()) continue;
      cells++; for (let u = 0; u < UNDER.length; u++) if (q < l.under * UNDER[u]!.reach + 5.7) { const z = lite[u]; if (!z || q < FERN + 7.7) under[u]!.copy(s.data[u]!, s.n[u]!); if (z && q > FERN - 5.7) z.copy(s.data[u]!, s.n[u]!); stats.under += s.n[u]!; }
    }
    stats.cells = cells; for (const q of lists) q.flush();
  }

  /** Контекст вернулся: сперва атлас приезжает заново, потом с него снимается дальний лес. */
  const restore = async () => { const r = engine?.renderer; if (!r || !trees.length) return; await textures(r).idle(); if (engine) picture = shootFar(r, trees, picture); };
  return {
    stats,
    async init(e) {
      engine = e; await loadAtlas(e.renderer, common.uAlb, common.uNrm); build(e); if (trees.length) picture = shootFar(e.renderer, trees, picture);
      e.renderer.domElement.addEventListener('webglcontextrestored', restore); level(e.quality); this.update(0, e);
    },
    update(dt, e) {
      age += dt; needles.update(); if (e.quality !== qual) level(e.quality);
      const c = e.camera; c.updateWorldMatrix(true, false); c.matrixWorldInverse.copy(c.matrixWorld).invert(); const m = c.matrixWorld.elements, O = shared.uOrigin.value, x = m[12]! + O.x, y = m[13]!, z = m[14]! + O.z, a = -m[8]!, b = -m[9]!, g = -m[10]!;
      // новые клетки подлеска: рывка нет, больше трёх за кадр не сеем
      const l = LEVEL[qual!], cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), h = (RING - 1) / 2; let left = age < 0.5 || Math.abs(x - lx) + Math.abs(z - lz) > 12 ? 999 : 3;
      for (let j = -h; j <= h && left; j++) for (let i = -h; i <= h && left; i++) {
        const qx = cx + i, qz = cz + j, s = slots[(((qx % RING) + RING) % RING) * RING + (((qz % RING) + RING) % RING)]!; if (s.cx === qx && s.cz === qz) continue;
        const sx = (qx + 0.5) * CELL - x, sz = (qz + 0.5) * CELL - z; if (sx * sx + sz * sz > (l.under + 6) * (l.under + 6)) continue; sow(s, qx, qz, l.dense); left--; dirty = true;
      }
      if (!dirty && shared.uTime.value < wake && fov === c.fov && Math.abs(x - lx) + Math.abs(y - ly) + Math.abs(z - lz) < 0.8 && a * fx + b * fy + g * fz > 0.9985) return;
      dirty = false; lx = x; ly = y; lz = z; fx = a; fy = b; fz = g; fov = c.fov; collect(e, x, y, z);
    },
    setObject(i, s, _hp) {
      if (i < 0 || i >= N || state[i] === s) return; const o = i * STRIDE, k = kindOf[d.type[i]!]; state[i] = s; dirty = true; if (!k) return;
      if (!s) { gone[i] = NEVER; S[o + 7] = NEVER; S[o + 11] = k.tall ? 1 : 0; return; }
      // при входе в игру и вдали — сразу пень, без представления
      const now = shared.uTime.value, x = S[o]!, z = S[o + 2]!, live = age > 1 && Math.hypot(x - lx, z - lz) < 70, at = live ? now : now - 60; gone[i] = at; S[o + 7] = at; S[o + 11] = k.tall ? 1 : 2;
      if (k.tree) { let q = 1e9; const O = shared.uOrigin.value; for (const w of shared.uWalkers.value) if (w.w > 0) { const dx = x - w.x - O.x, dz = z - w.z - O.z, r = Math.hypot(dx, dz); if (r < q && r < 5) { q = r; S[o + 10] = Math.atan2(dx, dz) + ((i * 37) % 10 - 5) * 0.06; } } }
      if (live) needles.burst(x, S[o + 1]!, z, k.tree ? 60 : 14, k.tree ? 9 : 1, S[o + 10]!);
    },
    hide(type, on = true) { const t = d.types.indexOf(type); if (t >= 0) { hidden[t] = on ? 1 : 0; dirty = true; } },
    hit(i, dx = 0, dz = 0) {
      if (i < 0 || i >= N || state[i]) return; const o = i * STRIDE, k = kindOf[d.type[i]!]; if (!k) return; S[o + 6] = shared.uTime.value; if (dx || dz) S[o + 10] = Math.atan2(dx, dz); dirty = true;
      needles.burst(S[o]!, S[o + 1]!, S[o + 2]!, k.tree ? 26 : 8, k.tree ? 6 : 0.8, S[o + 10]!, k.tree ? 10 : 6);
    },
    dispose() {
      engine?.renderer.domElement.removeEventListener('webglcontextrestored', restore); for (const l of lists) { l.mesh.removeFromParent(); l.geo.dispose(); (l.mesh.material as Material).dispose(); } for (const t of trees) t.geo.dispose(); picture?.dispose(); needles.dispose(); depth.dispose(); nothing.dispose();
    },
  };
}
function quad(): InstancedBufferGeometry { const g = new InstancedBufferGeometry(), p = new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3); g.setAttribute('position', p); g.setAttribute('normal', p); g.setIndex([0, 1, 2, 0, 2, 3]); return g; }
